import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Muscle } from "../lib/strength";

/** Colour for each muscle's tag in the workout logger. */
export function muscleColor(m: Muscle): string {
  const c: Record<Muscle, string> = {
    chest: "var(--lift)", back: "var(--tread)", shoulders: "#c264e8", biceps: "var(--mob)", triceps: "var(--pr)",
    quads: "var(--in)", hamstrings: "var(--m-p)", glutes: "var(--deload)", calves: "var(--water)", core: "var(--m-f)",
    full_body: "var(--signal)", other: "var(--muted)",
  };
  return c[m] ?? "var(--muted)";
}

/** A small menu that opens next to the button that was tapped and closes on a tap outside, Escape or Back. */
export function Popover({ at, onClose, label, children }: { at: DOMRect; onClose: () => void; label: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth, h = el.offsetHeight, vw = window.innerWidth, vh = window.innerHeight;
    let left = at.left + at.width / 2 > vw / 2 ? at.right - w : at.left;
    left = Math.max(8, Math.min(vw - w - 8, left));
    let top = at.bottom + 6;
    if (top + h > vh - 8) top = Math.max(8, at.top - h - 6);
    setPos({ top, left });
  }, [at]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onClose);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("resize", onClose); };
  }, [onClose]);
  return (
    <>
      <div className="pop-backdrop" onClick={onClose} aria-hidden="true" />
      <div ref={ref} className="pop" role="menu" aria-label={label} style={pos ? { top: pos.top, left: pos.left } : { visibility: "hidden", top: 0, left: 0 }}>
        {children}
      </div>
    </>
  );
}

const sv = (d: ReactNode) => <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
export const Icon = {
  history: sv(<><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /><path d="M12 7v5l3 2" /></>),
  kebab: <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.9" /><circle cx="12" cy="12" r="1.9" /><circle cx="12" cy="19" r="1.9" /></svg>,
  kebabSm: <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="12" cy="19" r="1.8" /></svg>,
  pen: <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z" /></svg>,
  target: <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3.5" /></svg>,
  star: (on: boolean) => <svg viewBox="0 0 24 24" width="17" height="17" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" /></svg>,
  check: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>,
  addBelow: sv(<path d="M4 6h16M4 11h16M12 15v6M9 18h6" />),
  chart: sv(<path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />),
  dup: sv(<><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V4H4v12h4" /></>),
  skip: sv(<path d="M4 6l7 6-7 6zM12 6l7 6-7 6z" />),
  bin: sv(<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" />),
  up: sv(<path d="M12 19V5M6 11l6-6 6 6" />),
  down: sv(<path d="M12 5v14M6 13l6 6 6-6" />),
  swap: sv(<path d="M7 7h12l-3-3M17 17H5l3 3" />),
  flame: sv(<path d="M12 21c-4 0-6-2.7-6-6 0-4 4-6 4-10 2 1 4 3.5 4 6 1-1 1.5-2 1.5-3 2 2 2.5 4.2 2.5 7 0 3.3-2 6-6 6z" />),
  note: sv(<><path d="M5 4h14v16H5z" /><path d="M9 9h6M9 13h6M9 17h3" /></>),
};
