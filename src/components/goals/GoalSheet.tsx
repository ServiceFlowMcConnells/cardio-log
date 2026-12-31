import { useState } from "react";

/* Add or edit a goal: three types, two or three fields, the name written for you. */

export type SimpleKind = "lift" | "weight" | "bodyfat";
export interface SheetLift { id: string; name: string; now: number | null }
export interface SheetValues { kind: SimpleKind; exercise_id: string | null; target: string; due: string }

const TYPES: { kind: SimpleKind; title: string; sub: string; icon: string }[] = [
  { kind: "lift", title: "Strength", sub: "A lift's best e1RM", icon: "🏋️" },
  { kind: "weight", title: "Bodyweight", sub: "Your trend weight", icon: "⚖️" },
  { kind: "bodyfat", title: "Body fat", sub: "From your scans", icon: "📉" },
];
const short = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString("en-IE", { day: "numeric", month: "short", year: "numeric" });

export function goalTitle(v: SheetValues, lifts: SheetLift[]): string {
  const t = Number(v.target);
  if (!v.target || !isFinite(t)) return "";
  if (v.kind === "weight") return `Bodyweight ${t} kg`;
  if (v.kind === "bodyfat") return `Body fat ${t}%`;
  const l = lifts.find((x) => x.id === v.exercise_id);
  if (!l) return "";
  return l.now != null && t <= l.now ? `Hold ${l.name.toLowerCase()} ${t} kg` : `${l.name} ${t} kg`;
}

export default function GoalSheet({ initial, editing, lifts, trend, lastScan, leanKg, today, onSave, onDelete, onClose }: {
  initial?: SheetValues; editing?: boolean; lifts: SheetLift[]; trend: number | null; lastScan: { pct: number; day: string } | null; leanKg: number | null; today: string;
  onSave: (v: SheetValues, title: string) => void; onDelete?: () => void; onClose: () => void;
}) {
  const [v, setV] = useState<SheetValues | null>(initial ?? null);
  const t = v && v.target ? Number(v.target) : null;
  const weeks = v ? Math.max(1, (new Date(`${v.due}T12:00:00`).getTime() - new Date(`${today}T12:00:00`).getTime()) / 6048e5) : 1;
  const lift = v ? lifts.find((l) => l.id === v.exercise_id) : undefined;
  const title = v ? goalTitle(v, lifts) : "";
  const ok = !!v && t != null && isFinite(t) && t > 0 && v.due > today && (v.kind !== "lift" || !!lift);

  let preview: string | null = null;
  if (v && t != null && isFinite(t)) {
    if (v.kind === "weight" && trend != null) {
      const d = t - trend;
      preview = `${d < 0 ? "−" : "+"}${Math.abs(d).toFixed(1)} kg from your ${trend.toFixed(1)} kg trend · about ${Math.abs(d / weeks).toFixed(2)} kg a week`;
    } else if (v.kind === "bodyfat" && lastScan) {
      preview = `From ${lastScan.pct}% (scan ${short(lastScan.day)})${leanKg ? ` · about ${(leanKg / (1 - t / 100)).toFixed(1)} kg at your lean mass` : ""}`;
    } else if (v.kind === "lift" && lift?.now != null) {
      preview = t <= lift.now
        ? `Hold: stay at or above ${t} kg (you're at ${lift.now.toFixed(1)} kg now)`
        : `Build: +${(t - lift.now).toFixed(1)} kg from ${lift.now.toFixed(1)} kg now`;
    }
  }

  return (
    <div className="gs-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="gs panel" role="dialog" aria-modal="true" aria-label={editing ? "Edit goal" : "Add a goal"}>
        <div className="gs-head">
          <h2>{editing ? "Edit goal" : v ? `New ${TYPES.find((x) => x.kind === v.kind)!.title.toLowerCase()} goal` : "Add a goal"}</h2>
          <button className="gs-x" aria-label="Close" onClick={onClose}>×</button>
        </div>

        {!v ? (
          <div className="gs-types">
            {TYPES.map((x) => (
              <button key={x.kind} className="gs-type" onClick={() => setV({ kind: x.kind, exercise_id: x.kind === "lift" ? lifts[0]?.id ?? null : null, target: "", due: "" })}>
                <span className="gs-ic" aria-hidden="true">{x.icon}</span>
                <span><strong>{x.title}</strong><span className="small muted">{x.sub}</span></span>
                <span className="muted" aria-hidden="true">›</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="gs-form">
            {v.kind === "lift" && (
              <label className="field"><span>Lift</span>
                <select className="input" value={v.exercise_id ?? ""} onChange={(e) => setV({ ...v, exercise_id: e.target.value })}>
                  {lifts.map((l) => <option key={l.id} value={l.id}>{l.name}{l.now != null ? ` · ${l.now.toFixed(1)} kg now` : ""}</option>)}
                </select></label>
            )}
            <div className="grid c2">
              <label className="field"><span>{v.kind === "lift" ? "Target e1RM (kg)" : v.kind === "weight" ? "Target weight (kg)" : "Target body fat (%)"}</span>
                <input className="input" inputMode="decimal" value={v.target} placeholder={v.kind === "lift" ? (lift?.now != null ? lift.now.toFixed(0) : "") : v.kind === "weight" ? trend?.toFixed(1) ?? "" : lastScan ? String(lastScan.pct) : ""} onChange={(e) => setV({ ...v, target: e.target.value })} /></label>
              <label className="field"><span>By</span>
                <input className="input" type="date" value={v.due} min={today} onChange={(e) => setV({ ...v, due: e.target.value })} /></label>
            </div>
            {preview && <p className="gs-preview small">{preview}</p>}
            {title && <p className="small muted gs-name">Saves as <b>{title}</b></p>}
            <div className="gs-foot">
              {editing && onDelete && <button className="btn ghost gs-del" onClick={onDelete}>Delete</button>}
              {!editing && <button className="btn ghost" onClick={() => setV(null)}>Back</button>}
              <button className="btn primary" disabled={!ok} onClick={() => onSave(v, title)}>Save</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
