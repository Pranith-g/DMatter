const SCAN = Date.UTC(2026, 11, 4);
const DAY = 86_400_000;

export const dateOf = (day: number) => new Date(SCAN + Math.round(day) * DAY);

export const longDate = (day: number) =>
  dateOf(day).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export const shortDate = (day: number) =>
  dateOf(day).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export function ago(days: number): string {
  const d = Math.abs(days);
  if (d < 1 / 1440) return "just now";
  if (d < 1 / 24) return `${Math.max(1, Math.round(d * 1440))}m ago`;
  if (d < 1) return `${Math.max(1, Math.round(d * 24))}h ago`;
  if (d < 14) return `${Math.round(d)}d ago`;
  if (d < 70) return `${Math.round(d / 7)}w ago`;
  if (d < 700) return `${Math.round(d / 30.4)}mo ago`;
  return `${Math.round(d / 365)}y ago`;
}

export const pct = (v: number) => `${Math.round(v * 100)}%`;
export const int = (n: number) => Math.round(n).toLocaleString("en-US");
export const plural = (n: number, one: string, many = `${one}s`) => `${int(n)} ${n === 1 ? one : many}`;
export const firstName = (name: string) => name.split(" ")[0];
