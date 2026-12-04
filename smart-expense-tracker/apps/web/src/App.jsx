import { useEffect, useMemo, useState } from "react";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from "recharts";
import { makeApi } from "./api.js";

const COLORS = ["#2563eb", "#16a34a", "#f59e0b", "#dc2626", "#7c3aed", "#0891b2", "#db2777"];
const fmt = (n) => Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });

export default function App() {
  const [token, setToken] = useState(localStorage.getItem("t") || "");
  const logout = () => { localStorage.removeItem("t"); setToken(""); };
  const api = useMemo(() => makeApi(token, logout), [token]);
  if (!token) return <Auth onLogin={(t) => { localStorage.setItem("t", t); setToken(t); }} />;
  return <Dashboard api={api} onLogout={logout} />;
}

function Auth({ onLogin }) {
  const [mode, setMode] = useState("login");
  const [f, setF] = useState({ email: "", password: "", name: "" });
  const [err, setErr] = useState("");
  async function submit(e) {
    e.preventDefault(); setErr("");
    try {
      const j = await makeApi("")(`/auth/${mode}`, { method: "POST", body: JSON.stringify(f) });
      onLogin(j.token);
    } catch (e) { setErr(e.message); }
  }
  return (
    <form onSubmit={submit} className="card max-w-md mx-auto mt-16">
      <h1 className="text-xl font-bold mb-3">{mode === "login" ? "Sign in" : "Create account"}</h1>
      {mode === "register" && <input className="input mb-2" placeholder="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}
      <input className="input mb-2" placeholder="Email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
      <input className="input mb-2" placeholder="Password (min 6)" type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
      {err && <p className="text-red-600 text-sm mb-2">{err}</p>}
      <button className="btn w-full">{mode === "login" ? "Login" : "Register"}</button>
      <button type="button" className="text-sm text-blue-600 mt-3" onClick={() => setMode(mode === "login" ? "register" : "login")}>
        {mode === "login" ? "New here? Create an account" : "Have an account? Sign in"}
      </button>
    </form>
  );
}

function Dashboard({ api, onLogout }) {
  const [txns, setTxns] = useState([]);
  const [cats, setCats] = useState([]);
  const [sum, setSum] = useState({ monthIncome: 0, monthSpend: 0, net: 0, cashflow: [] });
  const [pie, setPie] = useState([]);
  const [budgets, setBudgets] = useState([]);
  const [notes, setNotes] = useState([]);
  const [msg, setMsg] = useState("");
  const [form, setForm] = useState({ type: "EXPENSE", amount: "", currency: "INR", date: new Date().toISOString().slice(0, 10), description: "", categoryId: "" });
  const [bf, setBf] = useState({ categoryId: "", period: "monthly", amount: "" });

  async function load() {
    try {
      const [t, c, s, p, b, n] = await Promise.all([
        api("/transactions?page=1&size=20"), api("/categories"), api("/reports/summary"),
        api("/reports/categories"), api("/reports/budgets"), api("/notifications"),
      ]);
      setTxns(t.items); setCats(c); setSum(s); setPie(p); setBudgets(b); setNotes(n);
    } catch (e) { setMsg(e.message); }
  }
  useEffect(() => { load(); }, []);

  async function addTxn(e) {
    e.preventDefault(); setMsg("");
    try {
      await api("/transactions", { method: "POST", body: JSON.stringify({ ...form, amount: Number(form.amount), categoryId: form.categoryId || null }) });
      setForm({ ...form, amount: "", description: "" }); load();
    } catch (e) { setMsg(e.message); }
  }
  async function del(id) { await api(`/transactions/${id}`, { method: "DELETE" }); load(); }
  async function addBudget(e) {
    e.preventDefault();
    try {
      await api("/budgets", { method: "POST", body: JSON.stringify({ categoryId: bf.categoryId || null, period: bf.period, amount: Number(bf.amount), currency: "INR", startOn: new Date().toISOString() }) });
      setBf({ ...bf, amount: "" }); load();
    } catch (e) { setMsg(e.message); }
  }
  async function importCsv(e) {
    const file = e.target.files[0]; if (!file) return;
    const fd = new FormData(); fd.append("file", file);
    try { const r = await api("/import/csv", { method: "POST", body: fd }); setMsg(`Imported ${r.imported}, skipped ${r.skipped}`); load(); }
    catch (er) { setMsg(er.message); }
    e.target.value = "";
  }
  async function ocr(e) {
    const file = e.target.files[0]; if (!file) return;
    const fd = new FormData(); fd.append("image", file);
    try { const r = await api("/import/ocr", { method: "POST", body: fd }); setForm((f) => ({ ...f, ...r.suggested, amount: String(r.suggested.amount) })); setMsg("OCR stub filled the form - review and save."); }
    catch (er) { setMsg(er.message); }
    e.target.value = "";
  }

  return (
    <div className="max-w-5xl mx-auto p-4 font-sans">
      <header className="flex justify-between items-center mb-4">
        <h1 className="text-2xl font-bold">💸 Smart Expense Tracker</h1>
        <button className="text-sm underline" onClick={onLogout}>Logout</button>
      </header>
      {msg && <p className="mb-3 text-sm bg-yellow-50 border border-yellow-200 rounded p-2">{msg}</p>}
      {notes.length > 0 && <div className="mb-3 text-sm bg-red-50 border border-red-200 rounded p-2">🔔 {notes[0].message}</div>}

      <div className="grid grid-cols-3 gap-3 mb-4">
        <Kpi label="Income (month)" value={sum.monthIncome} color="text-green-600" />
        <Kpi label="Spend (month)" value={sum.monthSpend} color="text-red-600" />
        <Kpi label="Net" value={sum.net} color={sum.net >= 0 ? "text-green-600" : "text-red-600"} />
      </div>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <form onSubmit={addTxn} className="card">
          <h3 className="font-semibold mb-2">Add Transaction</h3>
          <select className="input mb-2" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
            <option value="EXPENSE">Expense</option><option value="INCOME">Income</option>
          </select>
          <input className="input mb-2" type="number" step="0.01" min="0" placeholder="Amount" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
          <input className="input mb-2" placeholder="Description (e.g. Zomato)" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <select className="input mb-2" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
            {["INR", "USD", "EUR", "GBP"].map((c) => <option key={c}>{c}</option>)}
          </select>
          <select className="input mb-2" value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
            <option value="">Auto-categorize</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input className="input mb-2" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          <button className="btn w-full">Save</button>
          <div className="mt-3 text-xs space-y-1">
            <label className="block">CSV import: <input type="file" accept=".csv" onChange={importCsv} /></label>
            <label className="block">Receipt (OCR stub): <input type="file" accept="image/*" onChange={ocr} /></label>
          </div>
        </form>

        <div className="md:col-span-2 card overflow-x-auto">
          <h3 className="font-semibold mb-2">Recent Transactions</h3>
          <table className="w-full text-sm">
            <thead><tr className="text-left"><th>Date</th><th>Description</th><th>Category</th><th className="text-right">Amount</th><th /></tr></thead>
            <tbody>
              {txns.map((t) => (
                <tr key={t.id} className="border-t">
                  <td>{new Date(t.date).toLocaleDateString()}</td>
                  <td>{t.description}</td>
                  <td>{t.category?.name || "-"}</td>
                  <td className={`text-right ${t.type === "INCOME" ? "text-green-600" : ""}`}>{t.type === "INCOME" ? "+" : "-"}{fmt(t.amount)} {t.currency}</td>
                  <td className="text-right"><button onClick={() => del(t.id)} className="text-red-500">✕</button></td>
                </tr>
              ))}
              {!txns.length && <tr><td colSpan="5" className="text-slate-500 py-4 text-center">No transactions yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
        <div className="card">
          <h3 className="font-semibold mb-2">Cashflow (this month)</h3>
          <div style={{ height: 220 }}>
            <ResponsiveContainer>
              <LineChart data={sum.cashflow}>
                <XAxis dataKey="date" tickFormatter={(d) => d.slice(5)} /><YAxis /><Tooltip />
                <Line type="monotone" dataKey="income" stroke="#16a34a" /><Line type="monotone" dataKey="expense" stroke="#dc2626" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="card">
          <h3 className="font-semibold mb-2">Spend by category</h3>
          <div style={{ height: 220 }}>
            <ResponsiveContainer>
              <PieChart>
                <Pie data={pie} dataKey="value" nameKey="name" outerRadius={80}>{pie.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie>
                <Tooltip /><Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      <section className="card mt-4">
        <h3 className="font-semibold mb-2">Budgets</h3>
        <form onSubmit={addBudget} className="flex flex-wrap gap-2 mb-3">
          <select className="input w-auto" value={bf.categoryId} onChange={(e) => setBf({ ...bf, categoryId: e.target.value })}>
            <option value="">Overall</option>
            {cats.filter((c) => c.type === "EXPENSE").map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select className="input w-auto" value={bf.period} onChange={(e) => setBf({ ...bf, period: e.target.value })}>
            <option>monthly</option><option>weekly</option>
          </select>
          <input className="input w-32" type="number" min="1" placeholder="Limit (INR)" required value={bf.amount} onChange={(e) => setBf({ ...bf, amount: e.target.value })} />
          <button className="btn">Add budget</button>
        </form>
        {budgets.map((b) => (
          <div key={b.id} className="mb-2">
            <div className="flex justify-between text-sm"><span>{b.category} ({b.period})</span><span>{fmt(b.spent)} / {fmt(b.limit)} ({b.pct}%)</span></div>
            <div className="h-2 bg-slate-200 rounded"><div className={`h-2 rounded ${b.pct >= 100 ? "bg-red-600" : b.pct >= 80 ? "bg-amber-500" : "bg-green-600"}`} style={{ width: `${Math.min(100, b.pct)}%` }} /></div>
          </div>
        ))}
      </section>
    </div>
  );
}

function Kpi({ label, value, color }) {
  return <div className="card"><div className="text-xs text-slate-500">{label}</div><div className={`text-xl font-bold ${color}`}>{fmt(value)}</div></div>;
}
