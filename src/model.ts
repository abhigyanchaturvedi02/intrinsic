import type { Driver, Inputs } from "./dcf";

/** Made-up company so the tool opens with something to push against. */
export const EXAMPLE: Inputs = {
  revenue: 4200, growth: 0.13, years: 10, marginNow: 0.16, marginTarget: 0.19, taxRate: 0.25,
  salesToCapital: 1.8, wacc: 0.12, terminalGrowth: 0.055, terminalRoic: 0.16, netDebt: 350, shares: 21, price: 640,
};

export interface Field { key: keyof Inputs; label: string; help: string; min: number; max: number; step: number; kind: "pct" | "cr" | "num" | "rs" }

export const FIELDS: { title: string; fields: Field[] }[] = [
  { title: "The share", fields: [
    { key: "price", label: "Share price today", help: "₹ per share", min: 1, max: 100000, step: 1, kind: "rs" },
    { key: "shares", label: "Shares outstanding", help: "crore", min: 0.1, max: 2000, step: 0.1, kind: "num" },
    { key: "netDebt", label: "Net debt", help: "₹ crore, negative if net cash", min: -1000000, max: 1000000, step: 10, kind: "cr" },
  ] },
  { title: "The business", fields: [
    { key: "revenue", label: "Revenue, last 12 months", help: "₹ crore", min: 1, max: 5000000, step: 10, kind: "cr" },
    { key: "growth", label: "Revenue growth", help: "holds for the first half of the forecast, then fades", min: -10, max: 45, step: 0.5, kind: "pct" },
    { key: "marginNow", label: "Operating margin now", help: "EBIT as a share of revenue", min: -20, max: 60, step: 0.5, kind: "pct" },
    { key: "marginTarget", label: "Operating margin by the end", help: "reached in the final year", min: 1, max: 60, step: 0.5, kind: "pct" },
    { key: "salesToCapital", label: "Sales per ₹1 reinvested", help: "higher means growth needs less capital", min: 0.2, max: 8, step: 0.1, kind: "num" },
  ] },
  { title: "Discounting", fields: [
    { key: "wacc", label: "Discount rate", help: "what investors want to earn", min: 7, max: 20, step: 0.25, kind: "pct" },
    { key: "terminalGrowth", label: "Long-run growth", help: "after the forecast ends", min: 0, max: 6.5, step: 0.25, kind: "pct" },
    { key: "terminalRoic", label: "Long-run return on new capital", help: "caps how cheap growth can be", min: 7, max: 40, step: 0.5, kind: "pct" },
    { key: "taxRate", label: "Tax rate", help: "on operating profit", min: 0, max: 45, step: 0.5, kind: "pct" },
    { key: "years", label: "Forecast length", help: "years", min: 3, max: 20, step: 1, kind: "num" },
  ] },
];

export const STEPS: Record<Driver, number> = { growth: 0.02, marginTarget: 0.02, wacc: 0.01, terminalGrowth: 0.01, salesToCapital: 0.5 };
export const DRIVER_LABEL: Record<Driver, string> = {
  growth: "Growth ±2 pts", marginTarget: "Final margin ±2 pts", wacc: "Discount rate ±1 pt", terminalGrowth: "Long-run growth ±1 pt", salesToCapital: "Sales per ₹1 ±0.5",
};

const KEYS = Object.keys(EXAMPLE) as (keyof Inputs)[];
export const encode = (i: Inputs) => KEYS.map((k) => +i[k].toFixed(5)).join("_");
export function decode(s: string): Inputs | null {
  const parts = s.split("_").map(Number);
  if (parts.length !== KEYS.length || parts.some((n) => !Number.isFinite(n))) return null;
  const out = Object.fromEntries(KEYS.map((k, i) => [k, parts[i]])) as unknown as Inputs;
  const ok = out.years >= 3 && out.years <= 20 && out.shares > 0 && out.price > 0 && out.revenue > 0 && out.salesToCapital > 0 && out.terminalRoic > 0 && out.wacc > out.terminalGrowth;
  return ok ? { ...out, years: Math.round(out.years) } : null;
}

const nf = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
export const rs = (n: number) => `${n < 0 ? "−" : ""}₹${nf.format(Math.abs(Math.round(n)))}`;
export const cr = (n: number) => `${rs(n)} cr`;
export const pct = (n: number, d = 1) => `${n < 0 ? "−" : ""}${Math.abs(n * 100).toFixed(d)}%`;
