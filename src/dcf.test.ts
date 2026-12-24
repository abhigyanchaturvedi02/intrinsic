import { describe, expect, it } from "vitest";
import { growthPath, histogram, impliedGrowth, sensitivity, simulate, tornado, value, type Inputs } from "./dcf";

const base: Inputs = { revenue: 1000, growth: 0.12, years: 10, marginNow: 0.15, marginTarget: 0.18, taxRate: 0.25, salesToCapital: 2, wacc: 0.12, terminalGrowth: 0.05, terminalRoic: 0.15, netDebt: 100, shares: 10, price: 200 };

describe("value", () => {
  it("matches the Gordon growth formula when nothing changes year to year", () => {
    // Steady state: constant growth, constant margin, and reinvestment that matches terminal ROIC.
    const g = 0.05, m = 0.2, t = 0.25, roic = 0.15, wacc = 0.12;
    const i = { ...base, growth: g, marginNow: m, marginTarget: m, terminalRoic: roic, terminalGrowth: g, wacc, netDebt: 0 };
    // Sales-to-capital that gives the same reinvestment as g / ROIC of next year's NOPAT.
    i.salesToCapital = (g / (1 + g)) / ((g / roic) * m * (1 - t));
    const fcf1 = 1000 * (1 + g) * m * (1 - t) * (1 - g / roic);
    expect(value(i).enterprise).toBeCloseTo(fcf1 / (wacc - g), 6);
  });
  it("takes net debt off one for one", () => {
    expect(value(base).equity - value({ ...base, netDebt: 600 }).equity).toBeCloseTo(500, 8);
  });
  it("refuses a discount rate at or below long-run growth", () => {
    expect(() => value({ ...base, wacc: 0.05 })).toThrow(RangeError);
  });
  it("adds no value from growth when new capital earns only its cost", () => {
    const i = { ...base, growth: 0, terminalRoic: 0.12, years: 1 };
    // TV = NOPAT(1+g)(1-g/r)/(r-g) = NOPAT(1+g)/r, so TV/(1+g) is the same for any g.
    const tv = (g: number) => value({ ...i, terminalGrowth: g }).terminalValue / (value({ ...i, terminalGrowth: g }).rows[0].revenue * (1 + g));
    expect(tv(0.02)).toBeCloseTo(tv(0.06), 10);
  });
});

describe("impliedGrowth", () => {
  it("round-trips: valuing at the implied growth returns the price", () => {
    const g = impliedGrowth(base)!;
    expect(value({ ...base, growth: g }).perShare).toBeCloseTo(base.price, 6);
  });
  it("gives null for a price no growth rate can explain", () => {
    expect(impliedGrowth({ ...base, price: 1e9 })).toBeNull();
  });
});

describe("growthPath", () => {
  it("holds, then lands exactly on the terminal rate", () => {
    const p = growthPath(0.2, 0.05, 10);
    expect(p.slice(0, 5)).toEqual([0.2, 0.2, 0.2, 0.2, 0.2]);
    expect(p[9]).toBeCloseTo(0.05, 12);
  });
});

describe("analysis", () => {
  it("orders the tornado by swing", () => {
    const t = tornado(base, { growth: 0.02, marginTarget: 0.02, wacc: 0.01, terminalGrowth: 0.01, salesToCapital: 0.5 });
    expect(t.map((x) => x.swing)).toEqual(t.map((x) => x.swing).sort((a, b) => b - a));
  });
  it("leaves impossible sensitivity cells empty and the centre equal to the base case", () => {
    const s = sensitivity(base, [0.05, 0.12], [0.05]);
    expect(s[0][0]).toBeNull();
    expect(s[1][0]).toBeCloseTo(value(base).perShare, 10);
  });
  it("is repeatable for a seed and centred near the base case", () => {
    const sd = { growth: 0.02, margin: 0.01, wacc: 0.005 };
    const a = simulate(base, sd, 4000, 1);
    expect(simulate(base, sd, 4000, 1).mean).toBe(a.mean);
    expect(a.p50 / value(base).perShare).toBeGreaterThan(0.95);
    expect(a.p50 / value(base).perShare).toBeLessThan(1.05);
    expect(a.p10).toBeLessThan(a.p90);
    expect(histogram(a.values, 30).reduce((s, b) => s + b.count, 0)).toBeGreaterThan(3850);
  });
});
