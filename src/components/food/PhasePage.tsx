import { useMemo, useState } from "react";
import type { NutritionData, TrendPoint } from "../../lib/nutrition";
import { addDays, dayTotals, fromYmd, loadNutrition, saveTarget, targetFor, todayYmd, trendWeights, weeklyRate } from "../../lib/nutrition";
import { PHASE_LABEL, PHASE_RATE, type Phase } from "../../lib/readiness";
import {
  allPhases, bandShort, bandText, currentPhase, deletePhase, endOf, phaseWeek, projectGoal, rateBand, startPhase, trendAt, updatePhase, usePhases, type NutritionPhase,
} from "../../lib/phases";
import { MacroInputs, fmtKcal, formKcal, macroForm, num } from "./bits";
import { DateField } from "./Pickers";
import { useDesktop } from "../../lib/desktop";
import { RoadmapSection, type StartFrom } from "./Roadmap";
import { deleteDraft, draftBand } from "../../lib/roadmap";

const KINDS: Phase[] = ["deficit", "maintenance", "surplus"];
const ABOUT: Record<Phase, string> = {
  deficit: "Lose fat while keeping muscle. Most guidance puts the rate at 0.5–1% of bodyweight a week.",
  maintenance: "Hold your weight, within ±0.25% a week. A good break between cuts, or before a rescan.",
  surplus: "Build muscle with as little fat as possible: 0.25–0.5% a week.",
};
const dShort = (d: string) => fromYmd(d).toLocaleDateString("en-IE", { day: "numeric", month: "short" });
const dLong = (d: string) => fromYmd(d).toLocaleDateString("en-IE", { day: "numeric", month: "short", year: "numeric" });
const kg = (x: number, dp = 1) => x.toFixed(dp);
const signed = (x: number, dp = 1) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x).toFixed(dp)}`;
const daysBetween = (a: string, b: string) => Math.round((fromYmd(b).getTime() - fromYmd(a).getTime()) / 86400000);

/** What happened in a phase: trend at the start and end (or now), change, rate, and what you logged. */
export function phaseStats(p: NutritionPhase, nutri: NutritionData, points: TrendPoint[], phases: NutritionPhase[]) {
  const today = todayYmd();
  const end = endOf(p, phases);
  const last = end && end < today ? end : today;
  const start = trendAt(points, p.started_on);
  const now = trendAt(points, last);
  const inPhase = points.filter((x) => x.day >= p.started_on && x.day <= last);
  const rate = weeklyRate(inPhase);
  // Logged food: days before today only, so a half-logged today doesn't drag the average down
  const totals = dayTotals(nutri);
  let days = 0, logged = 0, kcal = 0, protein = 0;
  for (let d = p.started_on; d <= last && d < today; d = addDays(d, 1)) {
    days++;
    const t = totals.get(d);
    if (t && t.entries > 0) { logged++; kcal += t.kcal; protein += t.protein; }
  }
  return {
    start, now, change: start != null && now != null ? now - start : null, rate, end, last,
    weeks: Math.max(1, Math.round(daysBetween(p.started_on, last) / 7)),
    days, logged, avgKcal: logged ? kcal / logged : null, avgProtein: logged ? protein / logged : null,
  };
}

export default function PhasePage({ nutri, setNutri, onClose, onMacros }: {
  nutri: NutritionData; setNutri: (f: (n: NutritionData) => NutritionData) => void; onClose: () => void; onMacros: () => void;
}) {
  const phases = usePhases();
  const [form, setForm] = useState<{ edit: NutritionPhase | null; from?: StartFrom } | null>(null);
  const points = useMemo(() => trendWeights(nutri.weights), [nutri.weights]);
  const cur = currentPhase();
  const desktop = useDesktop();
  const past = [...phases].filter((p) => p !== cur).reverse();

  if (form) return <div className="desk-narrow"><PhaseForm nutri={nutri} setNutri={setNutri} edit={form.edit} from={form.from} onDone={() => setForm(null)} /></div>;

  return (
    <>
      <div className="editor-bar">
        <div>
          <h1>Phase</h1>
          <p className="muted small">Your eating phase, macros and goal.</p>
        </div>
        <button className="btn ghost" onClick={onClose}>Done</button>
      </div>

      {desktop ? (
        <div className="ph-desk">
          <div className="ph-desk-col">
      {cur ? <CurrentPhase p={cur} nutri={nutri} points={points} phases={phases} onMacros={onMacros} onEdit={() => setForm({ edit: cur })} /> : (
        <section className="panel">
          <p><strong>No phase running.</strong></p>
          <p className="small muted">Set whether you're in a deficit, at maintenance or in a surplus, with your coach's macros and an optional goal weight. The coach and your readiness scans use it.</p>
        </section>
      )}

      <div className="save-bar ph-start">
        <button className="btn primary block" onClick={() => setForm({ edit: null })}>Start a new phase</button>
      </div>

      {past.length > 0 && (
        <section className="section">
          <h2 style={{ marginBottom: 8 }}>{cur ? "Past phases" : "Phases"}</h2>
          <div className="panel list-panel">
            {past.map((p) => {
              const s = phaseStats(p, nutri, points, phases);
              const upcoming = p.started_on > todayYmd();
              return (
                <button key={p.id} className="list-row ph-past" onClick={() => setForm({ edit: p })}>
                  <span>
                    <strong><i className={`ph-dot ${p.kind}`} />{PHASE_LABEL[p.kind]}{upcoming ? " · upcoming" : ""}</strong>
                    <span className="small muted" style={{ display: "block" }}>
                      {dShort(p.started_on)} – {s.end ? dLong(s.end) : "open"} · {s.weeks} week{s.weeks === 1 ? "" : "s"}{s.avgKcal != null ? ` · ${fmtKcal(s.avgKcal)} kcal logged` : ""}
                    </span>
                  </span>
                  {s.change != null && !upcoming && (
                    <span className="ph-row-r">
                      <strong>{signed(s.change)} kg</strong>
                      <span className="small muted" style={{ display: "block" }}>{kg(s.start!)} → {kg(s.now!)}{p.goal_weight_kg != null ? ` · goal ${kg(p.goal_weight_kg)}` : ""}</span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <p className="small muted" style={{ marginTop: 6 }}>Weights are trend weights. Tap a phase to edit it.</p>
        </section>
      )}
          </div>
          <div className="ph-desk-col">
      <RoadmapSection cur={cur} trend={points} onEditCurrent={() => cur && setForm({ edit: cur })} onStart={(from) => setForm({ edit: null, from })} />
          </div>
        </div>
      ) : (
        <>
      {cur ? <CurrentPhase p={cur} nutri={nutri} points={points} phases={phases} onMacros={onMacros} onEdit={() => setForm({ edit: cur })} /> : (
        <section className="panel">
          <p><strong>No phase running.</strong></p>
          <p className="small muted">Set whether you're in a deficit, at maintenance or in a surplus, with your coach's macros and an optional goal weight. The coach and your readiness scans use it.</p>
        </section>
      )}

      <div className="save-bar ph-start">
        <button className="btn primary block" onClick={() => setForm({ edit: null })}>Start a new phase</button>
      </div>

      <RoadmapSection cur={cur} trend={points} onEditCurrent={() => cur && setForm({ edit: cur })} onStart={(from) => setForm({ edit: null, from })} />
      {past.length > 0 && (
        <section className="section">
          <h2 style={{ marginBottom: 8 }}>{cur ? "Past phases" : "Phases"}</h2>
          <div className="panel list-panel">
            {past.map((p) => {
              const s = phaseStats(p, nutri, points, phases);
              const upcoming = p.started_on > todayYmd();
              return (
                <button key={p.id} className="list-row ph-past" onClick={() => setForm({ edit: p })}>
                  <span>
                    <strong><i className={`ph-dot ${p.kind}`} />{PHASE_LABEL[p.kind]}{upcoming ? " · upcoming" : ""}</strong>
                    <span className="small muted" style={{ display: "block" }}>
                      {dShort(p.started_on)} – {s.end ? dLong(s.end) : "open"} · {s.weeks} week{s.weeks === 1 ? "" : "s"}{s.avgKcal != null ? ` · ${fmtKcal(s.avgKcal)} kcal logged` : ""}
                    </span>
                  </span>
                  {s.change != null && !upcoming && (
                    <span className="ph-row-r">
                      <strong>{signed(s.change)} kg</strong>
                      <span className="small muted" style={{ display: "block" }}>{kg(s.start!)} → {kg(s.now!)}{p.goal_weight_kg != null ? ` · goal ${kg(p.goal_weight_kg)}` : ""}</span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <p className="small muted" style={{ marginTop: 6 }}>Weights are trend weights. Tap a phase to edit it.</p>
        </section>
      )}
        </>
      )}
    </>
  );
}

function CurrentPhase({ p, nutri, points, phases, onMacros, onEdit }: {
  p: NutritionPhase; nutri: NutritionData; points: TrendPoint[]; phases: NutritionPhase[]; onMacros: () => void; onEdit: () => void;
}) {
  const s = phaseStats(p, nutri, points, phases);
  const w = phaseWeek(p);
  const band = rateBand(p);
  const t = targetFor(nutri.targets, todayYmd());
  const goal = p.goal_weight_kg;
  const onTarget = s.rate ? s.rate.pct >= band.lo - 1e-9 && s.rate.pct <= band.hi + 1e-9 : null;
  const verdict = s.rate == null ? null : onTarget ? "on target" : (p.kind === "surplus" ? s.rate.pct < band.lo : s.rate.pct > band.hi) ? "slower than target" : "faster than target";
  const eta = goal != null && s.now != null && s.rate ? projectGoal(s.now, goal, s.rate.kg) : null;
  const etaNote = eta && p.planned_end ? (eta > p.planned_end ? `${Math.round(daysBetween(p.planned_end, eta) / 7)} wks past end` : eta < p.planned_end ? "before planned end" : "on planned end") : null;
  const progress = goal != null && s.start != null && s.now != null && s.start !== goal ? Math.max(0, Math.min(1, (s.start - s.now) / (s.start - goal))) : null;
  return (
    <section className="panel ph-card">
      <div className="ph-top">
        <div><span className={`ph-chip ${p.kind}`}>● Current</span><div className="ph-type">{PHASE_LABEL[p.kind]}</div></div>
        <span className="small muted ph-row-r">Week {w.week}{w.of ? ` of ${w.of}` : ""}<br />{dShort(p.started_on)} – {p.planned_end ? dShort(p.planned_end) : "no end set"}</span>
      </div>
      {t ? (
        <div className="ph-macros">
          <span><b className="num">{fmtKcal(t.kcal)}</b> <span className="muted small">kcal</span></span>
          {t.protein != null && <span><i className="mk p" /><b className="num">{t.protein}</b> <span className="muted small">g protein</span></span>}
          {t.carbs != null && <span><i className="mk c" /><b className="num">{t.carbs}</b> <span className="muted small">g carbs</span></span>}
          {t.fat != null && <span><i className="mk f" /><b className="num">{t.fat}</b> <span className="muted small">g fat</span></span>}
        </div>
      ) : <p className="small muted">No macro targets set yet.</p>}
      {goal != null && s.start != null && s.now != null && (
        <div>
          <div className="ph-goal"><span className="num">{kg(s.start)}</span><div className="ph-bar"><span style={{ width: `${(progress ?? 0) * 100}%` }} /></div><span className="num">{kg(goal)}</span></div>
          <div className="small muted ph-goal-l"><span>Start</span><b>{kg(s.now)} kg now · {Math.abs(s.now - goal) < 0.05 ? "goal reached" : `${kg(Math.abs(s.now - goal))} kg to go`}</b><span>Goal</span></div>
        </div>
      )}
      <div className="ph-stats">
        <div><span className="small muted">Rate a week</span><b className="num">{s.rate ? `${signed(s.rate.pct, 2)}%` : "–"}</b><span className={`small ${onTarget ? "ph-ok" : onTarget === false ? "ph-off" : "muted"}`}>{s.rate ? verdict!.replace(" than target", "") : "needs 8 days"}</span></div>
        <div><span className="small muted">Target</span><b className="num">{bandShort(band)}</b><span className="small muted">{band.hi < 0 ? "loss" : band.lo > 0 ? "gain" : "either way"}</span></div>
        <div><span className="small muted">{goal != null ? "At this rate" : "Change"}</span>
          {goal != null ? <><b className="num">{eta ? `≈ ${dShort(eta)}` : "–"}</b><span className="small muted">{eta ? etaNote ?? "goal date" : "not heading there"}</span></>
            : <><b className="num">{s.change != null ? `${signed(s.change)} kg` : "–"}</b><span className="small muted">since {dShort(p.started_on)}</span></>}
        </div>
      </div>
      <div className="ph-stats">
        <div><span className="small muted">Avg logged</span><b className="num">{s.avgKcal != null ? fmtKcal(s.avgKcal) : "–"}</b><span className="small muted">kcal a day</span></div>
        <div><span className="small muted">Protein</span><b className="num">{s.avgProtein != null ? `${Math.round(s.avgProtein)} g` : "–"}</b><span className="small muted">avg a day</span></div>
        <div><span className="small muted">Days logged</span><b className="num">{s.logged} / {s.days}</b><span className="small muted">this phase</span></div>
      </div>
      <div className="ph-btns"><button className="btn ghost" onClick={onMacros}>Change macros</button><button className="btn ghost" onClick={onEdit}>Edit phase</button></div>
    </section>
  );
}

function PhaseForm({ nutri, setNutri, edit, from, onDone }: { nutri: NutritionData; setNutri: (f: (n: NutritionData) => NutritionData) => void; edit: NutritionPhase | null; from?: StartFrom; onDone: () => void }) {
  const today = todayYmd();
  const cur = currentPhase();
  const [kind, setKind] = useState<Phase>(edit?.kind ?? from?.draft.kind ?? (cur?.kind === "deficit" ? "maintenance" : "deficit"));
  const [start, setStart] = useState(edit?.started_on ?? from?.start ?? today);
  const [end, setEnd] = useState<string | null>(edit?.planned_end ?? from?.end ?? null);
  const [goal, setGoal] = useState(edit?.goal_weight_kg != null ? String(edit.goal_weight_kg) : "");
  const rate0 = edit ? rateBand(edit) : from ? draftBand(from.draft) : PHASE_RATE[kind];
  const [lo, setLo] = useState(String(rate0.lo));
  const [hi, setHi] = useState(String(rate0.hi));
  const [v, setV] = useState(() => macroForm(targetFor(nutri.targets, today)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);

  const pickKind = (k: Phase) => { setKind(k); if (!edit || edit.kind !== k) { setLo(String(PHASE_RATE[k].lo)); setHi(String(PHASE_RATE[k].hi)); } };
  const k = formKcal(v), pr = num(v.protein), c = num(v.carbs), f = num(v.fat);
  const macrosOk = !!edit || (k != null && k >= 800 && k <= 8000 && (v.manual || (pr != null && c != null && f != null)));
  const g = goal.trim() ? num(goal) : null;
  const goalOk = !goal.trim() || (g != null && g >= 30 && g <= 300);
  const l = num(lo), h = num(hi);
  const rateOk = l != null && h != null && l <= h && Math.abs(l) <= 3 && Math.abs(h) <= 3;
  const endOk = !end || end > start;
  const clash = !edit && allPhases().some((p) => p.started_on >= start);
  const valid = macrosOk && goalOk && rateOk && endOk && !clash;
  const ending = !edit && cur && cur.started_on < start ? addDays(start, -1) : null;
  const isDefault = l === PHASE_RATE[kind].lo && h === PHASE_RATE[kind].hi;

  async function run(fn: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await fn(); onDone(); } catch (e) { setError(e instanceof Error ? e.message : "Couldn't save."); } finally { setBusy(false); }
  }
  const save = () => run(async () => {
    const rate = isDefault ? { rate_lo: null, rate_hi: null } : { rate_lo: l, rate_hi: h };
    if (edit) {
      await updatePhase(edit.id, { kind, started_on: start, planned_end: end, goal_weight_kg: g, ...rate });
    } else {
      await saveTarget({ effective_from: start, kcal: Math.round(k!), protein: pr == null ? null : Math.round(pr), carbs: c == null ? null : Math.round(c), fat: f == null ? null : Math.round(f) });
      await startPhase({ kind, started_on: start, planned_end: end, goal_weight_kg: g, ...rate, ...(from?.draft.note ? { note: from.draft.note } : {}) });
      if (from) await deleteDraft(from.draft.id).catch(() => { /* the phase is saved; a leftover draft can be removed by hand */ });
      const fresh = await loadNutrition();
      setNutri(() => fresh);
    }
  });

  return (
    <>
      <div className="editor-bar">
        <div>
          <h1>{edit ? "Edit phase" : "New phase"}</h1>
          <p className="muted small">{ending ? `Ends your current ${PHASE_LABEL[cur!.kind].toLowerCase()} on ${dShort(ending)}.` : edit ? `Started ${dLong(edit.started_on)}.` : "Your eating plan from this day on."}</p>
        </div>
        <button className="btn ghost" onClick={onDone}>Cancel</button>
      </div>

      <section className="panel grid">
        <div className="field"><span>Type</span>
          <div className="seg" role="radiogroup" aria-label="Type">
            {KINDS.map((x) => <button key={x} type="button" role="radio" aria-checked={kind === x} className={kind === x ? "on" : ""} onClick={() => pickKind(x)}>{PHASE_LABEL[x]}</button>)}
          </div>
        </div>
        <p className="small muted ph-note">{ABOUT[kind]}</p>
        <div className="ph-two">
          <div className="field"><span>Starts</span><DateField value={start} onChange={setStart} label="Starts" title="Phase starts" /></div>
          <div className="field"><span>Planned end</span>
            {end ? <DateField value={end} onChange={setEnd} min={addDays(start, 1)} label="Planned end" title="Planned end" />
              : <button type="button" className="pick-pill muted" onClick={() => setEnd(addDays(start, 7 * 12 - 1))}>+ Add an end</button>}
          </div>
        </div>
        {end && <button type="button" className="link small" style={{ justifySelf: "start" }} onClick={() => setEnd(null)}>No planned end</button>}
        {!endOk && <p className="small error">The end has to be after the start.</p>}
        {clash && <p className="small error">A phase already starts on or after that day. Edit that one instead.</p>}
      </section>

      {!edit && (
        <section className="section">
          <h2 style={{ marginBottom: 4 }}>Macros</h2>
          <p className="small muted" style={{ margin: "0 0 8px" }}>The grams your coach gave you; calories are worked out from them. They start on the phase's first day.</p>
          <div className="panel grid">
            <MacroInputs v={v} set={setV} kcalLabel="Calories a day" />
            {k != null && (k < 800 || k > 8000) && <p className="small error">That's {fmtKcal(k)} kcal a day. Check the numbers.</p>}
          </div>
        </section>
      )}

      <section className="section">
        <h2 style={{ marginBottom: 4 }}>Goal</h2>
        <div className="panel grid">
          <label className="field"><span>Goal weight (kg)</span><input className="input" inputMode="decimal" value={goal} placeholder="Optional" onChange={(e) => setGoal(e.target.value)} /></label>
          {!goalOk && <p className="small error">Enter a weight between 30 and 300 kg.</p>}
          <div className="ph-two">
            <label className="field"><span>Rate from (% a week)</span><input className="input" inputMode="decimal" value={lo} onChange={(e) => setLo(e.target.value.replace("−", "-"))} /></label>
            <label className="field"><span>to</span><input className="input" inputMode="decimal" value={hi} onChange={(e) => setHi(e.target.value.replace("−", "-"))} /></label>
          </div>
          <p className="small muted">{rateOk ? `Aim: ${bandText({ lo: l!, hi: h! })}${isDefault ? " (the usual range)" : ""}.` : "Enter a range, lower number first, e.g. −1 to −0.5."} Change it if your coach gives you a different one. The app never changes your macros.</p>
        </div>
      </section>

      {error && <p className="error" style={{ marginTop: 10 }}>{error}</p>}
      <div className="save-bar">
        <button className="btn primary block" disabled={!valid || busy} onClick={save}>
          {busy ? "Saving…" : edit ? "Save phase" : `Start ${PHASE_LABEL[kind].toLowerCase()} ${start === today ? "today" : `on ${dShort(start)}`}`}
        </button>
      </div>

      {edit && (
        <section className="section ph-danger">
          {!edit.ended_on && edit === cur && <button className="btn ghost block" disabled={busy} onClick={() => run(() => updatePhase(edit.id, { ended_on: today }))}>End this phase today</button>}
          {confirmDel
            ? <div className="ph-btns"><button className="btn ghost" onClick={() => setConfirmDel(false)}>Keep it</button><button className="btn danger" disabled={busy} onClick={() => run(() => deletePhase(edit.id))}>Delete phase</button></div>
            : <button className="link small" onClick={() => setConfirmDel(true)}>Delete this phase</button>}
          <p className="small muted">Deleting a phase keeps your macro targets and weigh-ins.</p>
        </section>
      )}
    </>
  );
}
