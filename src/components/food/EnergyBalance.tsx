import { useMemo, useState } from "react";
import type { DayTotal, NutritionData } from "../../lib/nutrition";
import { addDays, fromYmd, targetFor, todayYmd, ymd } from "../../lib/nutrition";
import { balanceDays, expenditureSeries, kgPerWeek, type BurnPoint } from "../../lib/expenditure";
import { currentPhase, usePhases } from "../../lib/phases";
import { startOfWeek } from "../../lib/dates";
import { fmtKcal } from "./bits";
import { useChartWidth } from "../../lib/chartWidth";
import { useDesktop } from "../../lib/desktop";
import { rangeBounds, useDeskRange } from "../../lib/deskRange";

type Range = 7 | 30 | 91 | 182 | 365 | 0;
type Agg = "D" | "W" | "M";
type Mode = "burn" | "target";
const RANGES: { r: Range; label: string }[] = [{ r: 7, label: "1W" }, { r: 30, label: "1M" }, { r: 91, label: "3M" }, { r: 182, label: "6M" }, { r: 365, label: "1Y" }, { r: 0, label: "All" }];
const fmtDay = (d: string, o: Intl.DateTimeFormatOptions) => fromYmd(d).toLocaleDateString("en-IE", o);
const signedKcal = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${fmtKcal(Math.abs(v))}`;
const signedKg = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(v).toFixed(2)} kg`;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

interface Bucket { start: string; end: string; kcal: number | null; burn: number | null; target: number | null; today: boolean; logged: number }

/** Estimated burn and balance, used by the Nutrition chart and the Weight page line. */
export function useEnergy(nutri: NutritionData, totals: Map<string, DayTotal>) {
  return useMemo(() => expenditureSeries(totals, nutri.weights), [totals, nutri.weights]);
}

/** Average intake, burn and balance over the last `days` days (before today). */
export function balanceOver(series: BurnPoint[], totals: Map<string, DayTotal>, days: number) {
  const today = todayYmd();
  const ds = balanceDays(series, totals, addDays(today, -days), addDays(today, -1), today);
  const withBurn = ds.filter((d) => d.burn != null);
  const eat = mean(ds.map((d) => d.kcal));
  const burnAvg = mean(withBurn.map((d) => d.burn!));
  const bal = withBurn.length ? mean(withBurn.map((d) => d.kcal - d.burn!)) : null;
  return { logged: ds.length, eat, burnAvg, bal };
}

export default function EnergyBalance({ nutri, totals, onOpenDay }: { nutri: NutritionData; totals: Map<string, DayTotal>; onOpenDay: (d: string) => void }) {
  const today = todayYmd();
  const [range, setRange] = useState<Range>(30);
  const [agg, setAgg] = useState<Agg>("D");
  const [mode, setMode] = useState<Mode>("burn");
  const [sel, setSel] = useState<number | null>(null);
  usePhases();
  const series = useEnergy(nutri, totals);
  const latest = series.length ? series[series.length - 1] : null;
  const fresh = latest != null && latest.day >= addDays(today, -3);

  const allDays = useMemo(() => [...totals.keys()].filter((d) => (totals.get(d)?.entries ?? 0) > 0).sort(), [totals]);
  const first = allDays[0] ?? today;
  // On a laptop the top bar's date range sets the window
  const desktop = useDesktop();
  const desk = useDeskRange();
  const db = desk ? rangeBounds(desk.range) : null;
  const deskStart = db ? (db.from ? ymd(db.from) : first) : null;
  const deskEnd = db ? (ymd(db.to) > today ? today : ymd(db.to)) : null;
  const start = deskStart ?? (range ? addDays(today, -(range - 1)) : first);
  const end = deskEnd ?? today;
  const burnMap = useMemo(() => new Map(series.map((p) => [p.day, p.burn])), [series]);

  const buckets = useMemo(() => {
    const keyOf = (d: string) => (agg === "D" ? d : agg === "W" ? ymd(startOfWeek(fromYmd(d))) : d.slice(0, 7));
    const out: Bucket[] = [];
    let cur: { key: string; days: string[] } | null = null;
    const flush = () => {
      if (!cur) return;
      const past = cur.days.filter((d) => d < today);
      const eaten = past.map((d) => totals.get(d)).filter((t): t is DayTotal => !!t && t.entries > 0 && t.kcal > 0).map((t) => t.kcal);
      const isToday = cur.days.includes(today);
      const todayKcal = totals.get(today);
      const kcal = agg === "D" && isToday ? (todayKcal && todayKcal.entries > 0 ? todayKcal.kcal : null) : mean(eaten);
      const burns = cur.days.map((d) => burnMap.get(d)).filter((x): x is number => x != null);
      const tg = cur.days.map((d) => targetFor(nutri.targets, d)?.kcal).filter((x): x is number => x != null);
      out.push({ start: cur.days[0], end: cur.days[cur.days.length - 1], kcal, burn: mean(burns), target: mean(tg), today: agg === "D" && isToday, logged: eaten.length });
    };
    for (let d = start; d <= end; d = addDays(d, 1)) {
      const k = keyOf(d);
      if (!cur || cur.key !== k) { flush(); cur = { key: k, days: [] }; }
      cur.days.push(d);
    }
    flush();
    return out;
  }, [agg, start, end, today, totals, burnMap, nutri.targets]);

  // Range figures: days you logged before today
  const ds = balanceDays(series, totals, start, end, today);
  const eat = mean(ds.map((d) => d.kcal));
  const withBurn = ds.filter((d) => d.burn != null);
  const burnAvg = mean(withBurn.map((d) => d.burn!));
  const bal = withBurn.length ? mean(withBurn.map((d) => d.kcal - d.burn!)) : null;
  const target = targetFor(nutri.targets, today)?.kcal ?? null;
  const spanDays = Math.round((fromYmd(end < today ? end : addDays(today, -1)).getTime() - fromYmd(start).getTime()) / 86400000) + 1;

  // Calibrating: not enough logged days and weigh-ins in the last four weeks for an estimate
  const recentLogged = balanceDays([], totals, addDays(today, -28), addDays(today, -1), today).length;
  if (!fresh) {
    return (
      <section id="energy" className="panel grid eb" style={{ marginTop: 14 }}>
        <div className="eb-title"><h2>Energy balance</h2></div>
        <p className="muted small" style={{ margin: 0 }}>
          Still working out your burn. It needs about four weeks with most days logged (17 of 28) and a few weigh-ins. You've logged {recentLogged} of the last 28 days.
          Days you don't log are left out, not counted as zero. It never changes your targets.
        </p>
      </section>
    );
  }

  const shown = sel != null ? buckets[sel] : null;
  return (
    <>
      <section id="energy" className="panel grid eb" style={{ marginTop: 14 }}>
        <div className="eb-title"><h2>Energy balance</h2><span className="small muted">{deskStart ? `${fmtDay(start, { day: "numeric", month: "short" })} – ${fmtDay(end, { day: "numeric", month: "short" })}` : range ? `last ${range} days` : "all time"}</span></div>
        <div className="eb-head">
          <div><span className="k">Est. burn</span><b className="eb-burn num">{fmtKcal(burnAvg ?? latest!.burn)}</b><small>avg kcal a day</small></div>
          <div><span className="k">Eating</span><b className="num">{eat != null ? fmtKcal(eat) : "–"}</b><small>avg of {ds.length} logged day{ds.length === 1 ? "" : "s"}{ds.length < spanDays ? ` (of ${spanDays})` : ""}</small></div>
          <div><span className="k">{bal != null && bal > 0 ? "Surplus" : "Deficit"}</span><b className={`num ${bal != null && bal > 0 ? "eb-sur" : "eb-def"}`}>{bal != null ? signedKcal(bal) : "–"}</b><small>kcal a day{bal != null ? ` · ${signedKg(kgPerWeek(bal))}/wk` : ""}</small></div>
          {desktop && target != null && <div><span className="k">Target vs burn now</span><b className="num">{signedKcal(target - latest!.burn)}</b><small>{fmtKcal(target)} target · {signedKg(kgPerWeek(target - latest!.burn))}/wk</small></div>}
        </div>
        {target != null && !desktop && (
          <p className="eb-note">
            Your burn is about <b>{fmtKcal(latest!.burn)}</b> a day now. Your target of <b>{fmtKcal(target)}</b> is {Math.abs(target - latest!.burn) < 50 ? <>right at it, so hitting it should hold you steady</> : <>about <b>{fmtKcal(Math.abs(target - latest!.burn))} {target < latest!.burn ? "below" : "above"}</b> it, about <b>{signedKg(kgPerWeek(target - latest!.burn))} a week</b> if you hit it</>}.
          </p>
        )}
        <div className="eb-seg seg" role="group" aria-label="Compare with">
          <button className={mode === "burn" ? "on" : ""} aria-pressed={mode === "burn"} onClick={() => setMode("burn")}>Vs estimated burn</button>
          <button className={mode === "target" ? "on" : ""} aria-pressed={mode === "target"} onClick={() => setMode("target")}>Vs target</button>
        </div>
        <BalanceChart buckets={buckets} mode={mode} agg={agg} active={sel} onTap={(i) => setSel((c) => (c === i ? null : i))} />
        <div className="eb-leg">
          <span><i className="bar" />Eaten</span>
          {mode === "burn" ? <span><i className="line" />Estimated burn</span> : <span><i className="dash" />Target</span>}
          <span><i className="bar over" />{mode === "burn" ? "Over burn" : "Over target"}</span>
          {agg === "D" && <span><i className="gap" />Not logged</span>}
        </div>
        <div className={`ntr-controls${deskStart ? " agg-only" : ""}`}>
          {!deskStart && <div className="seg ntr-ranges" role="group" aria-label="Range">
            {RANGES.map(({ r, label }) => <button key={label} className={range === r ? "on" : ""} aria-pressed={range === r} onClick={() => { setRange(r); setSel(null); }}>{label}</button>)}
          </div>}
          <select className="input ntr-agg" value={agg} onChange={(e) => { setAgg(e.target.value as Agg); setSel(null); }} aria-label="Group by">
            <option value="D">Days</option>
            <option value="W">Weeks</option>
            <option value="M">Months</option>
          </select>
        </div>
        {shown ? (
          <div className="ntr-sel">
            <strong>{agg === "D" ? fmtDay(shown.start, { weekday: "short", day: "numeric", month: "short" }) : agg === "W" ? `Week of ${fmtDay(shown.start, { day: "numeric", month: "short" })}` : fmtDay(shown.start, { month: "long", year: "numeric" })}</strong>
            <span className="small">
              {shown.kcal != null ? `${agg !== "D" ? "Daily average: " : ""}ate ${fmtKcal(shown.kcal)}` : "Nothing logged"}
              {shown.burn != null ? ` · est. burn ${fmtKcal(shown.burn)}` : ""}
              {shown.kcal != null && shown.burn != null && !shown.today ? ` · ${signedKcal(shown.kcal - shown.burn)}` : ""}
              {shown.target != null ? ` · target ${fmtKcal(shown.target)}` : ""}
              {shown.today ? " · today, not counted yet" : ""}
            </span>
            {agg === "D" && <button className="link small" onClick={() => onOpenDay(shown.start)}>Open day ›</button>}
          </div>
        ) : desktop ? <p className="small muted" style={{ margin: 0 }}>Hover a bar to read it · click for the day</p> : (
          <p className="small muted" style={{ margin: 0 }}>
            Burn is worked out from what you log and how your trend weight moves over the past four weeks, so it's only as good as your logging. Days you don't log are left out, not counted as zero; today counts once it's over. It never changes your targets.
          </p>
        )}
      </section>
      {desktop ? (
        <div className="eb-row">
          <BurnTrend series={series} />
          <section className="panel grid eb" style={{ marginTop: 14 }}>
            <div className="eb-title"><h2>How it's worked out</h2></div>
            <p className="small muted" style={{ margin: 0 }}>Burn = average intake on the days you logged − the change in trend weight × 7,700 kcal per kg, over the past four weeks, then smoothed. Days you don't log are left out, not counted as zero; today counts once it's over. It needs 17 of 28 days logged and a few weigh-ins, and it's only as good as your logging. It never changes your targets.</p>
          </section>
        </div>
      ) : <BurnTrend series={series} />}
    </>
  );
}

function BalanceChart({ buckets, mode, agg, active, onTap }: { buckets: Bucket[]; mode: Mode; agg: Agg; active: number | null; onTap: (i: number) => void }) {
  const { ref, W, desktop } = useChartWidth(340);
  const [hover, setHover] = useState<number | null>(null);
  const H = desktop ? 260 : 220, padL = 4, padR = desktop ? 44 : 32, padT = 10, padB = 22;
  const vals = buckets.flatMap((b) => [b.kcal ?? 0, b.burn ?? 0, mode === "target" ? b.target ?? 0 : 0]);
  const top = Math.max(1000, Math.ceil((Math.max(...vals) * 1.08) / 500) * 500);
  const step = top > 3000 ? 1000 : 500;
  const bw = (W - padL - padR) / Math.max(1, buckets.length);
  const y = (v: number) => padT + (1 - v / top) * (H - padT - padB);
  const cx = (i: number) => padL + i * bw + bw / 2;
  const grid: number[] = [];
  for (let v = step; v <= top; v += step) grid.push(v);
  const burnPath = buckets.map((b, i) => (b.burn != null ? { x: cx(i), y: y(b.burn) } : null));
  let d = "", pen = false;
  for (const p of burnPath) { if (!p) { pen = false; continue; } d += `${pen ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)} `; pen = true; }
  let tPath = "";
  buckets.forEach((b, i) => { if (b.target == null) return; const x0 = padL + i * bw, x1 = x0 + bw; tPath += `${tPath && buckets[i - 1]?.target != null ? "L" : "M"}${x0.toFixed(1)} ${y(b.target).toFixed(1)} L${x1.toFixed(1)} ${y(b.target).toFixed(1)} `; });
  const lastBurn = [...burnPath].reverse().find((p) => p);
  const nLab = Math.min(buckets.length, desktop ? Math.max(4, Math.floor(W / 130)) : 4);
  const labelIdx = buckets.length <= 1 ? [0] : [...new Set(Array.from({ length: nLab }, (_, k) => Math.round((k * (buckets.length - 1)) / (nLab - 1))))];
  const lbl = (b: Bucket) => (b.today ? "Today" : fmtDay(b.start, agg === "M" ? { month: "short", year: "2-digit" } : { day: "numeric", month: "short" }));
  const hb = hover != null ? buckets[hover] : null;
  const tipDay = (b: Bucket) => (agg === "D" ? fmtDay(b.start, { weekday: "short", day: "numeric", month: "short" }) : agg === "W" ? `Week of ${fmtDay(b.start, { day: "numeric", month: "short" })}` : fmtDay(b.start, { month: "long", year: "numeric" }));
  return (
    <div className="eb-chartwrap" onMouseLeave={() => setHover(null)}>
    <svg ref={ref} className="eb-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Calories eaten against estimated burn">
      {grid.map((v) => <g key={v}><line x1={padL} x2={W - padR} y1={y(v)} y2={y(v)} className="eb-grid" /><text x={W - padR + 5} y={y(v) + 4}>{desktop ? fmtKcal(v) : v >= 1000 ? `${v / 1000}k` : v}</text></g>)}
      <line x1={padL} x2={W - padR} y1={y(0)} y2={y(0)} className="eb-axis" />
      {buckets.map((b, i) => {
        const x = padL + i * bw + bw * 0.18, w = Math.max(1, bw * 0.64);
        if (b.kcal == null) {
          if (agg !== "D" || b.today) return <rect key={i} x={padL + i * bw} y={padT} width={bw} height={H - padT - padB} fill="transparent" onClick={() => onTap(i)} />;
          const h = (b.burn ?? b.target ?? 1800);
          return <g key={i} onClick={() => onTap(i)}><rect x={padL + i * bw} y={padT} width={bw} height={H - padT - padB} fill="transparent" /><rect x={x} y={y(h)} width={w} height={y(0) - y(h)} rx={2} className="eb-gapbar" /></g>;
        }
        const ref = mode === "burn" ? b.burn : b.target != null ? b.target + 50 : null;
        const over = !b.today && ref != null && b.kcal > ref;
        const cls = `eb-bar${b.today ? " today" : over ? " over" : ""}${active === i ? " on" : ""}`;
        return <g key={i} onClick={() => onTap(i)}><rect x={padL + i * bw} y={padT} width={bw} height={H - padT - padB} fill="transparent" /><rect x={x} y={y(b.kcal)} width={w} height={y(0) - y(b.kcal)} rx={2} className={cls} /></g>;
      })}
      {mode === "burn" && d && <path d={d} className="eb-line" />}
      {mode === "burn" && lastBurn && <circle cx={lastBurn.x} cy={lastBurn.y} r={4} className="eb-dot" />}
      {mode === "target" && tPath && <path d={tPath} className="eb-target" />}
      {labelIdx.map((i, k) => <text key={k} x={cx(i)} y={H - 5} textAnchor={k === 0 && labelIdx.length > 1 ? "start" : k === labelIdx.length - 1 && labelIdx.length > 1 ? "end" : "middle"}>{lbl(buckets[i])}</text>)}
      {desktop && hover != null && <line x1={cx(hover)} x2={cx(hover)} y1={padT} y2={y(0)} className="eb-cursor" />}
      {desktop && buckets.map((_, i) => <rect key={`h${i}`} x={padL + i * bw} y={padT} width={bw} height={H - padT - padB} fill="transparent" style={{ cursor: "pointer" }} onMouseEnter={() => setHover(i)} onClick={() => onTap(i)} />)}
    </svg>
    {desktop && hb && hover != null && (
      <div className="eb-tip" style={{ left: Math.min(W - 110, Math.max(110, cx(hover))) }}>
        <b>{tipDay(hb)}</b>
        <span>{hb.kcal != null ? `${agg !== "D" ? "Avg " : ""}ate ${fmtKcal(hb.kcal)}` : "Nothing logged"}{hb.burn != null ? ` · burn ${fmtKcal(hb.burn)}` : ""}</span>
        {hb.kcal != null && hb.burn != null && !hb.today && <span className={hb.kcal > hb.burn ? "eb-sur" : "eb-def"}>{signedKcal(hb.kcal - hb.burn)} kcal</span>}
        {hb.target != null && <span className="muted">Target {fmtKcal(hb.target)}{hb.today ? " · today, not counted yet" : ""}</span>}
      </div>
    )}
    </div>
  );
}

function BurnTrend({ series }: { series: BurnPoint[] }) {
  const { ref, W, desktop } = useChartWidth(340);
  const today = todayYmd();
  const phase = currentPhase();
  const from = phase && phase.started_on > addDays(today, -730) ? phase.started_on : addDays(today, -90);
  const pts = series.filter((p) => p.day >= from);
  if (pts.length < 7) return null;
  const H = desktop ? 190 : 130, padL = 4, padR = 46, padT = 10, padB = 22;
  const lo0 = Math.min(...pts.map((p) => p.burn)), hi0 = Math.max(...pts.map((p) => p.burn));
  const pad = Math.max(40, (hi0 - lo0) * 0.15);
  const lo = Math.floor((lo0 - pad) / 50) * 50, hi = Math.ceil((hi0 + pad) / 50) * 50;
  const x = (i: number) => padL + (i / (pts.length - 1)) * (W - padL - padR);
  const y = (v: number) => padT + ((hi - v) / (hi - lo)) * (H - padT - padB);
  const step = hi - lo > 600 ? 200 : hi - lo > 250 ? 100 : 50;
  const ticks: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(v);
  const change = pts[pts.length - 1].burn - pts[0].burn;
  const what = phase?.started_on === from ? (phase.kind === "deficit" ? "the cut" : phase.kind === "surplus" ? "the surplus" : "maintenance") : null;
  const since = fmtDay(pts[0].day, { day: "numeric", month: "short" });
  const mid = Math.round((pts.length - 1) / 2);
  return (
    <section className="panel grid eb" style={{ marginTop: 14 }}>
      <div className="eb-title"><h2>Estimated burn over time</h2><span className="small muted">{what ? "this phase" : "last 3 months"}</span></div>
      <svg ref={ref} className="eb-trend" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Estimated burn over time">
        {ticks.map((v) => <g key={v}><line x1={padL} x2={W - padR} y1={y(v)} y2={y(v)} className="eb-grid" /><text x={W - padR + 5} y={y(v) + 4}>{fmtKcal(v)}</text></g>)}
        <path d={pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.burn).toFixed(1)}`).join(" ")} className="eb-line thin" />
        <circle cx={x(pts.length - 1)} cy={y(pts[pts.length - 1].burn)} r={4} className="eb-dot" />
        <text x={x(0)} y={H - 5} textAnchor="start">{since}</text>
        <text x={x(mid)} y={H - 5} textAnchor="middle">{fmtDay(pts[mid].day, { day: "numeric", month: "short" })}</text>
        <text x={x(pts.length - 1)} y={H - 5} textAnchor="end">{fmtDay(pts[pts.length - 1].day, { day: "numeric", month: "short" })}</text>
      </svg>
      <p className="small muted" style={{ margin: 0 }}>
        {Math.abs(change) < 40
          ? <>Steady at about <b className="eb-ink">{fmtKcal(pts[pts.length - 1].burn)} kcal a day</b> since {what ? `${what} started on ${since}` : since}.</>
          : <>{change < 0 ? "Down" : "Up"} about <b className="eb-ink">{fmtKcal(Math.abs(change))} kcal a day</b> since {what ? `${what} started on ${since}` : since}.{change < 0 ? " Normal as you get lighter; worth knowing when you plan maintenance." : ""}</>}
      </p>
    </section>
  );
}

/** One line for the Weight page: burn, eating and balance over the last four weeks. */
export function BurnLine({ nutri, totals, onOpen }: { nutri: NutritionData; totals: Map<string, DayTotal>; onOpen?: () => void }) {
  const series = useEnergy(nutri, totals);
  const latest = series[series.length - 1];
  if (!latest || latest.day < addDays(todayYmd(), -3)) return null;
  const b = balanceOver(series, totals, 28);
  if (b.eat == null || b.bal == null) return null;
  const body = (
    <>
      <span>
        Est. burn <b className="num">{fmtKcal(b.burnAvg ?? latest.burn)}</b> · eating <b className="num">{fmtKcal(b.eat)}</b> · {b.bal > 0 ? "surplus" : "deficit"} <b className={`num ${b.bal > 0 ? "eb-sur" : "eb-def"}`}>{signedKcal(b.bal)}</b> a day
        <br /><span className="small muted">Last 4 weeks · about {signedKg(kgPerWeek(b.bal))} a week</span>
      </span>
      {onOpen && <span className="go" aria-hidden>›</span>}
    </>
  );
  return onOpen
    ? <button className="eb-wline section" onClick={onOpen}>{body}</button>
    : <div className="eb-wline section">{body}</div>;
}
