import { useMemo, useState } from "react";
import type { NutritionData } from "../../lib/nutrition";
import { addDays, dayTotals, targetFor, todayYmd, trendWeights } from "../../lib/nutrition";
import type { DayActivity } from "../../lib/health";
import { expenditureSeries, KCAL_PER_KG } from "../../lib/expenditure";
import { PHASE_LABEL, type Phase } from "../../lib/readiness";
import { currentPhase, rateBand, usePhases } from "../../lib/phases";
import { fmtKcal } from "./bits";

// Macro calculator: for your own research. It never saves or changes targets.
//  Calories = estimated burn (from logging and trend weight) ± planned steps vs recent ± the phase's rate.
//  Protein and fat are set in g/kg of trend weight; carbs are the rest, so the total always matches.
//  Guidance: Helms, Aragon & Fitschen 2014 (protein 2.3–3.1 g/kg lean mass, fat 15–30% of calories when cutting,
//  lose 0.5–1% a week); Whittaker & Wu 2021 (fat cut from ~40% to ~20% of calories lowered men's testosterone 10–15%).

const KINDS: Phase[] = ["deficit", "maintenance", "surplus"];
const RATES: Record<Phase, number[]> = { deficit: [-0.5, -0.75, -1], maintenance: [0], surplus: [0.25, 0.5] };
/** Walking costs about 0.5 kcal per kg per km, at roughly 1,300 steps a km. */
const KCAL_PER_STEP_PER_KG = 0.5 / 1300;
const round10 = (x: number) => Math.round(x / 10) * 10;
const r5 = (x: number) => Math.round(x / 5) * 5;
const pctTxt = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x)}%`;
const signed = (x: number, unit = "") => `${x > 0 ? "+" : x < 0 ? "−" : "±"}${fmtKcal(Math.abs(x))}${unit}`;

function Stepper({ value, min, max, step, dp, onChange, label, wide }: { value: number; min: number; max: number; step: number; dp: number; onChange: (v: number) => void; label: string; wide?: boolean }) {
  const set = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v / step) * step)));
  return (
    <div className="mc-step">
      <button type="button" aria-label={`Less ${label}`} disabled={value <= min + 1e-9} onClick={() => set(value - step)}>−</button>
      <span className="num" style={wide ? { minWidth: 84 } : undefined}>{dp ? value.toFixed(dp) : fmtKcal(value)}</span>
      <button type="button" aria-label={`More ${label}`} disabled={value >= max - 1e-9} onClick={() => set(value + step)}>+</button>
    </div>
  );
}

export default function MacroCalculator({ nutri, activity, onClose }: { nutri: NutritionData; activity: DayActivity[]; onClose: () => void }) {
  usePhases();
  const today = todayYmd();
  const trend = useMemo(() => trendWeights(nutri.weights), [nutri.weights]);
  const kg = trend.length ? trend[trend.length - 1].trend : null;
  const totals = useMemo(() => dayTotals(nutri), [nutri]);
  const series = useMemo(() => expenditureSeries(totals, nutri.weights), [totals, nutri.weights]);
  const lastBurn = series[series.length - 1];
  const burnEst = lastBurn && lastBurn.day >= addDays(today, -3) ? round10(lastBurn.burn) : null;
  const cur = targetFor(nutri.targets.filter((t) => !t.day_only), today);
  const bf = [...nutri.bodyFats].sort((a, b) => b.measured_on.localeCompare(a.measured_on))[0];
  const bfOk = bf && bf.measured_on >= addDays(today, -183) ? bf : null;

  // Steps: average of the last 4 weeks (needs at least a week of data)
  const recent = activity.filter((a) => a.day < today && a.day >= addDays(today, -28) && (a.steps ?? 0) > 0);
  const avgSteps = recent.length >= 7 ? Math.round(recent.reduce((s, a) => s + (a.steps ?? 0), 0) / recent.length / 100) * 100 : null;

  const phase = currentPhase();
  const [kind, setKind] = useState<Phase>(phase?.kind ?? "deficit");
  const [rate, setRate] = useState<number>(() => {
    if (!phase || phase.kind === "maintenance") return phase ? 0 : -0.5;
    const b = rateBand(phase), mid = (b.lo + b.hi) / 2;
    return RATES[phase.kind].reduce((best, r) => (Math.abs(r - mid) < Math.abs(best - mid) ? r : best), RATES[phase.kind][0]);
  });
  const [custom, setCustom] = useState<string | null>(null);
  const [maintIn, setMaintIn] = useState("");
  const [steps, setSteps] = useState<number | null>(avgSteps);
  const [kcalIn, setKcalIn] = useState<string | null>(null); // set calories yourself
  const [pgk, setPgk] = useState(() => (cur?.protein && kg ? Math.round((cur.protein / kg) * 10) / 10 : 2.2));
  const [fgk, setFgk] = useState(() => (cur?.fat && kg ? Math.round((cur.fat / kg) * 20) / 20 : 0.8));
  const [high, setHigh] = useState(false);
  const [highAdd, setHighAdd] = useState(420);

  if (kg == null) {
    return (
      <>
        <Head onClose={onClose} />
        <section className="panel"><p className="muted" style={{ margin: 0 }}>Log a few weigh-ins first: the calculator works from your trend weight.</p></section>
      </>
    );
  }

  const pickKind = (k: Phase) => { setKind(k); setCustom(null); setRate(k === "deficit" ? -0.5 : k === "surplus" ? 0.25 : 0); };
  const customRate = custom != null ? Number(custom.replace("−", "-").replace(",", ".")) : null;
  const rateNow = kind === "maintenance" ? 0 : custom != null ? (Number.isFinite(customRate) ? customRate! : 0) : rate;
  const rateOk = kind === "maintenance" || (Number.isFinite(rateNow) && Math.abs(rateNow) <= 2 && (kind === "deficit" ? rateNow < 0 : rateNow > 0));
  const kgWeek = (kg * rateNow) / 100;
  const delta = round10((kgWeek * KCAL_PER_KG) / 7);

  const maintTyped = maintIn.trim() ? Number(maintIn.replace(/[^\d.]/g, "")) : null;
  const burn = burnEst ?? (maintTyped && maintTyped >= 1000 && maintTyped <= 6000 ? maintTyped : null);
  const stepAdj = burnEst != null && avgSteps != null && steps != null ? round10((steps - avgSteps) * KCAL_PER_STEP_PER_KG * kg) : 0;
  const auto = burn != null && rateOk ? round10(burn + stepAdj + delta) : null;
  const typed = kcalIn != null && kcalIn.trim() ? Number(kcalIn.replace(/[^\d.]/g, "")) : null;
  const kcal = kcalIn != null ? (typed && typed >= 800 && typed <= 8000 ? typed : null) : auto;

  const curRate = cur && burnEst ? ((((cur.kcal - burnEst) * 7) / KCAL_PER_KG / kg) * 100) : null;

  return (
    <>
      <Head onClose={onClose} />
      <div className="mc">
        <div className="mc-col">
        <section className="panel">
          <div className="mc-k"><h2>Phase</h2><span className="small muted">what you're planning</span></div>
          <div className="seg" role="radiogroup" aria-label="Phase">
            {KINDS.map((k) => <button key={k} type="button" role="radio" aria-checked={kind === k} className={kind === k ? "on" : ""} onClick={() => pickKind(k)}>{PHASE_LABEL[k]}</button>)}
          </div>
          {kind === "maintenance" ? <p className="mc-note">Hold your weight: calories match your burn.</p> : (
            <>
              <div className="mc-chips" role="radiogroup" aria-label="Rate a week">
                {RATES[kind].map((r) => <button key={r} type="button" role="radio" aria-checked={custom == null && rate === r} className={custom == null && rate === r ? "on" : ""} onClick={() => { setRate(r); setCustom(null); }}>{pctTxt(r)}</button>)}
                <button type="button" role="radio" aria-checked={custom != null} className={custom != null ? "on" : ""} onClick={() => setCustom(custom ?? String(rate))}>Custom</button>
              </div>
              {custom != null && <label className="field"><span>% of bodyweight a week</span><input className="input" inputMode="decimal" value={custom} onChange={(e) => setCustom(e.target.value)} /></label>}
              {rateOk
                ? <div className="mc-line"><span className="muted">{pctTxt(rateNow)} a week at {kg.toFixed(1)} kg</span><b className="num">{kgWeek > 0 ? "+" : "−"}{Math.abs(kgWeek).toFixed(2)} kg/wk</b></div>
                : <p className="small error" style={{ margin: 0 }}>{kind === "deficit" ? "A deficit rate is below zero, e.g. −0.6." : "A surplus rate is above zero, e.g. 0.3."} Up to 2% a week.</p>}
              {kind === "deficit" && rateOk && rateNow < -1 && <p className="mc-warn amber">Faster than 1% a week risks losing more muscle; most guidance keeps it at 0.5–1%.</p>}
              {kind === "surplus" && rateOk && rateNow > 0.5 && <p className="mc-warn amber">Faster than 0.5% a week tends to add more fat than muscle.</p>}
            </>
          )}
        </section>

        <section className="panel">
          <div className="mc-k"><h2>Expenditure</h2><span className="small muted">last 4 weeks</span></div>
          {burnEst != null ? (
            <div className="mc-line"><span>Estimated burn<span className="small muted" style={{ display: "block" }}>from your logging and trend weight</span></span><b className="num">{fmtKcal(burnEst)}</b></div>
          ) : (
            <>
              <p className="mc-note">Not enough logging yet to estimate your burn (it needs 17 of the last 28 days). Enter your maintenance calories, e.g. from your coach.</p>
              <label className="field"><span>Maintenance calories</span><input className="input" inputMode="numeric" value={maintIn} placeholder="e.g. 2,300" onChange={(e) => setMaintIn(e.target.value)} /></label>
            </>
          )}
          {burnEst != null && avgSteps != null && steps != null && (
            <>
              <div className="mc-line mc-sep"><span>Steps a day<span className="small muted" style={{ display: "block" }}>you've averaged {fmtKcal(avgSteps)}</span></span><Stepper value={steps} min={0} max={40000} step={500} dp={0} onChange={setSteps} label="steps" wide /></div>
              <p className="mc-note">{stepAdj === 0 ? "About the same as recently, so no change to your burn." : `${steps < avgSteps ? "Fewer" : "More"} steps than recently: ${signed(stepAdj)} kcal a day (about ${Math.round(1000 * KCAL_PER_STEP_PER_KG * kg)} kcal per 1,000 steps at your weight).`}</p>
            </>
          )}
        </section>

        <section className="panel">
          <div className="mc-kcal"><h2>Calories</h2><b className="num">{kcal != null ? fmtKcal(kcal) : "–"}</b></div>
          {kcalIn != null ? (
            <>
              <label className="field"><span>Calories a day</span><input className="input" inputMode="numeric" value={kcalIn} placeholder={auto != null ? String(auto) : "e.g. 2,000"} onChange={(e) => setKcalIn(e.target.value)} /></label>
              <button className="link small" style={{ justifySelf: "start" }} onClick={() => setKcalIn(null)}>Work it out from my burn</button>
            </>
          ) : (
            <>
              {auto != null && <p className="mc-eq">{burnEst != null ? "Burn" : "Maintenance"} <b>{fmtKcal(burn!)}</b>{stepAdj ? <> {stepAdj > 0 ? "+" : "−"} <b>{fmtKcal(Math.abs(stepAdj))}</b> for steps</> : null}{kind !== "maintenance" ? <> {delta > 0 ? "+" : "−"} <b>{fmtKcal(Math.abs(delta))}</b> for the {kind}</> : null} = <b>{fmtKcal(auto)} kcal a day</b>, rounded to 10</p>}
              <button className="link small" style={{ justifySelf: "start" }} onClick={() => setKcalIn(auto != null ? String(auto) : "")}>Set calories yourself</button>
            </>
          )}
          {cur && (
            <div className="mc-ref">
              <div><span>Your current target</span><b>{fmtKcal(cur.kcal)}</b></div>
              {curRate != null && <div><span>At your burn, that's about</span><b>{pctTxt(Math.round(curRate * 10) / 10)} a week</b></div>}
            </div>
          )}
        </section>

        </div>
        <div className="mc-col">
        {kcal != null && <Macros kcal={kcal} kg={kg} pgk={pgk} setPgk={setPgk} fgk={fgk} setFgk={setFgk} cur={cur} lbm={bfOk ? { kg: kg * (1 - bfOk.body_fat_pct / 100), pct: bfOk.body_fat_pct, on: bfOk.measured_on } : null} high={high} setHigh={setHigh} highAdd={highAdd} setHighAdd={setHighAdd} cutting={kind === "deficit"} />}

        <p className="mc-src">Based on Helms, Aragon &amp; Fitschen 2014 (protein 2.3–3.1 g/kg of lean mass, fat 15–30% of calories and losing 0.5–1% a week when cutting) and Whittaker &amp; Wu 2021 (low-fat diets and testosterone). A guide for talking to your coach, not a prescription. Nothing here changes your targets.</p>
        </div>
      </div>
    </>
  );
}

function Head({ onClose }: { onClose: () => void }) {
  return (
    <div className="editor-bar">
      <div><h1>Macro calculator</h1><p className="muted small">For your own research. Nothing here changes your targets.</p></div>
      <button className="btn ghost" onClick={onClose}>Done</button>
    </div>
  );
}

function split(kcal: number, kg: number, pgk: number, fgk: number) {
  const P = r5(pgk * kg), F = r5(fgk * kg);
  const C = Math.round((kcal - P * 4 - F * 9) / 4);
  return { P, F, C };
}

function Macros({ kcal, kg, pgk, setPgk, fgk, setFgk, cur, lbm, high, setHigh, highAdd, setHighAdd, cutting }: {
  kcal: number; kg: number; pgk: number; setPgk: (v: number) => void; fgk: number; setFgk: (v: number) => void;
  cur: { kcal: number; protein: number | null; fat: number | null; carbs: number | null } | null;
  lbm: { kg: number; pct: number; on: string } | null;
  high: boolean; setHigh: (v: boolean) => void; highAdd: number; setHighAdd: (v: number) => void; cutting: boolean;
}) {
  const m = split(kcal, kg, pgk, fgk);
  const pp = Math.round(((m.P * 4) / kcal) * 100), fp = Math.round(((m.F * 9) / kcal) * 100), cp = Math.max(0, 100 - pp - fp);
  const cgk = m.C / kg;
  const fromLbm = lbm ? m.P / lbm.kg : null;
  const hk = kcal + highAdd;
  const hF = r5(((hk * fp) / 100) / 9), hC = Math.round((hk - m.P * 4 - hF * 9) / 4);
  const d = (a: number, b: number | null) => (b == null ? "–" : `${a - b > 0 ? "+" : a === b ? "±" : "−"}${Math.abs(Math.round(a - b))}`);
  const onDate = lbm ? new Date(lbm.on + "T12:00:00").toLocaleDateString("en-IE", { day: "numeric", month: "short" }) : "";
  return (
    <>
      <section className="panel">
        <div className="mc-k"><h2><i className="mk p" />Protein</h2><span className="small muted">per kg bodyweight</span></div>
        <div className="mc-row">
          <Stepper value={pgk} min={1.2} max={3.3} step={0.1} dp={1} onChange={setPgk} label="protein" />
          <span className="small muted">g/kg of {kg.toFixed(1)} kg trend weight</span>
          <div className="mc-out"><b className="num">{m.P} g</b><small>{fmtKcal(m.P * 4)} kcal · {pp}%</small></div>
        </div>
        <p className="mc-note">
          {fromLbm != null ? <>≈ <b className="mc-ink">{fromLbm.toFixed(1)} g/kg of lean mass</b> ({lbm!.kg.toFixed(1)} kg at {lbm!.pct}% body fat, {onDate}). </> : null}
          {cutting ? "Research range when cutting: 2.3–3.1 g/kg of lean mass." : "Around 1.6–2.2 g/kg of bodyweight covers most of the benefit outside a cut."}
        </p>
        {pgk < 1.6 && <p className="mc-warn amber">Under 1.6 g/kg is below what most research on lifters supports.</p>}
      </section>

      <section className="panel">
        <div className="mc-k"><h2><i className="mk f" />Fat</h2><span className="small muted">per kg bodyweight</span></div>
        <div className="mc-row">
          <Stepper value={fgk} min={0.3} max={2} step={0.05} dp={2} onChange={setFgk} label="fat" />
          <span className="small muted">g/kg</span>
          <div className="mc-out"><b className="num">{m.F} g</b><small>{fmtKcal(m.F * 9)} kcal · {fp}%</small></div>
        </div>
        <div className="mc-zone" aria-hidden="true"><i style={{ left: `${Math.min(100, (fp / 60) * 100)}%` }} /></div>
        <div className="mc-zl" aria-hidden="true"><span style={{ left: 0 }}>0%</span><span style={{ left: "33.3%" }}>20%</span><span style={{ left: "41.7%" }}>25%</span><span style={{ left: "58.3%" }}>35%</span><span style={{ left: "100%" }}>60%</span></div>
        {fp < 20 ? <p className="mc-warn red"><b>Under 20% of calories.</b> In studies, cutting fat from about 40% to 20% of calories lowered men's testosterone by 10–15% on average (still within the normal range). Worth keeping above 20–25%.</p>
          : fp < 25 ? <p className="mc-warn amber"><b>On the low side</b> at {fp}% of calories. Fine short term; most guidance keeps fat at 20–30% when cutting.</p>
            : fp > 35 ? <p className="mc-warn amber">Over 35% of calories, which leaves less room for carbs to fuel training.</p> : null}
      </section>

      <section className="panel">
        <div className="mc-k"><h2><i className="mk c" />Carbs</h2><span className="small muted">the rest</span></div>
        <div className="mc-row">
          <span />
          <span className="small muted">{cgk.toFixed(1)} g/kg</span>
          <div className="mc-out"><b className="num">{m.C} g</b><small>{fmtKcal(Math.max(0, m.C * 4))} kcal · {cp}%</small></div>
        </div>
        {m.C < 0 ? <p className="mc-warn red">Protein and fat alone are over your calories. Lower one of them.</p>
          : cgk < 1.5 ? <p className="mc-warn amber">Carbs are under 1.5 g/kg. Hard sessions may feel flatter.</p> : null}
      </section>

      {m.C >= 0 && (
        <section className="panel mc-sum">
          <div className="mc-k"><h2>Result</h2><span className="small muted">carbs make up the total</span></div>
          <div className="mc-bar" aria-hidden="true"><span className="p" style={{ width: `${pp}%` }} /><span className="f" style={{ width: `${fp}%` }} /><span className="c" style={{ width: `${cp}%` }} /></div>
          <div className="mc-tot">
            <div><small>Protein</small><b className="num">{m.P}</b></div>
            <div><small>Fat</small><b className="num">{m.F}</b></div>
            <div><small>Carbs</small><b className="num">{m.C}</b></div>
            <div><small>Calories</small><b className="num">{fmtKcal(kcal)}</b></div>
          </div>
          {cur && (
            <p className="mc-cmp">
              {cur.protein === m.P && cur.fat === m.F && cur.carbs === m.C && cur.kcal === kcal
                ? <>Same as your current targets.</>
                : <>vs your current targets ({cur.protein ?? "–"} / {cur.fat ?? "–"} / {cur.carbs ?? "–"}, {fmtKcal(cur.kcal)} kcal): protein <b>{d(m.P, cur.protein)}</b> · fat <b>{d(m.F, cur.fat)}</b> · carbs <b>{d(m.C, cur.carbs)}</b> g · <b>{d(kcal, cur.kcal)}</b> kcal</>}
            </p>
          )}
        </section>
      )}

      {m.C >= 0 && (
        <section className="panel">
          <div className="mc-toggle">
            <h2>High day</h2>
            <button type="button" role="switch" aria-checked={high} aria-label="Work out a high day" className={`mc-sw${high ? " on" : ""}`} onClick={() => setHigh(!high)} />
          </div>
          {!high ? <p className="mc-note">A higher-calorie day, like a refeed: same protein, more carbs.</p> : (
            <>
              <div className="mc-line"><span>Extra calories</span><Stepper value={highAdd} min={50} max={1500} step={10} dp={0} onChange={setHighAdd} label="extra calories" wide /></div>
              {hC >= 0 && (
                <div className="mc-tot">
                  <div><small>Protein</small><b className="num">{m.P}</b></div>
                  <div><small>Fat</small><b className="num">{hF}</b></div>
                  <div><small>Carbs</small><b className="num">{hC}</b></div>
                  <div><small>Calories</small><b className="num">{fmtKcal(hk)}</b></div>
                </div>
              )}
              <p className="mc-note">Same protein; fat stays at {fp}% of calories and the rest goes to carbs.</p>
            </>
          )}
        </section>
      )}
    </>
  );
}
