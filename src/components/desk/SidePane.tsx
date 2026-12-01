import { useEffect, type ReactNode } from "react";

/** The laptop's details pane: sits beside a table and shows the selected row. Esc closes it. */
export default function SidePane({ title, sub, onClose, actions, children }: { title: ReactNode; sub?: ReactNode; onClose: () => void; actions?: ReactNode; children: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <aside className="panel side-pane" aria-label="Details">
      <div className="sp-head">
        <div style={{ minWidth: 0 }}>
          <h2>{title}</h2>
          {sub && <span className="small muted">{sub}</span>}
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Close details">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </div>
      <div className="sp-body">{children}</div>
      {actions && <div className="sp-actions">{actions}</div>}
    </aside>
  );
}
