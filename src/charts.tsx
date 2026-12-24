import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Simulation, Valuation, Inputs } from "./dcf";
import { histogram, impliedGrowth } from "./dcf";
import { cr, pct, rs } from "./model";

/** Measures its box so SVG text stays at its real size on every screen. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, e.contentRect.width)));
    if (ref.current) ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

function Plot({ height, label, children }: { height: number; label: string; children: (w: number, tip: (t: string | null) => void) => ReactNode }) {
  const [ref, w] = useWidth();
  const [tip, setTip] = useState<string | null>(null);
  return (
    <div className="plot" ref={ref}>
      <svg width={w} height={height} viewBox={`0 0 ${w} ${height}`} role="img" aria-label={label} onPointerLeave={() => setTip(null)}>
        {children(w, setTip)}
      </svg>
      <p className="readout" aria-live="polite">{tip ?? "\u00a0"}</p>
    </div>
  );
}

/** The one picture the tool exists for: your growth view against the one in the price. */
export function GrowthRuler({ inputs }: { inputs: Inputs }) {
  const implied = impliedGrowth(inputs);
  const [ref, w] = useWidth();
  const lo = -0.05;
  const hi = Math.max(0.35, (implied ?? 0) + 0.05, inputs.growth + 0.05);
  const x = (g: number) => 20 + ((g - lo) / (hi - lo)) * (w - 40);
  const ticks = [];
  for (let t = lo; t <= hi + 1e-9; t += 0.01) ticks.push(Math.round(t * 100));
  const labelStep = w < 520 ? 10 : 5;
  const clash = implied !== null && Math.abs(x(implied) - x(inputs.growth)) < 120;
  const anchor = (px: number) => (px < 90 ? "start" : px > w - 90 ? "end" : "middle") as "start" | "middle" | "end";
  return (
    <div className="ruler" ref={ref}>
      <svg width={w} height={124} role="img" aria-label={`Growth ruler. Priced in: ${implied === null ? "no answer" : pct(implied)}. Your case: ${pct(inputs.growth)}.`}>
        {implied !== null && <rect className="gap" x={Math.min(x(implied), x(inputs.growth))} width={Math.abs(x(implied) - x(inputs.growth))} y={48} height={14} />}
        {ticks.map((t) => (
          <g key={t}>
            <line className="tick" x1={x(t / 100)} x2={x(t / 100)} y1={62} y2={t % 5 === 0 ? 76 : 69} />
            {t % labelStep === 0 && <text className="axis" x={x(t / 100)} y={92} textAnchor="middle">{t}%</text>}
          </g>
        ))}
        <line className="baseline" x1={x(lo)} x2={x(hi)} y1={62} y2={62} />
        {implied !== null && (
          <g className="mark-price">
            <line x1={x(implied)} x2={x(implied)} y1={clash ? 16 : 30} y2={62} />
            <text x={x(implied)} y={clash ? 12 : 24} textAnchor={anchor(x(implied))}>Priced in {pct(implied)}</text>
          </g>
        )}
        <g className="mark-you">
          <line x1={x(inputs.growth)} x2={x(inputs.growth)} y1={clash ? 62 : 30} y2={clash ? 104 : 62} />
          <text x={x(inputs.growth)} y={clash ? 118 : 24} textAnchor={anchor(x(inputs.growth))}>Your case {pct(inputs.growth)}</text>
        </g>
      </svg>
    </div>
  );
}

export function Bridge({ v, netDebt, shares }: { v: Valuation; netDebt: number; shares: number }) {
  const steps = [
    { name: "Forecast years", from: 0, to: v.pvForecast / shares },
    { name: "After the forecast", from: v.pvForecast / shares, to: v.enterprise / shares },
    { name: netDebt >= 0 ? "Net debt" : "Net cash", from: v.enterprise / shares, to: v.equity / shares },
    { name: "Value per share", from: 0, to: v.equity / shares },
  ];
  const max = Math.max(...steps.flatMap((s) => [s.from, s.to]), 1);
  const min = Math.min(...steps.flatMap((s) => [s.from, s.to]), 0);
  return (
    <Plot height={196} label="How the value per share is built up">
      {(w, tip) => {
        const left = w < 480 ? 124 : 150;
        const x = (n: number) => left + ((n - min) / (max - min)) * (w - left - 76);
        return steps.map((s, i) => {
          const a = Math.min(x(s.from), x(s.to));
          const b = Math.max(x(s.from), x(s.to));
          const y = 8 + i * 46;
          const delta = s.to - s.from;
          return (
            <g key={s.name} onPointerMove={() => tip(`${s.name}: ${rs(delta)} per share, ${cr(delta * shares)} in total`)}>
              <rect x={0} y={y - 6} width={w} height={44} fill="transparent" />
              <text className="label" x={0} y={y + 20}>{s.name}</text>
              <rect className={i === 3 ? "fill-you" : i === 2 && netDebt > 0 ? "fill-off" : "fill-soft"} x={a} y={y} width={Math.max(2, b - a)} height={30} rx={3} />
              {i < 3 && <line className="link" x1={x(s.to)} x2={x(s.to)} y1={y + 30} y2={y + 46} />}
              <text className="value" x={b + 8} y={y + 20}>{rs(delta)}</text>
            </g>
          );
        });
      }}
    </Plot>
  );
}

export function Distribution({ sim, price }: { sim: Simulation; price: number }) {
  return (
    <Plot height={230} label={`Spread of simulated values. ${pct(sim.chanceAbovePrice, 0)} are above the price.`}>
      {(w, tip) => {
        const bins = histogram(sim.values, w < 480 ? 28 : 48);
        const lo = Math.min(bins[0].from, price);
        const hi = Math.max(bins[bins.length - 1].to, price * 1.02);
        const top = Math.max(...bins.map((b) => b.count));
        const x = (n: number) => ((n - lo) / (hi - lo)) * w;
        const y = (c: number) => 200 - (c / top) * 166;
        const px = x(price);
        const right = px > w - 130;
        return (
          <>
            {bins.map((b) => {
              const mid = (b.from + b.to) / 2;
              return (
                <rect key={b.from} className={mid > price ? "fill-you" : "fill-soft"} x={x(b.from) + 1} width={Math.max(1, x(b.to) - x(b.from) - 2)} y={y(b.count)} height={200 - y(b.count)} rx={2}
                  onPointerMove={() => tip(`${rs(b.from)} to ${rs(b.to)}: ${pct(b.count / sim.values.length)} of runs`)} />
              );
            })}
            <line className="baseline" x1={0} x2={w} y1={200} y2={200} />
            <line className="price-line" x1={px} x2={px} y1={14} y2={200} />
            <text className="value" x={right ? px - 8 : px + 8} y={22} textAnchor={right ? "end" : "start"}>Price {rs(price)}</text>
            <text className="axis" x={0} y={220}>{rs(lo)}</text>
            <text className="axis" x={w} y={220} textAnchor="end">{rs(hi)}</text>
          </>
        );
      }}
    </Plot>
  );
}

export function Tornado({ rows, base, labels }: { rows: { driver: string; low: number; high: number }[]; base: number; labels: Record<string, string> }) {
  const all = rows.flatMap((r) => [r.low, r.high]);
  const reach = Math.max(...all.map((n) => Math.abs(n - base)), 1);
  return (
    <Plot height={rows.length * 48 + 6} label="Which assumption moves the value most">
      {(w, tip) => {
        const left = w < 480 ? 0 : 156;
        const x = (n: number) => left + 44 + ((n - base + reach) / (2 * reach)) * (w - left - 88);
        const inline = left === 0;
        return (
          <>
            <line className="baseline" x1={x(base)} x2={x(base)} y1={0} y2={rows.length * 48} />
            {rows.map((r, i) => {
              const y = i * 48 + (inline ? 18 : 12);
              const a = Math.min(r.low, r.high);
              const b = Math.max(r.low, r.high);
              return (
                <g key={r.driver} onPointerMove={() => tip(`${labels[r.driver]}: ${rs(a)} to ${rs(b)} per share`)}>
                  <rect x={0} y={i * 48} width={w} height={48} fill="transparent" />
                  <text className="label" x={0} y={inline ? y - 6 : y + 16}>{labels[r.driver]}</text>
                  <rect className="fill-soft" x={x(a)} width={Math.max(0, x(base) - x(a) - 1)} y={y} height={22} rx={3} />
                  <rect className="fill-you" x={x(base) + 1} width={Math.max(0, x(b) - x(base) - 1)} y={y} height={22} rx={3} />
                  <text className="axis" x={x(a) - 5} y={y + 15} textAnchor="end">{rs(a)}</text>
                  <text className="axis" x={x(b) + 5} y={y + 15}>{rs(b)}</text>
                </g>
              );
            })}
          </>
        );
      }}
    </Plot>
  );
}
