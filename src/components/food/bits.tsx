import { useState } from "react";
import type { Macros } from "../../lib/nutrition";
import { energyOf } from "../../lib/nutrition";

export const fmtG = (g: number) => (g >= 100 ? String(Math.round(g)) : String(Math.round(g * 10) / 10));
export const fmtKcal = (k: number) => Math.round(k).toLocaleString("en-IE");

/** "320 kcal · P 24 · F 9 · C 30" (MacroFactor's order: calories, protein, fat, carbs) */
export function MacroLine({ m, big }: { m: Macros; big?: boolean }) {
  return (
    <span className={`macro-line${big ? " big" : ""}`}>
      <strong>{fmtKcal(m.kcal)} kcal</strong>
      <span><i className="mk p" />P {fmtG(m.protein)}</span>
      <span><i className="mk f" />F {fmtG(m.fat)}</span>
      <span><i className="mk c" />C {fmtG(m.carbs)}</span>
    </span>
  );
}

/** Compact line under a food: "108 kcal  21P 0F 6C · 200 g" */
export function FireIcon({ size = 15 }: { size?: number }) {
  return (
    <svg className="fire" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="currentColor">
      <path d="M12.6 2.2c.4 3-1 4.7-2.5 6.4C8.7 10.2 7 12 7 15a5 5 0 0 0 10 0c0-1.8-.7-3.3-1.6-4.6-.2 1.2-.8 2.2-1.9 2.7.5-2.9-.5-7.2-.9-10.9zM12 20.5a2.6 2.6 0 0 1-2.6-2.6c0-1.6 1.2-2.5 2-3.6.3 1.3 1.7 1.8 2.7 2.6.4.3.5.7.5 1A2.6 2.6 0 0 1 12 20.5z" />
    </svg>
  );
}

/** P 34 · F 8.6 · C 55: the letter before the value, as in the day header. */
export function MacroLetters({ m }: { m: Pick<Macros, "protein" | "fat" | "carbs"> }) {
  return (
    <>
      <span className="ms"><b className="p">P</b><span className="num">{fmtG(m.protein)}</span></span>
      <span className="ms"><b className="f">F</b><span className="num">{fmtG(m.fat)}</span></span>
      <span className="ms"><b className="c">C</b><span className="num">{fmtG(m.carbs)}</span></span>
    </>
  );
}

/** "🔥 427  P 34  F 8.6  C 55 · 1 serving", labels before values like the day header. */
export function MacroSub({ m, amount, big }: { m: Macros; amount?: string; fire?: boolean; big?: boolean }) {
  return (
    <span className={`macro-sub${big ? " big" : ""}`}>
      <span className="ms ms-k"><FireIcon size={big ? 14 : 13} /><span className="num">{fmtKcal(m.kcal)}</span><span className="sr-only"> kcal</span></span>
      <MacroLetters m={m} />
      {amount && <span>· {amount}</span>}
    </span>
  );
}

/** Pick an hour: ‹ 13:00 › */
export { HourPicker } from "./Pickers";

/** One target bar: eaten vs target, turning to the "over" colour past it. */
export function TargetBar({ label, eaten, target, unit, cls }: { label: string; eaten: number; target: number | null; unit: string; cls: string }) {
  const pct = target ? Math.min(100, (eaten / target) * 100) : 0;
  const over = target != null && eaten > target * 1.05;
  return (
    <div className="tbar">
      <div className="tbar-top">
        <span className="small"><i className={`mk ${cls}`} />{label}</span>
        <span className="small num">
          <strong>{unit === "kcal" ? fmtKcal(eaten) : Math.round(eaten)}</strong>
          {target != null ? <span className="muted"> / {unit === "kcal" ? fmtKcal(target) : target} {unit}</span> : <span className="muted"> {unit}</span>}
        </span>
      </div>
      {target != null && (
        <div className="tbar-track"><div className={`tbar-fill ${cls}${over ? " over" : ""}`} style={{ width: `${pct}%` }} /></div>
      )}
    </div>
  );
}

export function Star({ on }: { on: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" />
    </svg>
  );
}

export function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export const num = (s: string): number | null => {
  const v = parseFloat(s.replace(",", "."));
  return Number.isFinite(v) ? v : null;
};

// ---------- macros-first entry ----------
// Calories fill in as protein, carbs, fat (and alcohol) are typed: 4, 4, 9 and 7 kcal a gram. Typing in the
// Calories box sets them by hand (a meal out with a known total); that figure is then kept as entered.
export type MacroForm = { protein: string; carbs: string; fat: string; alcohol: string; kcal: string; manual: boolean };

export const macroForm = (m?: { protein: number | null; carbs: number | null; fat: number | null; kcal: number | null; alcohol?: number | null; label?: number | null; manual?: boolean } | null): MacroForm => {
  const s = (v: number | null | undefined) => (v == null ? "" : String(Math.round(v * 10) / 10));
  const stored = m?.label ?? m?.kcal ?? null;
  const fromMacros = m && m.protein != null && m.carbs != null && m.fat != null ? energyOf({ protein: m.protein, carbs: m.carbs, fat: m.fat, alcohol: m.alcohol ?? 0 }) : null;
  // Calories set by hand: flagged so, or a figure that doesn't match the macros (a calories-only entry, an older typed total)
  const manual = Boolean(m?.manual) || (stored != null && (fromMacros == null || (fromMacros === 0 && stored > 0) || Math.abs(fromMacros - stored) > Math.max(5, stored * 0.02)));
  return { protein: s(m?.protein), carbs: s(m?.carbs), fat: s(m?.fat), alcohol: m?.alcohol ? s(m.alcohol) : "", kcal: manual ? s(stored) : "", manual };
};

/** Calories from the macros (and alcohol), unless typed in by hand. */
export function formKcal(v: MacroForm): number | null {
  if (v.manual) return num(v.kcal);
  const p = num(v.protein), c = num(v.carbs), f = num(v.fat), a = num(v.alcohol);
  if (p == null && c == null && f == null && a == null) return null;
  return energyOf({ protein: p ?? 0, carbs: c ?? 0, fat: f ?? 0, alcohol: a ?? 0 });
}

/** The form as macros to log: calories typed by hand are marked so the app never recalculates them. */
export function formMacros(v: MacroForm): Macros | null {
  const k = formKcal(v);
  if (k == null || k <= 0) return null;
  const a = num(v.alcohol);
  return { kcal: k, protein: num(v.protein) ?? 0, carbs: num(v.carbs) ?? 0, fat: num(v.fat) ?? 0, label: k, ...(a ? { alcohol: a } : {}), ...(v.manual ? { manual: true } : {}) };
}

export function MacroInputs({ v, set, autoFocus, kcalLabel = "Calories", alcohol = false }: { v: MacroForm; set: (v: MacroForm) => void; autoFocus?: boolean; kcalLabel?: string; alcohol?: boolean }) {
  const fromMacros = formKcal({ ...v, manual: false });
  const [showAlc, setShowAlc] = useState(() => Boolean(v.alcohol));
  return (
    <div className="macro-inputs">
      <div className="grid c3">
        {(["protein", "carbs", "fat"] as const).map((key, i) => (
          <label className="field" key={key}>
            <span><i className={`mk ${key[0]}`} />{key[0].toUpperCase() + key.slice(1)} (g)</span>
            <input className="input" inputMode="decimal" value={v[key]} autoFocus={autoFocus && i === 0} onChange={(e) => set({ ...v, [key]: e.target.value })} />
          </label>
        ))}
      </div>
      {alcohol && (showAlc ? (
        <label className="field" style={{ marginTop: 10 }}>
          <span>Alcohol (g) <span className="muted">· 7 kcal a gram</span></span>
          <input className="input" inputMode="decimal" value={v.alcohol} onChange={(e) => set({ ...v, alcohol: e.target.value })} placeholder="e.g. 16 for a pint of 4% beer" />
        </label>
      ) : (
        <button type="button" className="link small" style={{ marginTop: 8 }} onClick={() => setShowAlc(true)}>+ Alcohol</button>
      ))}
      <label className="field kcal-field" style={{ marginTop: 10 }}>
        <span>{kcalLabel} (kcal){!v.manual && <span className="muted"> · from the macros</span>}</span>
        <input className={`input num${v.manual ? "" : " auto"}`} inputMode="decimal" placeholder="–"
          value={v.manual ? v.kcal : fromMacros != null ? String(Math.round(fromMacros)) : ""}
          onChange={(e) => set({ ...v, manual: true, kcal: e.target.value })} />
      </label>
      {v.manual && (
        <button type="button" className="link small" style={{ marginTop: 6 }} onClick={() => set({ ...v, manual: false, kcal: "" })}>
          {fromMacros != null && fromMacros > 0 ? `Use the macros instead (${Math.round(fromMacros)} kcal)` : "Work calories out from the macros"}
        </button>
      )}
    </div>
  );
}
