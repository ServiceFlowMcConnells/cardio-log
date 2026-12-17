import { useChartWidth } from "../../lib/chartWidth";
import { useEffect, useRef, useState } from "react";
import type { TrendPoint } from "../../lib/nutrition";
import { addDays, fromYmd, todayYmd } from "../../lib/nutrition";
import { PHASE_LABEL, PHASE_RATE, type Phase } from "../../lib/readiness";
import { bandShort, bandText, updatePhase, type NutritionPhase } from "../../lib/phases";
import { buildRoadmap, daysBetweenIncl, deleteDraft, draftBand, draftDates, loadDrafts, moveDraft, planStart, saveDraft, setDraftDays, useDrafts, type PhaseDraft, type Roadmap, type RoadSegment } from "../../lib/roadmap";
import { DateField } from "./Pickers";
import { num } from "./bits";

const KINDS: Phase[] = ["deficit", "maintenance", "surplus"];
const dShort = (d: string) => fromYmd(d).toLocaleDateString("en-IE", { day: "numeric", month: "short" });
const dLong = (d: string) => fromYmd(d).toLocaleDateString("en-IE", { day: "numeric", month: "short", year: "numeric" });
const kg = (x: number) => x.toFixed(1);
export const lenText = (d: number) => (d % 7 === 0 ? `${d / 7} week${d === 7 ? "" : "s"}` : d < 14 ? `${d} days` : `${Math.floor(d / 7)} wk ${d % 7} d`);
const range = (s: RoadSegment) => (s.at.hi - s.at.lo < 0.15 ? `${kg(s.at.mid)} kg` : `${kg(s.at.mid)} kg (${kg(s.at.lo)}–${kg(s.at.hi)})`);

export interface StartFrom { draft: PhaseDraft; start: string; end: string }

/** The roadmap section on the Phase page: chart, the planned phases in order, and add/start. */
export function RoadmapSection({ cur, trend, onEditCurrent, onStart }: { cur: NutritionPhase | null; trend: TrendPoint[]; onEditCurrent: () => void; onStart: (f: StartFrom) => void }) {
  const drafts = useDrafts();
  const [edit, setEdit] = useState<{ draft: PhaseDraft | null } | null>(null);
  const today = todayYmd();
  const road = buildRoadmap(cur, drafts, trend, today);
  if (edit) return <DraftForm draft={edit.draft} drafts={drafts} cur={cur} onDone={() => setEdit(null)} />;
  if (!road) return null;
  const last = road.segments[road.segments.length - 1];
  const firstDraft = road.segments.find((s) => s.draft);

  return (
    <section className="section rm">
      <div className="rm-title"><h2>Roadmap</h2><span className="small muted">what-if</span></div>
      <div className="panel grid">
        {road.segments.length ? <RoadChart road={road} trend={trend} goal={cur?.goal_weight_kg ?? null} /> : null}
        {last && (
          <p className="rm-sum">
            By <b>{dLong(last.end)}</b>: about <b>{kg(last.at.mid)} kg</b>{last.at.hi - last.at.lo >= 0.15 ? <span className="muted"> ({kg(last.at.lo)}–{kg(last.at.hi)})</span> : null}
            <span className="small muted" style={{ display: "block" }}>
              From {kg(road.from.kg)} kg today (trend){road.goalDay && cur?.goal_weight_kg != null ? ` · your ${kg(cur.goal_weight_kg)} kg goal around ${dShort(road.goalDay)} on the middle line` : ""}
            </span>
          </p>
        )}
        <div className="rm-list">
          {road.segments.map((s) => (
            <button key={s.draft?.id ?? "cur"} className="rm-row" onClick={() => (s.draft ? setEdit({ draft: s.draft }) : onEditCurrent())}>
              <i className={`ph-dot ${s.kind}`} />
              <span className="rm-main">
                <strong>{PHASE_LABEL[s.kind]}{s.draft ? ` · ${lenText(s.draft.days)}` : " · current (to planned end)"}</strong>
                <span className="small muted">{dShort(s.start)} – {dShort(s.end)} · {bandShort(s.band)}{s.draft?.note ? ` · ${s.draft.note}` : ""}</span>
              </span>
              <span className="rm-end"><span className="small muted">at end</span><b className="num">{kg(s.at.mid)}</b></span>
            </button>
          ))}
          {!road.segments.length && <p className="small muted" style={{ margin: 0 }}>Plan the phases after this one, like a maintenance break and then the next cut, to see where they'd take your weight and when.</p>}
        </div>
        {road.openEnded && <p className="small muted rm-warn">Your current {PHASE_LABEL[cur!.kind].toLowerCase()} has no planned end yet, so the plan starts tomorrow. Set the first planned phase's start date and the current one will end the day before.</p>}
        <div className="ph-btns">
          <button className="btn ghost" onClick={() => setEdit({ draft: null })}>+ Add a phase</button>
          {firstDraft && <button className="btn ghost" onClick={() => onStart({ draft: firstDraft.draft!, start: firstDraft.start < today ? today : firstDraft.start, end: firstDraft.end })}>Start next…</button>}
        </div>
        <p className="small muted" style={{ margin: 0 }}>
          A what-if plan: nothing changes until you start a phase, with your coach's macros. Lines use each phase's target rate; the shaded range runs from the low to the high end of it. Real weight wanders more than this.
        </p>
      </div>
    </section>
  );
}

function RoadChart({ road, trend, goal }: { road: Roadmap; trend: TrendPoint[]; goal: number | null }) {
  const { ref, W, desktop } = useChartWidth(340);
  const H = desktop ? 240 : 200, padL = 4, padR = 38, padT = 18, padB = 22;
  const end = road.points[road.points.length - 1].day;
  const span = Math.round((fromYmd(end).getTime() - fromYmd(road.from.day).getTime()) / 86400000);
  const back = Math.max(28, Math.min(91, Math.round(span * 0.35)));
  const start = addDays(road.from.day, -back);
  const hist = trend.filter((p) => p.day >= start);
  const total = Math.max(1, Math.round((fromYmd(end).getTime() - fromYmd(start).getTime()) / 86400000));
  const x = (d: string) => padL + ((fromYmd(d).getTime() - fromYmd(start).getTime()) / 86400000 / total) * (W - padL - padR);
  const vals = [...hist.map((p) => p.trend), ...road.points.flatMap((p) => [p.lo, p.hi]), ...(goal != null ? [goal] : [])];
  const lo0 = Math.min(...vals), hi0 = Math.max(...vals);
  const pad = Math.max(0.5, (hi0 - lo0) * 0.1);
  const lo = Math.floor(lo0 - pad), hi = Math.ceil(hi0 + pad);
  const y = (v: number) => padT + ((hi - v) / (hi - lo)) * (H - padT - padB);
  const step = hi - lo > 12 ? 4 : hi - lo > 6 ? 2 : 1;
  const ticks: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(v);
  const area = `M${road.points.map((p) => `${x(p.day).toFixed(1)} ${y(Math.max(p.lo, p.hi)).toFixed(1)}`).join(" L")} L${[...road.points].reverse().map((p) => `${x(p.day).toFixed(1)} ${y(Math.min(p.lo, p.hi)).toFixed(1)}`).join(" L")} Z`;
  const mid = road.points.map((p, i) => `${i ? "L" : "M"}${x(p.day).toFixed(1)} ${y(p.mid).toFixed(1)}`).join(" ");
  const histPath = hist.map((p, i) => `${i ? "L" : "M"}${x(p.day).toFixed(1)} ${y(p.trend).toFixed(1)}`).join(" ");
  const lastP = road.points[road.points.length - 1];
  return (
    <svg ref={ref} className="rm-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Projected weight across your planned phases">
      {road.segments.map((s, i) => (
        <g key={i}>
          <rect x={x(addDays(s.start, -1))} y={padT} width={Math.max(1, x(s.end) - x(addDays(s.start, -1)))} height={H - padT - padB} className={`rm-band ${s.kind}`} />
          {x(s.end) - x(addDays(s.start, -1)) > 14 && <text x={x(addDays(s.start, -1)) + 3} y={padT - 5} className={`rm-k ${s.kind}`}>{PHASE_LABEL[s.kind][0]}</text>}
        </g>
      ))}
      {ticks.map((v) => <g key={v}><line x1={padL} x2={W - padR} y1={y(v)} y2={y(v)} className="eb-grid" /><text x={W - padR + 5} y={y(v) + 4}>{v}</text></g>)}
      {goal != null && <line x1={padL} x2={W - padR} y1={y(goal)} y2={y(goal)} className="rm-goal" />}
      <path d={area} className="rm-area" />
      {histPath && <path d={histPath} className="rm-hist" />}
      <path d={mid} className="rm-mid" />
      <circle cx={x(road.from.day)} cy={y(road.from.kg)} r={3.5} className="rm-now" />
      <circle cx={x(lastP.day)} cy={y(lastP.mid)} r={3.5} className="rm-dot" />
      <text x={x(start)} y={H - 5} textAnchor="start">{dShort(start)}</text>
      <text x={x(road.from.day)} y={H - 5} textAnchor="middle">Today</text>
      <text x={x(end)} y={H - 5} textAnchor="end">{fromYmd(end).toLocaleDateString("en-IE", { month: "short", year: "2-digit" })}</text>
    </svg>
  );
}

function DraftForm({ draft, drafts, cur, onDone }: { draft: PhaseDraft | null; drafts: PhaseDraft[]; cur: NutritionPhase | null; onDone: () => void }) {
  const today = todayYmd();
  const dates = draftDates(cur, drafts, today);
  const index = draft ? drafts.indexOf(draft) : drafts.length;
  const prev = index > 0 ? dates[index - 1] : null; // the planned phase before this one
  const curOpen = cur && !cur.ended_on ? cur : null;
  // Where this phase starts by default: after the one before it
  const defStart = draft ? dates[index].start : dates.length ? addDays(dates[dates.length - 1].end, 1) : planStart(cur, today);
  const prevKind = (prev?.draft.kind ?? curOpen?.kind) ?? null;
  const [kind, setKind] = useState<Phase>(draft?.kind ?? (prevKind === "deficit" ? "maintenance" : "deficit"));
  const [start, setStart] = useState(defStart);
  const [end, setEnd] = useState(draft ? dates[index].end : addDays(defStart, (kind === "maintenance" ? 6 : 8) * 7 - 1));
  const b0 = draft ? draftBand(draft) : PHASE_RATE[kind];
  const [lo, setLo] = useState(String(b0.lo));
  const [hi, setHi] = useState(String(b0.hi));
  const [note, setNote] = useState(draft?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const top = useRef<HTMLElement>(null);
  useEffect(() => { top.current?.scrollIntoView({ block: "start" }); }, []);
  const pick = (k: Phase) => { setKind(k); setLo(String(PHASE_RATE[k].lo)); setHi(String(PHASE_RATE[k].hi)); };
  const l = num(lo), h = num(hi);
  const rateOk = l != null && h != null && l <= h && Math.abs(l) <= 3 && Math.abs(h) <= 3;
  const isDefault = l === PHASE_RATE[kind].lo && h === PHASE_RATE[kind].hi;
  const days = daysBetweenIncl(start, end);
  // The start can move as long as the phase before keeps at least a day (and isn't in the past)
  const minStart = prev ? addDays(prev.start, 1) : curOpen ? (addDays(curOpen.started_on, 1) > addDays(today, 1) ? addDays(curOpen.started_on, 1) : addDays(today, 1)) : defStart;
  const canMoveStart = !!prev || !!curOpen;
  const startOk = start >= minStart;
  const endOk = end >= start && days <= 371;
  const moved = start !== defStart;
  const later = draft ? drafts.slice(index + 1).length : 0;
  const pickStart = (d: string) => { const len = daysBetweenIncl(start, end); setStart(d); setEnd(addDays(d, len - 1)); };
  async function run(fn: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await fn(); await loadDrafts(); onDone(); } catch (e) { setError(e instanceof Error ? e.message : "Couldn't save."); } finally { setBusy(false); }
  }
  const save = () => run(async () => {
    // A new start date moves the end of the phase before (the current phase's planned end, or the planned one)
    if (moved && prev) await setDraftDays(prev.draft.id, daysBetweenIncl(prev.start, addDays(start, -1)));
    else if (moved && curOpen) await updatePhase(curOpen.id, { planned_end: addDays(start, -1) });
    await saveDraft({ kind, days, rate_lo: isDefault ? null : l, rate_hi: isDefault ? null : h, note: note.trim() || null }, draft?.id);
  });
  return (
    <section className="section rm" ref={top}>
      <div className="rm-title"><h2>{draft ? "Planned phase" : "Add to roadmap"}</h2><button className="btn ghost" onClick={onDone}>Cancel</button></div>
      <div className="panel grid">
        <div className="field"><span>Type</span>
          <div className="seg" role="radiogroup" aria-label="Type">
            {KINDS.map((k) => <button key={k} type="button" role="radio" aria-checked={kind === k} className={kind === k ? "on" : ""} onClick={() => pick(k)}>{PHASE_LABEL[k]}</button>)}
          </div>
        </div>
        <div className="ph-two">
          <div className="field"><span>Starts</span>
            {canMoveStart ? <DateField value={start} min={minStart} onChange={pickStart} label="Starts" title="Phase starts" /> : <span className="pick-pill muted">{dLong(start)}</span>}
          </div>
          <div className="field"><span>Ends</span><DateField value={end} min={start} onChange={setEnd} label="Ends" title="Phase ends" /></div>
        </div>
        <div className="mc-chips rm-lens" role="group" aria-label="Length">
          {[4, 6, 8, 12, 16].map((w) => <button key={w} type="button" className={days === w * 7 ? "on" : ""} onClick={() => setEnd(addDays(start, w * 7 - 1))}>{w} wks</button>)}
        </div>
        <p className="small muted" style={{ margin: 0 }}>
          {endOk ? <>{lenText(days)}, {dShort(start)} – {dLong(end)}.</> : "The end has to be on or after the start (up to a year)."}
          {moved && startOk && prev ? <> The {PHASE_LABEL[prev.draft.kind].toLowerCase()} before it will end on {dShort(addDays(start, -1))}.</> : null}
          {moved && startOk && !prev && curOpen ? <> Your current {PHASE_LABEL[curOpen.kind].toLowerCase()}'s planned end moves to {dShort(addDays(start, -1))}.</> : null}
          {later > 0 ? <> The {later === 1 ? "phase" : `${later} phases`} after it move to follow on.</> : null}
        </p>
        {!startOk && <p className="small error" style={{ margin: 0 }}>It can start from {dShort(minStart)}.</p>}
        <div className="ph-two">
          <label className="field"><span>Rate from (% a week)</span><input className="input" inputMode="decimal" value={lo} onChange={(e) => setLo(e.target.value.replace("−", "-"))} /></label>
          <label className="field"><span>to</span><input className="input" inputMode="decimal" value={hi} onChange={(e) => setHi(e.target.value.replace("−", "-"))} /></label>
        </div>
        <p className="small muted" style={{ margin: 0 }}>{rateOk ? `Aim: ${bandText({ lo: l!, hi: h! })}${isDefault ? " (the usual range)" : ""}.` : "Enter a range, lower number first, e.g. −1 to −0.5."}</p>
        <label className="field"><span>Note</span><input className="input" value={note} placeholder="Optional, e.g. diet break over Easter" maxLength={80} onChange={(e) => setNote(e.target.value)} /></label>
      </div>
      {error && <p className="error" style={{ marginTop: 10 }}>{error}</p>}
      <div className="save-bar ph-start">
        <button className="btn primary block" disabled={!rateOk || !startOk || !endOk || busy} onClick={save}>{busy ? "Saving…" : draft ? "Save" : "Add to roadmap"}</button>
      </div>
      {draft && (
        <div className="grid" style={{ marginTop: 10 }}>
          {drafts.length > 1 && (
            <div className="ph-btns">
              <button className="btn ghost" disabled={busy || index <= 0} onClick={() => run(() => moveDraft(draft.id, -1))}>Move earlier</button>
              <button className="btn ghost" disabled={busy || index >= drafts.length - 1} onClick={() => run(() => moveDraft(draft.id, 1))}>Move later</button>
            </div>
          )}
          {confirmDel
            ? <div className="ph-btns"><button className="btn ghost" onClick={() => setConfirmDel(false)}>Keep it</button><button className="btn danger" disabled={busy} onClick={() => run(() => deleteDraft(draft.id))}>Remove</button></div>
            : <button className="link small" style={{ justifySelf: "start" }} onClick={() => setConfirmDel(true)}>Remove from roadmap</button>}
        </div>
      )}
    </section>
  );
}
