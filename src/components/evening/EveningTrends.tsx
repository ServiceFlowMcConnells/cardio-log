import { useState } from "react";
import type { AppData } from "../../App";
import { EVENING_LABEL, dietFatigue, hydrationLinks, nextMorningLinks, useEvenings, type EveningKey, type EveningScan } from "../../lib/evening";
import { addDays, fromYmd, todayYmd } from "../../lib/nutrition";
import { ymd } from "../../lib/schedule";
import { currentPhase, usePhases } from "../../lib/phases";
import { DayChartCard } from "../DayChart";
import { rangeBounds, useDeskRange } from "../../lib/deskRange";
import { dailyTotals, useWater } from "../../lib/hydration";

const KEYS: { key: EveningKey; color: string }[] = [
  { key: "energy", color: "var(--in)" },
  { key: "stress", color: "#e0a030" },
  { key: "day_rating", color: "var(--ink)" },
  { key: "hunger", color: "var(--bike)" },
];
const BAND: Record<EveningKey, [number, number]> = { energy: [3.5, 5], stress: [1, 2.5], day_rating: [3.5, 5], hunger: [1, 3] };
const word = (lo: string, mid: string, hi: string) => (v: number) => (v < 2.5 ? lo : v < 3.5 ? mid : hi);
const WORD: Record<EveningKey, (v: number) => string> = { energy: word("Low", "Moderate", "Good"), stress: word("Calm", "Moderate", "High"), day_rating: word("Rough", "OK", "Good"), hunger: word("Low", "Moderate", "High") };
const NOTE: Record<EveningKey, string> = {
  energy: "Dots are each evening; the smooth line is the trend, a weighted average over about two weeks. From your evening scans (1 drained, 5 full of it). The green band is a good day's energy; a run of low evenings is worth noticing alongside sleep and calories.",
  stress: "Dots are each evening; the smooth line is the trend, a weighted average over about two weeks. From your evening scans (1 calm, 5 very stressed). The green band is calm to manageable.",
  day_rating: "Dots are each evening; the smooth line is the trend, a weighted average over about two weeks. From your evening scans (1 rough, 5 great). The green band is a good day.",
  hunger: "Dots are each evening; the smooth line is the trend, a weighted average over about two weeks. From your evening scans (1 not hungry, 5 starving). Some hunger is normal in a deficit; a steady climb over weeks is an early sign of diet fatigue.",
};

/** Progress → Recovery: evening scan trends, a day-rating calendar, next-morning links and a diet-fatigue note. */
export default function EveningTrends({ data }: { data: AppData }) {
  usePhases();
  const list = useEvenings();
  const [metric, setMetric] = useState<EveningKey>("energy");
  const desk = useDeskRange();
  const water = useWater();
  if (!list) return null;
  const today = todayYmd();
  const db = desk ? rangeBounds(desk.range) : null;
  const end = db ? (ymd(db.to) > today ? today : ymd(db.to)) : today;

  if (!list.length) {
    return (
      <section className="section">
        <h2>Evening scans</h2>
        <div className="panel"><p className="muted" style={{ margin: 0 }}>From 9pm the dashboard offers a quick evening scan: energy, stress, how the day went and hunger. Your trends build up here, and after a couple of weeks they start showing how your evenings shape the next morning.</p></div>
      </section>
    );
  }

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
      <div className="evt-head"><h2>Evening trends</h2></div>
      <div className="seg evt-pick" role="radiogroup" aria-label="Rating">
        {KEYS.map(({ key }) => <button key={key} role="radio" aria-checked={metric === key} className={metric === key ? "on" : ""} onClick={() => setMetric(key)}>{key === "day_rating" ? "Day" : EVENING_LABEL[key]}</button>)}
      </div>
      <DayChartCard
        id="chart-evening"
        title={EVENING_LABEL[metric]} kind="line" color={KEYS.find((k) => k.key === metric)!.color}
        band={BAND[metric]} clamp={[1, 5]} floor={1} trend
        values={new Map(list.filter((e) => e[metric] != null).map((e) => [e.day, e[metric]!]))}
        sub={({ avg, label }) => (avg != null ? `${label} ${avg.toFixed(1)}` : undefined)}
        fmt={(v) => v.toFixed(1)} axis={(v) => String(Math.round(v))}
        extra={({ avg }) => WORD[metric](avg)}
        note={NOTE[metric]}
      />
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
