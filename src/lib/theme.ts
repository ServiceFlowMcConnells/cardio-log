// Light/dark on a laptop: follows the system until you flip the sidebar toggle, which then sticks (this browser
// only). Phones always follow the system setting. The choice is a data-theme attribute on <html>; index.html sets
// it before the app loads so there's no flash.
import { useEffect, useState } from "react";

export type Theme = "light" | "dark";
const KEY = "rlntls:theme";
const DARK = "(prefers-color-scheme: dark)";

const stored = (): Theme | null => { try { const v = localStorage.getItem(KEY); return v === "light" || v === "dark" ? v : null; } catch { return null; } };
const systemDark = () => typeof window !== "undefined" && window.matchMedia?.(DARK).matches === true;

/** Effective theme and a setter, on desktop. On a phone it clears any override and reports the system theme. */
export function useTheme(desktop: boolean): { theme: Theme; overridden: boolean; set: (t: Theme | null) => void } {
  const [choice, setChoice] = useState<Theme | null>(stored);
  const [sys, setSys] = useState<boolean>(systemDark);
  useEffect(() => {
    const mq = window.matchMedia?.(DARK);
    if (!mq) return;
    const on = () => setSys(mq.matches);
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  useEffect(() => {
    const root = document.documentElement;
    if (desktop && choice) root.setAttribute("data-theme", choice); else root.removeAttribute("data-theme");
  }, [desktop, choice]);
  const set = (t: Theme | null) => {
    setChoice(t);
    try { if (t) localStorage.setItem(KEY, t); else localStorage.removeItem(KEY); } catch { /* private mode */ }
  };
  const active = desktop && choice ? choice : sys ? "dark" : "light";
  return { theme: active, overridden: desktop && choice != null, set };
}
