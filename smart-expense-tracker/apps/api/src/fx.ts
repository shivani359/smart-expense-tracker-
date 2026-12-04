// Static FX stub: rates are "1 unit of currency = X INR". Replace with a real FX feed.
const TO_INR: Record<string, number> = { INR: 1, USD: 83, EUR: 90, GBP: 105 };

export function convert(amount: number, from: string, to: string): number {
  const f = TO_INR[from.toUpperCase()] ?? 1;
  const t = TO_INR[to.toUpperCase()] ?? 1;
  return Math.round(((amount * f) / t) * 100) / 100;
}
