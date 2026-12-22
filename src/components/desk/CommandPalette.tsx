import { useEffect, useMemo, useRef, useState } from "react";

export interface CmdItem { id: string; group: string; label: string; hint?: string; keywords?: string; run: () => void }

const MAX = 40;

/** Ctrl+K: type to find any page, action, exercise, template or past workout; arrows to choose, Enter to open. */
export default function CommandPalette({ open, onClose, items }: { open: boolean; onClose: () => void; items: CmdItem[] }) {
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) { setQ(""); setI(0); window.setTimeout(() => input.current?.focus(), 0); } }, [open]);

  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return items.filter((x) => x.group === "Pages" || x.group === "Actions");
    const scored = items.map((x) => {
      const hay = `${x.label} ${x.keywords ?? ""} ${x.hint ?? ""} ${x.group}`.toLowerCase();
      if (!words.every((w) => hay.includes(w))) return null;
      const l = x.label.toLowerCase();
      const score = (l.startsWith(words[0]) ? 0 : l.includes(words[0]) ? 1 : 2) + (x.group === "Workouts" ? 0.5 : 0);
      return { x, score };
    }).filter(Boolean) as { x: CmdItem; score: number }[];
    return scored.sort((a, b) => a.score - b.score).slice(0, MAX).map((s) => s.x);
  }, [q, items]);

  useEffect(() => { setI(0); }, [q]);
  useEffect(() => { list.current?.querySelector<HTMLElement>(`[data-i="${i}"]`)?.scrollIntoView({ block: "nearest" }); }, [i]);
  if (!open) return null;

  const run = (x: CmdItem | undefined) => { if (!x) return; onClose(); x.run(); };
  let lastGroup = "";
  return (
    <div className="cmdk-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cmdk" role="dialog" aria-modal="true" aria-label="Search">
        <div className="cmdk-in">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <input ref={input} value={q} placeholder="Search pages, exercises, workouts…" aria-label="Search" role="combobox" aria-expanded="true" aria-controls="cmdk-list"
            aria-activedescendant={shown[i] ? `cmdk-${i}` : undefined}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setI((n) => Math.min(shown.length - 1, n + 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setI((n) => Math.max(0, n - 1)); }
              else if (e.key === "Enter") { e.preventDefault(); run(shown[i]); }
              else if (e.key === "Escape") { e.preventDefault(); onClose(); }
            }} />
          <kbd>Esc</kbd>
        </div>
        <div className="cmdk-list" id="cmdk-list" role="listbox" ref={list}>
          {shown.length === 0 && <p className="cmdk-none">Nothing matches “{q}”.</p>}
          {shown.map((x, n) => {
            const head = x.group !== lastGroup ? <div className="cmdk-group" key={`g${x.group}`}>{x.group}</div> : null;
            lastGroup = x.group;
            return [head, (
              <button key={x.id} id={`cmdk-${n}`} data-i={n} role="option" aria-selected={n === i} className={`cmdk-item${n === i ? " on" : ""}`}
                onMouseMove={() => setI(n)} onClick={() => run(x)}>
                <span>{x.label}</span>{x.hint && <span className="cmdk-hint">{x.hint}</span>}
              </button>
            )];
          })}
        </div>
        <div className="cmdk-foot"><span><kbd>↑</kbd><kbd>↓</kbd> choose</span><span><kbd>Enter</kbd> open</span><span><kbd>Ctrl</kbd><kbd>K</kbd> anywhere</span></div>
      </div>
    </div>
  );
}
