/* Desktop website: page addresses. Each main screen has its own path, so the browser's back and forward
   buttons, bookmarks and refresh all work. The phone app keeps its screens in state only. */

export type RouteTab = "week" | "history" | "train" | "food" | "exercises" | "progress";
export type RouteView = "tabs" | "plan" | "settings" | "block" | "phase" | "macro-calc" | "weight" | "nutrition" | "photos" | "summary" | "exercise" | "goals";
export type ProgMode = "strength" | "cardio" | "nutrition" | "weight" | "body";

export interface RouteState {
  view: RouteView;
  tab: RouteTab;
  progMode?: ProgMode;
  foodDay?: string;        // only when not today
  exerciseId?: string;     // exercises tab selection, or the exercise view
  workoutId?: string;      // summary view
}

const VIEW_PATH: Partial<Record<RouteView, string>> = {
  plan: "/plan", settings: "/settings", block: "/block", phase: "/phase", "macro-calc": "/macro",
  weight: "/weight", nutrition: "/nutrition", photos: "/photos", goals: "/goals",
};
const PROG: ProgMode[] = ["strength", "cardio", "nutrition", "weight", "body"];
const PROG_SLUG: Record<ProgMode, string> = { strength: "strength", cardio: "cardio", nutrition: "nutrition", weight: "weight", body: "recovery" };

/** The path for a screen, or null for screens that keep the current address (editors, forms, flows). */
export function pathFor(s: RouteState): string | null {
  if (s.view === "summary") return s.workoutId ? `/workouts/${s.workoutId}` : null;
  if (s.view === "exercise") return s.exerciseId ? `/exercises/${s.exerciseId}` : "/exercises";
  if (s.view !== "tabs") return VIEW_PATH[s.view] ?? null;
  switch (s.tab) {
    case "week": return "/";
    case "food": return s.foodDay ? `/food/${s.foodDay}` : "/food";
    case "progress": return `/progress/${PROG_SLUG[s.progMode ?? "strength"]}`;
    case "history": return "/history";
    case "train": return "/programs";
    case "exercises": return s.exerciseId ? `/exercises/${s.exerciseId}` : "/exercises";
  }
}

/** Read a path back into a screen; unknown paths go to the dashboard. */
export function parsePath(path: string): RouteState {
  const [a = "", b] = path.replace(/^\/+|\/+$/g, "").split("/");
  switch (a) {
    case "": case "dashboard": return { view: "tabs", tab: "week" };
    case "food": return { view: "tabs", tab: "food", foodDay: b && /^\d{4}-\d{2}-\d{2}$/.test(b) ? b : undefined };
    case "progress": {
      const m = PROG.find((k) => PROG_SLUG[k] === b);
      return { view: "tabs", tab: "progress", progMode: m ?? "strength" };
    }
    case "history": return { view: "tabs", tab: "history" };
    case "programs": return { view: "tabs", tab: "train" };
    case "exercises": return { view: "tabs", tab: "exercises", exerciseId: b };
    case "workouts": return b ? { view: "summary", tab: "history", workoutId: b } : { view: "tabs", tab: "history" };
  }
  const v = (Object.keys(VIEW_PATH) as RouteView[]).find((k) => VIEW_PATH[k] === `/${a}`);
  if (v) return { view: v, tab: v === "block" ? "train" : v === "phase" || v === "macro-calc" || v === "nutrition" ? "food" : v === "weight" || v === "photos" || v === "goals" ? "progress" : "week" };
  return { view: "tabs", tab: "week" };
}

/** The browser tab's title for a path. */
export function titleFor(path: string): string {
  const [a = "", b] = path.replace(/^\/+|\/+$/g, "").split("/");
  const name: Record<string, string> = {
    "": "Dashboard", food: "Food", progress: "Progress", history: "History", programs: "Programs & templates",
    exercises: "Exercises", workouts: "Workout", plan: "Plan my week", settings: "Settings", block: "Training block",
    phase: "Phase & goal", macro: "Macro calculator", weight: "Weight", nutrition: "Nutrition trends", photos: "Progress photos", goals: "Goals and milestones",
  };
  const sub = a === "progress" && b ? ` · ${b[0].toUpperCase()}${b.slice(1)}` : "";
  return `${name[a] ?? "Dashboard"}${sub} · RLNTLS`;
}
