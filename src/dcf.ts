/** Valuation engine. Pure functions, no DOM. Rates are decimals (0.12 = 12%), money is in ₹ crore, prices in ₹. */

export interface Inputs {
  revenue: number;
  /** Growth in year 1. Fades in a straight line to terminalGrowth by the final year. */
  growth: number;
  years: number;
  marginNow: number;
  marginTarget: number;
  taxRate: number;
  /** Revenue added per ₹1 reinvested. Higher means growth needs less capital. */
  salesToCapital: number;
  wacc: number;
  terminalGrowth: number;
  /** Return on new capital after the forecast ends. Sets how much must be reinvested to keep growing. */
  terminalRoic: number;
  netDebt: number;
  /** Shares outstanding, in crore. */
  shares: number;
  price: number;
}

export interface YearRow {
  year: number;
  growth: number;
  revenue: number;
  margin: number;
  nopat: number;
  reinvestment: number;
  fcf: number;
  discount: number;
  pv: number;
}

export interface Valuation {
  rows: YearRow[];
  pvForecast: number;
  terminalValue: number;
  pvTerminal: number;
  enterprise: number;
  equity: number;
  perShare: number;
  upside: number;
  terminalShare: number;
}

/** Growth holds for the first half of the forecast, then fades to the terminal rate. */
export function growthPath(start: number, end: number, years: number): number[] {
  const hold = Math.ceil(years / 2);
  return Array.from({ length: years }, (_, i) => {
    if (i < hold || years === hold) return start;
    return start + ((end - start) * (i - hold + 1)) / (years - hold);
  });
}

export function value(i: Inputs): Valuation {
  if (i.wacc <= i.terminalGrowth) throw new RangeError("The discount rate must be higher than long-run growth.");
  const rows: YearRow[] = [];
  let revenue = i.revenue;
  let discount = 1;
  growthPath(i.growth, i.terminalGrowth, i.years).forEach((g, idx) => {
    const next = revenue * (1 + g);
    const margin = i.marginNow + ((i.marginTarget - i.marginNow) * (idx + 1)) / i.years;
    const nopat = next * margin * (1 - i.taxRate);
    const reinvestment = (next - revenue) / i.salesToCapital;
    discount /= 1 + i.wacc;
    const fcf = nopat - reinvestment;
    rows.push({ year: idx + 1, growth: g, revenue: next, margin, nopat, reinvestment, fcf, discount, pv: fcf * discount });
    revenue = next;
  });
  const terminalNopat = revenue * (1 + i.terminalGrowth) * i.marginTarget * (1 - i.taxRate);
  const terminalFcf = terminalNopat * (1 - i.terminalGrowth / i.terminalRoic);
  const terminalValue = terminalFcf / (i.wacc - i.terminalGrowth);
  const pvForecast = rows.reduce((s, r) => s + r.pv, 0);
  const pvTerminal = terminalValue * discount;
  const enterprise = pvForecast + pvTerminal;
  const equity = enterprise - i.netDebt;
  const perShare = equity / i.shares;
  return {
    rows, pvForecast, terminalValue, pvTerminal, enterprise, equity, perShare,
    upside: perShare / i.price - 1,
    terminalShare: enterprise === 0 ? 0 : pvTerminal / enterprise,
  };
}

/**
 * Reverse DCF: the starting growth rate at which the model equals today's price.
 * Returns null when no rate between -20% and 60% gets there.
 */
export function impliedGrowth(i: Inputs): number | null {
  const gap = (growth: number) => value({ ...i, growth }).perShare - i.price;
  let lo = -0.2;
  let hi = 0.6;
  let gLo = gap(lo);
  if (gLo * gap(hi) > 0) return null;
  for (let n = 0; n < 80; n++) {
    const mid = (lo + hi) / 2;
    const g = gap(mid);
    if (g * gLo > 0) { lo = mid; gLo = g; } else hi = mid;
  }
  return (lo + hi) / 2;
}

export type Driver = "growth" | "marginTarget" | "wacc" | "terminalGrowth" | "salesToCapital";

/** Value per share when each driver moves by its step, everything else held still. Largest swing first. */
export function tornado(i: Inputs, steps: Record<Driver, number>) {
  return (Object.keys(steps) as Driver[])
    .map((driver) => {
      const at = (d: number) => value({ ...i, [driver]: i[driver] + d }).perShare;
      const low = at(-steps[driver]);
      const high = at(steps[driver]);
      return { driver, low, high, swing: Math.abs(high - low) };
    })
    .sort((a, b) => b.swing - a.swing);
}

export function sensitivity(i: Inputs, waccs: number[], terminals: number[]): (number | null)[][] {
  return waccs.map((wacc) => terminals.map((terminalGrowth) => (wacc - terminalGrowth < 0.005 ? null : value({ ...i, wacc, terminalGrowth }).perShare)));
}

/** Small, fast seeded generator, so a simulation can be repeated exactly. */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Spread { growth: number; margin: number; wacc: number }

export interface Simulation { values: Float64Array; p10: number; p50: number; p90: number; mean: number; chanceAbovePrice: number }

/** Draws growth, margin and discount rate from normal distributions around the inputs. */
export function simulate(i: Inputs, sd: Spread, runs = 5000, seed = 7): Simulation {
  const rand = mulberry32(seed);
  const normal = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  const values = new Float64Array(runs);
  for (let n = 0; n < runs; n++) {
    values[n] = value({
      ...i,
      growth: Math.max(-0.5, i.growth + normal() * sd.growth),
      marginTarget: Math.min(0.9, i.marginTarget + normal() * sd.margin),
      wacc: Math.max(i.terminalGrowth + 0.02, i.wacc + normal() * sd.wacc),
    }).perShare;
  }
  values.sort();
  const q = (p: number) => values[Math.min(runs - 1, Math.floor(p * runs))];
  let above = 0;
  let sum = 0;
  for (const v of values) { sum += v; if (v > i.price) above++; }
  return { values, p10: q(0.1), p50: q(0.5), p90: q(0.9), mean: sum / runs, chanceAbovePrice: above / runs };
}

export function histogram(values: Float64Array, bins: number): { from: number; to: number; count: number }[] {
  const lo = values[Math.floor(values.length * 0.005)];
  const hi = values[Math.floor(values.length * 0.985)];
  const width = (hi - lo) / bins || 1;
  const out = Array.from({ length: bins }, (_, b) => ({ from: lo + b * width, to: lo + (b + 1) * width, count: 0 }));
  for (const v of values) {
    const b = Math.floor((v - lo) / width);
    if (b >= 0 && b < bins) out[b].count++;
  }
  return out;
}
