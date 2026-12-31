import type { Tab } from "./TabBar";
import type { Theme } from "../lib/theme";

export type DeskNav = Tab | "plan" | "settings" | "block" | "phase" | "macro" | "weight" | "goals";

const ICON: Record<DeskNav, JSX.Element> = {
  goals: <><path d="M5 21V4" /><path d="M5 4h11l-2 4 2 4H5" /></>,
  week: <path d="M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z" />,
  food: <><path d="M7 3v8M4.5 3v5a2.5 2.5 0 0 0 5 0V3M7 11v10" /><path d="M17 21V3c-2.2 1.2-3.5 3.7-3.5 7v3H17" /></>,
  plan: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  train: <path d="M4 6h16M4 12h10M4 18h7M17 15l3 3-3 3" />,
  exercises: <path d="M7 7v10M17 7v10M4 9.5v5M20 9.5v5M7 12h10" />,
  history: <path d="M4 6h16M4 12h16M4 18h10" />,
  progress: <><path d="M3 17l5-5 4 3 8-8" /><path d="M15 7h5v5" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" /></>,
  block: <><rect x="3.5" y="13" width="4" height="7" rx="1" /><rect x="10" y="9" width="4" height="11" rx="1" /><rect x="16.5" y="5" width="4" height="15" rx="1" /></>,
  phase: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><circle cx="12" cy="12" r="0.8" fill="currentColor" /></>,
  macro: <><rect x="5" y="3" width="14" height="18" rx="2.5" /><path d="M8.5 7h7M8.5 11.5h1M12 11.5h1M8.5 15h1M12 15h1M15.5 11.5v6" /></>,
  weight: <><rect x="3.5" y="3.5" width="17" height="17" rx="4" /><path d="M8.5 9.5a5 5 0 0 1 7 0L13 12" /></>,
};

export const NAV_LABEL: Record<DeskNav, string> = {
  week: "Dashboard", food: "Food", plan: "Plan my week", train: "Programs & templates", exercises: "Exercises", history: "History", progress: "Progress", settings: "Settings",
  block: "Training block", phase: "Phase & goal", macro: "Macro calculator", weight: "Weight", goals: "Goals and milestones",
};

const GROUPS: { title: string | null; items: DeskNav[] }[] = [
  { title: null, items: ["week"] },
  { title: "Training", items: ["train", "block", "plan", "exercises"] },
  { title: "Nutrition", items: ["food", "phase", "macro"] },
  { title: "Body & progress", items: ["progress", "goals", "weight", "history"] },
];

export default function Sidebar({ active, onNav, email, collapsed, onToggle, hidePlan = false, theme }: { active: DeskNav; onNav: (n: DeskNav) => void; email: string; collapsed: boolean; onToggle: () => void; hidePlan?: boolean; theme: { theme: Theme; overridden: boolean; set: (t: Theme | null) => void } }) {
  const dark = theme.theme === "dark";
  return (
    <aside className={`sidebar${collapsed ? " collapsed" : ""}`} aria-label="Main">
      <div className="side-brand">
        <img src="/icon.svg" alt="" width="30" height="30" />
        <span className="side-label">RLNTLS</span>
      </div>
      <nav className="side-nav">
        {GROUPS.map((g, gi) => (
          <div key={gi} className="side-group" role="group" aria-label={g.title ?? undefined}>
            {g.title && <span className="side-group-title">{g.title}</span>}
            {g.items.filter((id) => !(hidePlan && id === "plan")).map((id) => (
              <button key={id} className={`side-item${active === id ? " active" : ""}`} aria-current={active === id ? "page" : undefined} onClick={() => onNav(id)} title={collapsed ? NAV_LABEL[id] : undefined} aria-label={collapsed ? NAV_LABEL[id] : undefined}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICON[id]}</svg>
                <span className="side-label">{NAV_LABEL[id]}</span>
              </button>
            ))}
          </div>
        ))}
        <div className="side-group">
          <button className={`side-item${active === "settings" ? " active" : ""}`} aria-current={active === "settings" ? "page" : undefined} onClick={() => onNav("settings")} title={collapsed ? "Settings" : undefined} aria-label={collapsed ? "Settings" : undefined}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICON.settings}</svg>
            <span className="side-label">Settings</span>
          </button>
        </div>
      </nav>
      <div className="side-foot">
        {!collapsed && <p className="small muted side-note">Record strength workouts on your phone.<span className="side-email">{email}</span></p>}
        <div className="side-theme">
          <button className="side-item" role="switch" aria-checked={dark} onClick={() => theme.set(dark ? "light" : "dark")} title={collapsed ? (dark ? "Switch to light mode" : "Switch to dark mode") : undefined} aria-label={collapsed ? "Dark mode" : undefined}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {dark ? <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" /> : <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>}
            </svg>
            <span className="side-label">Dark mode</span>
            <span className={`side-switch${dark ? " on" : ""}`} aria-hidden="true" />
          </button>
          {theme.overridden && !collapsed && <button className="link small side-sys" onClick={() => theme.set(null)}>Match system setting</button>}
        </div>
        <button className="side-item side-toggle" onClick={onToggle} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{collapsed ? <path d="M9 6l6 6-6 6" /> : <path d="M15 6l-6 6 6 6" />}</svg>
          <span className="side-label">Collapse</span>
        </button>
      </div>
    </aside>
  );
}
