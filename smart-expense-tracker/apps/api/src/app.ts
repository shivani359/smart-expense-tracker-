import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import morgan from "morgan";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import multer from "multer";
import rateLimit from "express-rate-limit";
import { parse } from "csv-parse/sync";
import fs from "fs";
import { PrismaClient } from "@prisma/client";
import { z, ZodError } from "zod";
import { convert } from "./fx";
import { suggestCategory } from "./categorize";

export const prisma = new PrismaClient();
const JWT_SECRET = process.env.JWT_SECRET || "dev-secret";
const upload = multer({ dest: "/tmp" });

export const app = express();
app.use(cors({ origin: (process.env.CORS_ORIGIN || "http://localhost:5173").split(",") }));
app.use(express.json());
if (process.env.NODE_ENV !== "test") app.use(morgan("dev"));
app.use("/auth", rateLimit({ windowMs: 15 * 60 * 1000, limit: 100 }));

const wrap = (fn: any) => (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
const uid = (req: any): string => req.user.id;

function auth(req: any, res: Response, next: NextFunction) {
  const h = req.headers.authorization || "";
  const t = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (!t) return res.status(401).json({ error: "unauthorized" });
  try { req.user = jwt.verify(t, JWT_SECRET); } catch { return res.status(401).json({ error: "unauthorized" }); }
  next();
}

const sign = (u: { id: string; email: string }) => jwt.sign({ id: u.id, email: u.email }, JWT_SECRET, { expiresIn: "7d" });
const DEFAULT_CATS = [
  ["Food", "EXPENSE"], ["Transport", "EXPENSE"], ["Shopping", "EXPENSE"], ["Housing", "EXPENSE"],
  ["Subscriptions", "EXPENSE"], ["Other", "EXPENSE"], ["Salary", "INCOME"],
] as const;

app.get("/health", (_req, res) => res.json({ ok: true }));

// ---------- Auth ----------
app.post("/auth/register", wrap(async (req: Request, res: Response) => {
  const b = z.object({ email: z.string().email(), password: z.string().min(6), name: z.string().optional(), currency: z.string().length(3).optional() }).parse(req.body);
  if (await prisma.user.findUnique({ where: { email: b.email } })) return res.status(409).json({ error: "email already registered" });
  const user = await prisma.user.create({ data: { email: b.email, password: await bcrypt.hash(b.password, 10), name: b.name, currency: b.currency || "INR" } });
  await prisma.category.createMany({ data: DEFAULT_CATS.map(([name, type]) => ({ name, type, userId: user.id })) });
  res.json({ token: sign(user), user: { id: user.id, email: user.email, name: user.name } });
}));

app.post("/auth/login", wrap(async (req: Request, res: Response) => {
  const { email, password } = z.object({ email: z.string().email(), password: z.string() }).parse(req.body);
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !(await bcrypt.compare(password, user.password))) return res.status(401).json({ error: "invalid credentials" });
  res.json({ token: sign(user), user: { id: user.id, email: user.email, name: user.name } });
}));

// ---------- Categories ----------
app.get("/categories", auth, wrap(async (req: any, res: Response) => res.json(await prisma.category.findMany({ where: { userId: uid(req) }, orderBy: { name: "asc" } }))));
app.post("/categories", auth, wrap(async (req: any, res: Response) => {
  const b = z.object({ name: z.string().min(1), type: z.enum(["EXPENSE", "INCOME"]), icon: z.string().optional() }).parse(req.body);
  res.json(await prisma.category.create({ data: { ...b, userId: uid(req) } }));
}));

// ---------- Transactions ----------
const txnSchema = z.object({
  type: z.enum(["EXPENSE", "INCOME"]).default("EXPENSE"),
  amount: z.number().positive(),
  currency: z.string().length(3).default("INR"),
  date: z.string(),
  description: z.string().optional(),
  categoryId: z.string().nullable().optional(),
  source: z.enum(["manual", "csv", "ocr"]).default("manual"),
});

async function createTxn(userId: string, input: z.infer<typeof txnSchema>) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  const currency = input.currency.toUpperCase();
  let categoryId = input.categoryId || null;
  if (!categoryId) {
    const name = suggestCategory(input.description);
    if (name) categoryId = (await prisma.category.findFirst({ where: { userId, name } }))?.id || null;
  }
  return prisma.transaction.create({
    data: { ...input, currency, categoryId, userId, date: new Date(input.date), amountBase: convert(input.amount, currency, user?.currency || "INR") },
  });
}

app.get("/transactions", auth, wrap(async (req: any, res: Response) => {
  const page = Math.max(1, Number(req.query.page || 1)), size = Math.min(100, Number(req.query.size || 20));
  const where = { userId: uid(req) };
  const [items, total] = await Promise.all([
    prisma.transaction.findMany({ where, orderBy: { date: "desc" }, skip: (page - 1) * size, take: size, include: { category: true } }),
    prisma.transaction.count({ where }),
  ]);
  res.json({ items, total, page, size });
}));
app.post("/transactions", auth, wrap(async (req: any, res: Response) => res.json(await createTxn(uid(req), txnSchema.parse(req.body)))));
app.delete("/transactions/:id", auth, wrap(async (req: any, res: Response) => {
  const r = await prisma.transaction.deleteMany({ where: { id: req.params.id, userId: uid(req) } });
  res.json({ deleted: r.count });
}));

// ---------- Budgets ----------
app.get("/budgets", auth, wrap(async (req: any, res: Response) => res.json(await prisma.budget.findMany({ where: { userId: uid(req) }, include: { category: true } }))));
app.post("/budgets", auth, wrap(async (req: any, res: Response) => {
  const b = z.object({ categoryId: z.string().nullable().optional(), period: z.enum(["monthly", "weekly"]), amount: z.number().positive(), currency: z.string().length(3), startOn: z.string() }).parse(req.body);
  res.json(await prisma.budget.create({ data: { ...b, startOn: new Date(b.startOn), userId: uid(req) } }));
}));

// ---------- Recurring rules ----------
app.get("/recurring", auth, wrap(async (req: any, res: Response) => res.json(await prisma.recurringRule.findMany({ where: { userId: uid(req) } }))));
app.post("/recurring", auth, wrap(async (req: any, res: Response) => {
  const b = z.object({ amount: z.number().positive(), currency: z.string().length(3), type: z.enum(["EXPENSE", "INCOME"]).default("EXPENSE"), categoryId: z.string().nullable().optional(), description: z.string().optional(), dayOfMonth: z.number().int().min(1).max(28).default(1) }).parse(req.body);
  const now = new Date();
  let next = new Date(now.getFullYear(), now.getMonth(), b.dayOfMonth);
  if (next < now) next = new Date(now.getFullYear(), now.getMonth() + 1, b.dayOfMonth);
  res.json(await prisma.recurringRule.create({ data: { ...b, userId: uid(req), nextRun: next } }));
}));

// ---------- Import ----------
app.post("/import/csv", auth, upload.single("file"), wrap(async (req: any, res: Response) => {
  if (!req.file) return res.status(400).json({ error: "file required" });
  const rows: any[] = parse(fs.readFileSync(req.file.path), { columns: (h: string[]) => h.map((x) => x.trim().toLowerCase()), skip_empty_lines: true });
  fs.unlink(req.file.path, () => {});
  let imported = 0, skipped = 0;
  for (const r of rows) {
    const raw = parseFloat(String(r.amount ?? "").replace(/,/g, ""));
    const date = new Date(r.date);
    if (isNaN(raw) || isNaN(date.getTime())) { skipped++; continue; }
    const type = String(r.type || "").toLowerCase().startsWith("inc") ? "INCOME" : "EXPENSE";
    await createTxn(uid(req), { type, amount: Math.abs(raw), currency: (r.currency || "INR").toUpperCase(), date: date.toISOString(), description: r.description || r.memo || "", source: "csv" });
    imported++;
  }
  res.json({ imported, skipped });
}));

app.post("/import/ocr", auth, upload.single("image"), (_req, res) => {
  // Stub: pretend OCR found these lines. Plug in Tesseract / a cloud OCR later.
  res.json({ lines: ["Café Latte - 180.00 INR", "GST - 9.00 INR", "Total - 189.00 INR"], suggested: { description: "Café Latte", amount: 189, currency: "INR" } });
});

// ---------- Reports ----------
function monthRange() {
  const n = new Date();
  return { start: new Date(n.getFullYear(), n.getMonth(), 1), end: new Date(n.getFullYear(), n.getMonth() + 1, 1) };
}
const num = (d: any) => Number(d);

app.get("/reports/summary", auth, wrap(async (req: any, res: Response) => {
  const { start, end } = monthRange();
  const txns = await prisma.transaction.findMany({ where: { userId: uid(req), date: { gte: start, lt: end } } });
  const monthIncome = txns.filter((t) => t.type === "INCOME").reduce((a, t) => a + num(t.amountBase), 0);
  const monthSpend = txns.filter((t) => t.type === "EXPENSE").reduce((a, t) => a + num(t.amountBase), 0);
  // daily cashflow series
  const days: Record<string, { date: string; income: number; expense: number }> = {};
  for (const t of txns) {
    const k = t.date.toISOString().slice(0, 10);
    days[k] ||= { date: k, income: 0, expense: 0 };
    days[k][t.type === "INCOME" ? "income" : "expense"] += num(t.amountBase);
  }
  res.json({ monthIncome, monthSpend, net: monthIncome - monthSpend, cashflow: Object.values(days).sort((a, b) => a.date.localeCompare(b.date)) });
}));

app.get("/reports/categories", auth, wrap(async (req: any, res: Response) => {
  const { start, end } = monthRange();
  const txns = await prisma.transaction.findMany({ where: { userId: uid(req), type: "EXPENSE", date: { gte: start, lt: end } }, include: { category: true } });
  const by: Record<string, number> = {};
  for (const t of txns) { const k = t.category?.name || "Uncategorized"; by[k] = (by[k] || 0) + num(t.amountBase); }
  res.json(Object.entries(by).map(([name, value]) => ({ name, value })));
}));

export async function budgetUsage(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  const base = user?.currency || "INR";
  const budgets = await prisma.budget.findMany({ where: { userId }, include: { category: true } });
  const now = new Date();
  const out = [];
  for (const b of budgets) {
    let from: Date;
    if (b.period === "monthly") from = new Date(now.getFullYear(), now.getMonth(), 1);
    else { from = new Date(now); from.setDate(now.getDate() - now.getDay()); from.setHours(0, 0, 0, 0); }
    if (from < b.startOn) from = b.startOn;
    const txns = await prisma.transaction.findMany({ where: { userId, type: "EXPENSE", date: { gte: from }, ...(b.categoryId ? { categoryId: b.categoryId } : {}) } });
    const spent = txns.reduce((a, t) => a + num(t.amountBase), 0);
    const limit = convert(num(b.amount), b.currency, base);
    out.push({ id: b.id, category: b.category?.name || "Overall", period: b.period, limit, spent, pct: limit ? Math.round((spent / limit) * 100) : 0 });
  }
  return out;
}
app.get("/reports/budgets", auth, wrap(async (req: any, res: Response) => res.json(await budgetUsage(uid(req)))));
app.get("/notifications", auth, wrap(async (req: any, res: Response) => res.json(await prisma.notification.findMany({ where: { userId: uid(req) }, orderBy: { createdAt: "desc" }, take: 20 }))));

// ---------- Errors ----------
app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof ZodError) return res.status(400).json({ error: "validation", details: err.flatten() });
  console.error(err);
  res.status(500).json({ error: "server error" });
});
