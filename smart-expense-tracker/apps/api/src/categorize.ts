export const RULES = [
  { kw: ["uber", "ola", "metro", "fuel"], cat: "Transport" },
  { kw: ["zomato", "swiggy", "cafe", "restaurant", "grocery"], cat: "Food" },
  { kw: ["amazon", "flipkart", "myntra"], cat: "Shopping" },
  { kw: ["rent"], cat: "Housing" },
  { kw: ["netflix", "spotify", "prime"], cat: "Subscriptions" },
  { kw: ["salary", "payroll"], cat: "Salary" },
];

export function suggestCategory(desc?: string | null): string | null {
  const d = (desc || "").toLowerCase();
  for (const r of RULES) if (r.kw.some((k) => d.includes(k))) return r.cat;
  return null; // an ML model could plug in here
}
