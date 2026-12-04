import cron from "node-cron";
import { prisma, budgetUsage } from "./app";
import { convert } from "./fx";

// Daily 06:00: create transactions for due recurring rules, then check budget burn.
export async function runDaily() {
  const now = new Date();
  const rules = await prisma.recurringRule.findMany({ where: { active: true, nextRun: { lte: now } }, include: { user: true } });
  for (const r of rules) {
    await prisma.transaction.create({ data: {
      userId: r.userId, type: r.type, amount: r.amount, currency: r.currency,
      amountBase: convert(Number(r.amount), r.currency, r.user.currency), date: now,
      description: r.description || "Recurring", categoryId: r.categoryId, source: "manual", recurringId: r.id,
    } });
    await prisma.recurringRule.update({ where: { id: r.id }, data: { nextRun: new Date(now.getFullYear(), now.getMonth() + 1, r.dayOfMonth) } });
  }
  const users = await prisma.user.findMany({ select: { id: true } });
  for (const u of users) {
    for (const b of await budgetUsage(u.id)) {
      if (b.pct >= 80) await prisma.notification.create({ data: { userId: u.id, message: `${b.category} ${b.period} budget is ${b.pct}% used` } });
    }
  }
  console.log(`worker: ${rules.length} recurring txns created`);
}

cron.schedule("0 6 * * *", runDaily);
console.log("Worker started (daily 06:00). Running once now...");
runDaily().catch(console.error);
