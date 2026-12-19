import { useState } from "react";
import type { AppData } from "../../App";
import { EVENING_LABEL, dietFatigue, hydrationLinks, nextMorningLinks, rolling, useEvenings, type EveningKey, type EveningScan } from "../../lib/evening";
import { addDays, fromYmd, todayYmd } from "../../lib/nutrition";
import { ymd } from "../../lib/schedule";
import { currentPhase, phaseOn, usePhases } from "../../lib/phases";
import { useChartWidth } from "../../lib/chartWidth";
import { rangeBounds, useDeskRange } from "../../lib/deskRange";
import { dailyTotals, useWater } from "../../lib/hydration";

type Range = 30 | 91 | 0;
const KEYS: { key: EveningKey; color: string; good: "high" | "low" | null }[] = [
  { key: "energy", color: "var(--in)", good: "high" },
  { key: "stress", color: "#e0a030", good: "low" },
  { key: "day_rating", color: "var(--ink)", good: "high" },
  { key: "hunger", color: "var(--bike)", good: null },
];
const fmt1 = (x: number | null) => (x == null ? "–" : x.toFixed(1));

/** Progress → Recovery: evening scan trends, a day-rating calendar, next-morning links and a diet-fatigue note. */
export default function EveningTrends({ data }: { data: AppData }) {
  usePhases();
  const list = useEvenings();
  const [range, setRange] = useState<Range>(30);
  const desk = useDeskRange();
  const water = useWater();
  if (!list) return null;
  const today = todayYmd();
  const db = desk ? rangeBounds(desk.range) : null;
  const first = list[0]?.day ?? today;
  const start = db ? (db.from ? ymd(db.from) : first) : range ? addDays(today, -(range - 1)) : first;
  const end = db ? (ymd(db.to) > today ? today : ymd(db.to)) : today;

  if (!list.length) {
    return (
      <section className="section">
        <h2>Evening scans</h2>
        <div className="panel"><p className="muted" style={{ margin: 0 }}>From 9pm the dashboard offers a quick evening scan: energy, stress, how the day went and hunger. Your trends build up here, and after a couple of weeks they start showing how your evenings shape the next morning.</p></div>
      </section>
    );
  }

  const inRange = list.filter((e) => e.day >= start && e.day <= end);
  const links = [
    ...nextMorningLinks(list, data.checkins, data.activity, (iso) => ymd(new Date(iso))),
    ...hydrationLinks(dailyTotals(water ?? []), list, data.checkins, data.activity, (iso) => ymd(new Date(iso)), today),
  ];
  const deficit = currentPhase()?.kind === "deficit";
  const fatigue = deficit ? dietFatigue(list, today) : null;
  const phaseStart = currentPhase()?.started_on;
  const weeksIn = phaseStart ? Math.max(1, Math.round((fromYmd(today).getTime() - fromYmd(phaseStart).getTime()) / (7 * 86400000))) : null;

  return (
    <section className="section evt-sec">
      <div className="evt-head">
        <h2>Evening trends</h2>
        {!desk && (
          <div className="seg evt-range" role="group" aria-label="Range">
            {([[30, "1M"], [91, "3M"], [0, "All"]] as [Range, string][]).map(([r, l]) => <button key={l} className={range === r ? "on" : ""} aria-pressed={range === r} onClick={() => setRange(r)}>{l}</button>)}
          </div>
        )}
      </div>
      <div className="evt">
        {KEYS.map(({ key, color }) => (
          <div key={key} className="panel evt-card">
            <small>{EVENING_LABEL[key]}</small>
            <b className="num">{fmt1(rolling(list, key, end))}</b>
            <Spark list={inRange} k={key} color={color} start={start} end={end} />
          </div>
        ))}
      </div>
      <p className="small muted" style={{ margin: "6px 0 0" }}>Dots are each evening (1–5); the line is the 7-day average. Shading shows your phase: purple a deficit, green a surplus.</p>

      <div className="panel evt-cal" style={{ marginTop: 12 }}>
        <h3>Day rating calendar</h3>
        <Calendar list={list} end={end} />
      </div>

      {links.length > 0 && (
        <div className="panel evt-links" style={{ marginTop: 12 }}>
          <h3>What it means for the next morning</h3>
          {[...new Set(links.map((l) => l.title))].map((title) => (
            <div key={title} className="lk-row">
              <b>{title}</b>
              {links.filter((l) => l.title === title).map((l, i) => {
                const max = Math.max(l.a.value, l.b.value) * 1.05;
                const worse = l.a.value < l.b.value; // less readiness or sleep after these evenings
                return (
                  <div key={i} className="lk-pair">
                    <div className="lk-bars"><span>{l.metric}</span><i style={{ width: `${(l.a.value / max) * 100}%`, background: worse ? "#e0a030" : "var(--in)" }} /><span className="num">{l.fmt(l.a.value)}</span></div>
                    <div className="lk-bars"><span>{l.b.label}</span><i style={{ width: `${(l.b.value / max) * 100}%`, background: "var(--in)" }} /><span className="num">{l.fmt(l.b.value)}</span></div>
                    <span className="small muted">From {l.a.n} vs {l.b.n} {l.title.startsWith("Days") ? "days" : "evenings"}.</span>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}
      {links.length === 0 && list.length >= 3 && (
        <p className="small muted" style={{ marginTop: 10 }}>Next-morning links appear once there are at least 5 evenings (or days, for fluid) on each side of a comparison, with a readiness scan or sleep data the morning after. Keep going, it's building up.</p>
      )}

      {fatigue && (
        <div className="panel" style={{ marginTop: 12 }}>
          <h3>Diet fatigue</h3>
          <p className="dfn">
            <b>Hunger has crept up from about {fatigue.from.toFixed(1)} to {fatigue.to.toFixed(1)} over the last three weeks</b>
            {fatigue.energyFrom != null && fatigue.energyTo != null ? (fatigue.energyTo < fatigue.energyFrom - 0.3 ? " while energy eased" : " while energy held steady") : ""}.
            {" "}That's a normal sign {weeksIn ? `${weeksIn} weeks into a cut` : "in a cut"}, and you're handling it. If it keeps rising, a maintenance block on your roadmap is a good tool to talk through with your coach.
          </p>
        </div>
      )}
    </section>
  );
}

function Spark({ list, k, color, start, end }: { list: EveningScan[]; k: EveningKey; color: string; start: string; end: string }) {
  const { ref, W } = useChartWidth(160, 120);
  const H = 64, padT = 6, padB = 6;
  const total = Math.max(1, Math.round((fromYmd(end).getTime() - fromYmd(start).getTime()) / 86400000));
  const x = (d: string) => ((fromYmd(d).getTime() - fromYmd(start).getTime()) / 86400000 / total) * (W - 4) + 2;
  const y = (v: number) => padT + ((5 - v) / 4) * (H - padT - padB);
  const pts = list.filter((e) => e[k] != null);
  // Phase shading
  const bands: { from: string; to: string; kind: string }[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const kind = phaseOn(d)?.kind ?? "";
    const last = bands[bands.length - 1];
    if (last && last.kind === kind) last.to = d; else bands.push({ from: d, to: d, kind });
  }
  // 7-day average line through days that have a value
  const avg = pts.map((e) => ({ d: e.day, v: rolling(list, k, e.day) })).filter((p): p is { d: string; v: number } => p.v != null);
  return (
    <svg ref={ref} className="evt-spark" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${EVENING_LABEL[k]} over time`}>
      {bands.filter((b) => b.kind === "deficit" || b.kind === "surplus").map((b, i) => <rect key={i} x={x(b.from)} y={0} width={Math.max(1, x(b.to) - x(b.from))} height={H} className={`evt-band ${b.kind}`} />)}
      {[1, 3, 5].map((v) => <line key={v} x1={0} x2={W} y1={y(v)} y2={y(v)} className="evt-grid" />)}
      {pts.map((e) => <circle key={e.day} cx={x(e.day)} cy={y(e[k]!)} r={2} fill={color} opacity={0.45} />)}
      {avg.length > 1 && <path d={avg.map((p, i) => `${i ? "L" : "M"}${x(p.d).toFixed(1)} ${y(p.v).toFixed(1)}`).join(" ")} fill="none" stroke={color} strokeWidth={2.4} strokeLinejoin="round" strokeLinecap="round" />}
    </svg>
  );
}

function Calendar({ list, end }: { list: EveningScan[]; end: string }) {
  const by = new Map(list.map((e) => [e.day, e.day_rating]));
  // Five weeks ending this week, Monday first
  const endD = fromYmd(end);
  const monday = new Date(endD); monday.setDate(endD.getDate() - ((endD.getDay() + 6) % 7));
  const first = ymd(new Date(monday.getTime() - 28 * 86400000));
  const days = Array.from({ length: 35 }, (_, i) => addDays(first, i));
  const col = (v: number | null | undefined) => (v == null ? undefined : `color-mix(in srgb, var(--in) ${[0, 18, 38, 58, 78, 96][v]}%, var(--ground))`);
  return (
    <>
      <div className="hm-l" aria-hidden="true">{["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i}>{d}</span>)}</div>
      <div className="hm">
        {days.map((d) => {
          const v = by.get(d);
          const label = fromYmd(d).toLocaleDateString("en-IE", { weekday: "short", day: "numeric", month: "short" });
          return <span key={d} style={{ background: col(v) }} className={d > end ? "future" : ""} title={v != null ? `${label}: day rating ${v}` : label} aria-label={v != null ? `${label}: day rating ${v}` : `${label}: no scan`} />;
        })}
      </div>
      <div className="hm-key small muted"><span>Rough</span>{[1, 2, 3, 4, 5].map((v) => <i key={v} style={{ background: col(v) }} />)}<span>Great</span></div>
    </>
  );
}
