import { useEffect, useMemo, useState } from "react";
import { impliedGrowth, sensitivity, simulate, tornado, value, type Inputs, type Spread } from "./dcf";
import { DRIVER_LABEL, EXAMPLE, FIELDS, STEPS, cr, decode, encode, pct, rs, type Field } from "./model";
import { Bridge, Distribution, GrowthRuler, Tornado } from "./charts";
import { ThemeToggle } from "./ThemeToggle";

interface Saved { name: string; code: string }
const STORE = "intrinsic-cases";
const load = (): Saved[] => {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORE) ?? "[]");
    return Array.isArray(raw) ? raw.filter((c): c is Saved => typeof c?.name === "string" && typeof c?.code === "string" && decode(c.code) !== null) : [];
  } catch {
    return [];
  }
};

function NumberField({ field, value: v, onChange }: { field: Field; value: number; onChange: (n: number) => void }) {
  const scale = field.kind === "pct" ? 100 : 1;
  const shown = +(v * scale).toFixed(3);
  const [draft, setDraft] = useState<string | null>(null);
  const id = `f-${field.key}`;
  const bad = draft !== null && (draft.trim() === "" || !Number.isFinite(+draft) || +draft < field.min || +draft > field.max);
  const slider = field.kind === "pct" || field.key === "years" || field.key === "salesToCapital";
  return (
    <div className="field">
      <label htmlFor={id}>{field.label}</label>
      <div className="entry">
        <input id={id} inputMode="decimal" value={draft ?? shown} aria-invalid={bad} aria-describedby={`${id}-help`}
          onChange={(e) => {
            setDraft(e.target.value);
            const n = +e.target.value;
            if (e.target.value.trim() !== "" && Number.isFinite(n) && n >= field.min && n <= field.max) onChange((field.key === "years" ? Math.round(n) : n) / scale);
          }}
          onBlur={() => setDraft(null)} />
        {field.kind === "pct" && <span aria-hidden="true">%</span>}
      </div>
      {slider && <input type="range" aria-label={`${field.label}, slider`} min={field.min} max={field.max} step={field.step} value={shown} onChange={(e) => { setDraft(null); onChange(+e.target.value / scale); }} />}
      <p id={`${id}-help`} className={bad ? "help bad" : "help"}>{bad ? `Enter a number from ${field.min} to ${field.max}.` : field.help}</p>
    </div>
  );
}

export function App() {
  const [inputs, setInputs] = useState<Inputs>(() => decode(location.hash.slice(1)) ?? EXAMPLE);
  const [spread, setSpread] = useState<Spread>({ growth: 0.03, margin: 0.025, wacc: 0.0075 });
  const [saved, setSaved] = useState<Saved[]>(load);
  const [name, setName] = useState("");
  const [copied, setCopied] = useState("");

  const code = encode(inputs);
  useEffect(() => {
    const t = setTimeout(() => history.replaceState(null, "", `#${code}`), 250);
    return () => clearTimeout(t);
  }, [code]);
  useEffect(() => {
    const onHash = () => { const d = decode(location.hash.slice(1)); if (d) setInputs(d); };
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => {
    try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { /* cases then last for this visit only */ }
  }, [saved]);

  const set = (key: keyof Inputs, n: number) => setInputs((p) => {
    const next = { ...p, [key]: n };
    // The perpetuity breaks when the two rates meet, so moving one pushes the other.
    if (next.wacc < next.terminalGrowth + 0.015) {
      if (key === "wacc") next.terminalGrowth = next.wacc - 0.015;
      else next.wacc = next.terminalGrowth + 0.015;
    }
    return next;
  });

  const v = useMemo(() => value(inputs), [inputs]);
  const implied = useMemo(() => impliedGrowth(inputs), [inputs]);
  const sim = useMemo(() => simulate(inputs, spread), [inputs, spread]);
  const drivers = useMemo(() => tornado(inputs, { ...STEPS, terminalGrowth: Math.min(STEPS.terminalGrowth, (inputs.wacc - inputs.terminalGrowth) / 2 - 0.001), wacc: Math.min(STEPS.wacc, (inputs.wacc - inputs.terminalGrowth) / 2) }), [inputs]);
  const waccs = [-0.02, -0.01, 0, 0.01, 0.02].map((d) => inputs.wacc + d);
  const terms = [-0.01, -0.005, 0, 0.005, 0.01].map((d) => inputs.terminalGrowth + d);
  const grid = useMemo(() => sensitivity(inputs, waccs, terms), [inputs]);

  const gap = implied === null ? null : implied - inputs.growth;
  const verdict = gap === null
    ? "No growth rate between −20% and 60% explains this price. Check the margin, the share count and the discount rate."
    : Math.abs(gap) < 0.005
      ? "Your view and the market's are about the same, so the price is close to your value."
      : gap > 0
        ? `That is ${(gap * 100).toFixed(1)} points a year more than your case. You would need to believe more than you do now to pay this price.`
        : `That is ${(-gap * 100).toFixed(1)} points a year less than your case. If you are right, the price is asking for too little.`;

  return (
    <>
      <header className="bar">
        <strong className="brand">Intrinsic</strong>
        <nav aria-label="Page">
          <button type="button" onClick={async () => {
            history.replaceState(null, "", `#${code}`);
            try { await navigator.clipboard.writeText(location.href); setCopied("Link copied"); } catch { setCopied("Copy the link from the address bar"); }
            setTimeout(() => setCopied(""), 2500);
          }}>{copied || "Copy link to this case"}</button>
          <ThemeToggle />
        </nav>
      </header>

      <main>
        <section className="lead">
          <h1>{implied === null ? <>At {rs(inputs.price)}, the price can’t be explained by growth alone.</> : <>At {rs(inputs.price)}, the market is paying for {pct(implied)} growth a year.</>}</h1>
          <p>{verdict}</p>
          <GrowthRuler inputs={inputs} />
        </section>

        <div className="desk">
          <form className="inputs" onSubmit={(e) => e.preventDefault()} aria-label="Assumptions">
            <div className="inputs-head">
              <h2>Your case</h2>
              <button type="button" onClick={() => setInputs(EXAMPLE)}>Reset</button>
            </div>
            <p className="help">It opens with a made-up company. Replace the numbers with ones from an annual report.</p>
            {FIELDS.map((g) => (
              <fieldset key={g.title}>
                <legend>{g.title}</legend>
                {g.fields.map((f) => <NumberField key={f.key} field={f} value={inputs[f.key]} onChange={(n) => set(f.key, n)} />)}
              </fieldset>
            ))}
          </form>

          <div className="results">
            <section>
              <h2>Your case is worth {rs(v.perShare)} a share, {pct(Math.abs(v.upside), 0)} {v.upside >= 0 ? "above" : "below"} the price</h2>
              <p className="note">{pct(v.terminalShare, 0)} of the business value comes after year {inputs.years}. The higher that share, the more the answer rests on the long-run assumptions.</p>
              <Bridge v={v} netDebt={inputs.netDebt} shares={inputs.shares} />
            </section>

            <section>
              <h2>{pct(sim.chanceAbovePrice, 0)} of 5,000 simulated cases are worth more than the price</h2>
              <p className="note">Each run draws growth, final margin and discount rate around your case. Eight in ten land between {rs(sim.p10)} and {rs(sim.p90)}. The chart leaves out the most extreme 2%.</p>
              <Distribution sim={sim} price={inputs.price} />
              <div className="spreads">
                {([["growth", "Growth", 0.08], ["margin", "Margin", 0.08], ["wacc", "Discount rate", 0.03]] as const).map(([k, label, max]) => (
                  <label key={k}>How unsure: {label.toLowerCase()}, ±{(spread[k] * 100).toFixed(2).replace(/\.?0+$/, "")} pts
                    <input type="range" min={0} max={max} step={0.0025} value={spread[k]} onChange={(e) => setSpread({ ...spread, [k]: +e.target.value })} />
                  </label>
                ))}
              </div>
            </section>

            <section>
              <h2>{DRIVER_LABEL[drivers[0].driver].replace(/ ±.*/, "")} matters most here</h2>
              <p className="note">Value per share when one assumption moves and the rest stay put.</p>
              <Tornado rows={drivers} base={v.perShare} labels={DRIVER_LABEL} />
            </section>

            <section>
              <h2>Discount rate against long-run growth</h2>
              <p className="note">Shaded cells are worth more than {rs(inputs.price)}. Your case is outlined.</p>
              <div className="scroll">
                <table className="grid">
                  <thead><tr><th scope="col">Discount rate</th>{terms.map((t) => <th scope="col" key={t}>{pct(t, 2)}</th>)}</tr></thead>
                  <tbody>{grid.map((row, r) => (
                    <tr key={r}><th scope="row">{pct(waccs[r], 2)}</th>{row.map((c, i) => <td key={i} className={`${c !== null && c > inputs.price ? "over" : ""} ${r === 2 && i === 2 ? "here" : ""}`}>{c === null ? "n/a" : rs(c)}</td>)}</tr>
                  ))}</tbody>
                </table>
              </div>
            </section>

            <section>
              <h2>Saved cases</h2>
              <form className="save" onSubmit={(e) => { e.preventDefault(); if (!name.trim()) return; setSaved([...saved.filter((s) => s.name !== name.trim()), { name: name.trim(), code }]); setName(""); }}>
                <label htmlFor="case-name">Name this case</label>
                <input id="case-name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
                <button type="submit" disabled={!name.trim()}>Save case</button>
              </form>
              {saved.length === 0 ? <p className="note">Save a cautious case and a hopeful one, then compare them here. Cases stay in this browser.</p> : (
                <div className="scroll"><table>
                  <thead><tr><th scope="col">Case</th><th scope="col">Growth</th><th scope="col">Margin</th><th scope="col">Rate</th><th scope="col">Value</th><th scope="col">vs price</th><th scope="col"><span className="sr">Actions</span></th></tr></thead>
                  <tbody>{saved.map((s) => {
                    const i = decode(s.code)!;
                    const sv = value(i);
                    return <tr key={s.name}><th scope="row">{s.name}</th><td>{pct(i.growth)}</td><td>{pct(i.marginTarget)}</td><td>{pct(i.wacc, 2)}</td><td>{rs(sv.perShare)}</td><td>{sv.upside >= 0 ? "+" : ""}{pct(sv.upside, 0)}</td><td className="acts"><button type="button" onClick={() => setInputs(i)}>Open</button> <button type="button" onClick={() => setSaved(saved.filter((x) => x !== s))}>Remove</button></td></tr>;
                  })}</tbody>
                </table></div>
              )}
            </section>

            <details>
              <summary>Year-by-year forecast</summary>
              <div className="scroll"><table>
                <thead><tr><th scope="col">Year</th><th scope="col">Growth</th><th scope="col">Revenue</th><th scope="col">Margin</th><th scope="col">After-tax profit</th><th scope="col">Reinvested</th><th scope="col">Free cash flow</th><th scope="col">Today’s value</th></tr></thead>
                <tbody>{v.rows.map((r) => <tr key={r.year}><th scope="row">{r.year}</th><td>{pct(r.growth)}</td><td>{cr(r.revenue)}</td><td>{pct(r.margin)}</td><td>{cr(r.nopat)}</td><td>{cr(r.reinvestment)}</td><td>{cr(r.fcf)}</td><td>{cr(r.pv)}</td></tr>)}</tbody>
              </table></div>
            </details>
          </div>
        </div>
      </main>
      <footer>Built by <a href="https://github.com/abhigyanchaturvedi02">Abhigyan Chaturvedi</a>. A model of your assumptions, not investment advice. <a href="https://github.com/abhigyanchaturvedi02/intrinsic">Source</a> · <a href="privacy/">Privacy</a></footer>
    </>
  );
}
