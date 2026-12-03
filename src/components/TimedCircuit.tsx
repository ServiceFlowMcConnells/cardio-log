import { useEffect, useRef, useState } from "react";
import type { CircuitFormat, CircuitResult } from "../lib/strength";
import { fmtKg } from "../lib/strength";
import { playRestEnd, unlockAudio } from "../lib/restAlert";

/** The clock-driven part of a conditioning workout: rounds against a time limit, EMOM or AMRAP. */
export interface TimedConfig {
  format: CircuitFormat;
  /** Rounds: optional limit; AMRAP: cap; EMOM: intervals × interval */
  capSec: number | null;
  intervalSec: number;
  /** EMOM intervals (or the rounds target) */
  rounds: number;
  /** EMOM with per-side moves: one side per interval */
  alternate: boolean;
}
export interface TimerState {
  start: number | null;      // ms
  pausedAt: number | null;   // ms, while paused
  paused: number;            // total paused ms
  taps: { k: number; at: number; side?: "R" | "L"; kg: number }[]; // k = EMOM interval index (else round index)
  extra: number;             // AMRAP reps into an unfinished round
  bell: number | null;       // kg in use now
  ended: boolean;
}
export const newTimer = (bell: number | null): TimerState => ({ start: null, pausedAt: null, paused: 0, taps: [], extra: 0, bell, ended: false });
export const isTimed = (c: { format?: CircuitFormat; capSec?: number | null } | null | undefined) => Boolean(c && (c.format === "emom" || c.format === "amrap" || c.capSec));

const clock = (s: number) => { const v = Math.max(0, Math.round(s)); return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, "0")}`; };
export const elapsedOf = (t: TimerState, now = Date.now()) => (t.start == null ? 0 : ((t.pausedAt ?? now) - t.start - t.paused) / 1000);

/** What the session achieved, for saving with the workout. */
export function resultOf(cfg: TimedConfig, t: TimerState): CircuitResult {
  const el = elapsedOf(t);
  const total = cfg.format === "emom" ? cfg.rounds : 0;
  const reached = cfg.format === "emom" ? Math.min(total, Math.floor(el / cfg.intervalSec)) : 0;
  const tapped = new Set(t.taps.map((x) => x.k));
  const missed = cfg.format === "emom" ? Array.from({ length: Math.min(total, t.ended ? total : reached) }, (_, k) => k).filter((k) => !tapped.has(k)).length : undefined;
  return {
    format: cfg.format,
    minutes: cfg.capSec ? Math.round((cfg.capSec / 60) * 10) / 10 : null,
    interval_sec: cfg.format === "emom" ? cfg.intervalSec : null,
    rounds: t.taps.length,
    ...(missed != null ? { missed } : {}),
    ...(cfg.format === "amrap" ? { extra_reps: t.extra } : {}),
    bell_kg: t.taps.length ? t.taps[t.taps.length - 1].kg : t.bell,
    elapsed_sec: Math.round(el),
  };
}

export default function TimedCircuit({ cfg, timer, setTimer, perSide, moves, onRound, onUndo, onFinish, busy }: {
  cfg: TimedConfig;
  timer: TimerState;
  setTimer: (fn: (t: TimerState) => TimerState) => void;
  /** Any per-side moves in the round */
  perSide: boolean;
  /** "2 cleans · 1 press · 3 squats" */
  moves: string;
  onRound: (tap: { k: number; at: number; side?: "R" | "L"; kg: number }) => void;
  onUndo: () => void;
  onFinish: () => void;
  busy: boolean;
}) {
  const [now, setNow] = useState(Date.now());
  const [bellText, setBellText] = useState(timer.bell != null ? fmtKg(timer.bell) : "");
  const running = timer.start != null && timer.pausedAt == null && !timer.ended;
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [running]);
  const el = elapsedOf(timer, now);
  const emom = cfg.format === "emom";
  const amrap = cfg.format === "amrap";
  const k = emom ? Math.floor(el / cfg.intervalSec) : timer.taps.length;
  const total = emom ? cfg.rounds : null;
  const overCap = cfg.capSec != null && el >= cfg.capSec;
  const emomOver = emom && total != null && k >= total;

  // Beeps: each new EMOM interval, and the cap / end
  const lastK = useRef(k);
  const capped = useRef(false);
  useEffect(() => {
    if (!running) return;
    if (emom && k !== lastK.current) { lastK.current = k; playRestEnd(); }
    if ((overCap || emomOver) && !capped.current) {
      capped.current = true;
      playRestEnd();
      setTimer((t) => ({ ...t, ended: true, pausedAt: null }));
    }
  }, [k, overCap, emomOver, running, emom, setTimer]);

  const start = () => { unlockAudio(); setTimer((t) => ({ ...t, start: Date.now() })); };
  const pause = () => setTimer((t) => (t.pausedAt == null ? { ...t, pausedAt: Date.now() } : { ...t, paused: t.paused + (Date.now() - t.pausedAt), pausedAt: null }));
  const kg = (() => { const n = Number(bellText.replace(",", ".")); return bellText.trim() && n > 0 ? n : timer.bell ?? 0; })();
  const side = emom && cfg.alternate && perSide ? (k % 2 === 0 ? "R" : "L") : undefined;
  const tappedNow = emom && timer.taps.some((x) => x.k === k);
  const tap = () => { if (emom && (tappedNow || emomOver)) return; onRound({ k: emom ? k : timer.taps.length, at: el, side, kg }); };
  const lastTapAt = timer.taps.length ? timer.taps[timer.taps.length - 1].at : null;
  const restSince = lastTapAt != null ? el - lastTapAt : null;

  const big = emom ? (emomOver ? 0 : cfg.intervalSec - (el % cfg.intervalSec)) : amrap && cfg.capSec ? cfg.capSec - el : el;
  const label = !timer.start
    ? "Ready"
    : timer.ended
      ? "Time"
      : emom ? `left in ${cfg.intervalSec === 60 ? "minute" : "interval"} ${k + 1} of ${total}` : amrap ? "left" : cfg.capSec ? `of ${clock(cfg.capSec)}` : "elapsed";
  const sideText = (s?: "R" | "L") => (s === "R" ? "right side" : s === "L" ? "left side" : perSide ? "right, then left" : "");

  return (
    <section className="panel timed" aria-label="Timer">
      <div className="tc-top">
        <span className="kicker">{emom ? `EMOM · ${total} × ${clock(cfg.intervalSec)}` : amrap ? `AMRAP · ${clock(cfg.capSec ?? 0)}` : `Rounds${cfg.capSec ? ` · ${clock(cfg.capSec)}` : ""}`}</span>
        <label className="tc-bell"><span className="small muted">Bell</span><input className="input" inputMode="decimal" value={bellText} placeholder="kg" onChange={(e) => setBellText(e.target.value)} aria-label="Bell weight in kg" /><span className="small muted">kg</span></label>
      </div>
      <div className="tc-clock" aria-live="off">
        <span className="tc-big num">{clock(big)}</span>
        <span className="small muted">{label}</span>
      </div>
      {cfg.capSec != null && !emom && <div className="tc-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, (el / cfg.capSec) * 100)}%` }} /></div>}
      {emom && total != null && (
        <div className="tc-dots" aria-label={`${timer.taps.length} done of ${total}`}>
          {Array.from({ length: total }, (_, i) => {
            const done = timer.taps.some((x) => x.k === i);
            const cls = done ? "d" : timer.start && (i < k || (timer.ended && i <= k)) ? "m" : i === k && timer.start && !timer.ended ? "n" : "";
            return <i key={i} className={cls} />;
          })}
        </div>
      )}
      {!timer.ended && (
        <div className="tc-now">
          <span className="kicker">{emom ? `${cfg.intervalSec === 60 ? "Minute" : "Interval"} ${Math.min(k + 1, total ?? k + 1)}` : `Round ${timer.taps.length + 1}`}{sideText(side) ? ` · ${sideText(side)}` : ""}</span>
          <strong>{moves}</strong>
          {perSide && !side && <span className="small muted">Right side, then switch to the left</span>}
        </div>
      )}
      <div className="tc-stats">
        <span><strong className="num">{timer.taps.length}</strong><span className="small muted">{emom ? "done" : "rounds"}</span></span>
        {emom && <span><strong className="num">{resultOf(cfg, timer).missed ?? 0}</strong><span className="small muted">missed</span></span>}
        {!emom && restSince != null && !timer.ended && <span><strong className="num">{clock(restSince)}</strong><span className="small muted">since last round</span></span>}
        {timer.taps.length > 0 && el > 0 && <span><strong className="num">{(timer.taps.length / (el / 60)).toFixed(2)}</strong><span className="small muted">rounds / min</span></span>}
      </div>

      {!timer.start ? (
        <button className="btn primary block" onClick={start}>Start the clock</button>
      ) : !timer.ended ? (
        <>
          <button className="btn primary block" onClick={tap} disabled={busy || timer.pausedAt != null || (emom && tappedNow)}>
            {emom ? (tappedNow ? "Done, rest until the beep" : "Done this " + (cfg.intervalSec === 60 ? "minute" : "interval")) : "Round done"}
          </button>
          <div className="tc-actions">
            {timer.taps.length > 0 && <button className="link small" onClick={onUndo}>Undo last</button>}
            <button className="link small" onClick={pause}>{timer.pausedAt != null ? "Resume" : "Pause"}</button>
            <button className="link small" onClick={() => setTimer((t) => ({ ...t, ended: true, pausedAt: null }))}>End now</button>
          </div>
        </>
      ) : (
        <>
          <p className="tc-result"><strong>{emom ? `${timer.taps.length} of ${total} ${cfg.intervalSec === 60 ? "minutes" : "intervals"} done` : `${timer.taps.length} round${timer.taps.length === 1 ? "" : "s"}`}</strong>{amrap && timer.extra > 0 ? ` + ${timer.extra} reps` : ""} in {clock(el)}{kg ? ` · ${fmtKg(kg)} kg` : ""}</p>
          {amrap && (
            <label className="field" style={{ maxWidth: 260 }}><span>Reps into the next round</span>
              <input className="input" inputMode="numeric" value={timer.extra || ""} placeholder="0" onChange={(e) => setTimer((t) => ({ ...t, extra: Math.max(0, Math.min(200, Number(e.target.value.replace(/[^0-9]/g, "")) || 0)) }))} />
            </label>
          )}
          <button className="btn dark block" onClick={onFinish} disabled={busy}>{busy ? "Saving…" : "Finish workout"}</button>
          <div className="tc-actions">
            {timer.taps.length > 0 && <button className="link small" onClick={onUndo}>Undo last</button>}
            {cfg.format === "rounds" && <button className="link small" onClick={() => { capped.current = true; setTimer((t) => ({ ...t, ended: false })); }}>Keep going</button>}
          </div>
        </>
      )}
    </section>
  );
}
