import type { PlannedCardio } from "./lib/cardioPlan";
import { loadPlannedCardio } from "./lib/cardioPlan";
import { loadDeloads, setLegacyDeloadUntil, useDeloads } from "./lib/deload";
import { startWidgetSync, widgetSettingsChanged } from "./lib/widget";
import { writeWaterToHealth } from "./lib/health";
import { useCallback, useEffect, useRef, useState, useMemo } from "react";
import { useHistoryTrap } from "./lib/backNav";
import { DesktopContext, useDesktopMedia } from "./lib/desktop";
import { parsePath, pathFor, titleFor } from "./lib/deskRoute";
import { cachedQuoteStyle, rememberQuoteStyle } from "./lib/quotes";
import { setWeekStart } from "./lib/dates";
import Sidebar, { NAV_LABEL, type DeskNav } from "./components/Sidebar";
import { useTheme } from "./lib/theme";
import TopBar, { type Crumb, type NewGroup } from "./components/desk/TopBar";
import CommandPalette, { type CmdItem } from "./components/desk/CommandPalette";
import GoalsScreen from "./components/goals/GoalsScreen";
import { DeskRangeContext, inRange, loadDeskRange, saveDeskRange, type DeskRange } from "./lib/deskRange";
import type { Session as AuthSession } from "@supabase/supabase-js";
import { supabase } from "./lib/supabase";
import { loadSessions, loadSettings } from "./lib/data";
import { loadCheckins, loadExercises, loadTemplates, loadWorkouts } from "./lib/strengthData";
import { useRestAlerts } from "./lib/useRestAlerts";
import type { Program } from "./lib/programs";
import { loadPrograms, nextUp } from "./lib/programs";
import ProgramEditor from "./components/ProgramEditor";
import WeekPlanner from "./components/WeekPlanner";
import type { PlannedWorkout } from "./lib/schedule";
import { plannedTemplate } from "./lib/schedule";
import { loadPlanned } from "./lib/schedule";
import type { Checkin } from "./lib/readiness";
import { todaysCheckin } from "./lib/readiness";
import { setIllnessData } from "./lib/illness";
import { loadComebacks, setComebackWorkouts, useComebacks } from "./lib/comeback";
import ReadinessScan from "./components/ReadinessScan";
import type { Session, Settings } from "./lib/types";
import { DEFAULT_SETTINGS } from "./lib/types";
import type { DayActivity } from "./lib/health";
import { healthConnected, healthSupported, lastSync, loadActivity, syncHealth } from "./lib/health";
import type { Exercise, Template, Workout } from "./lib/strength";
import Auth from "./components/Auth";
import Home, { type HeroSession } from "./components/home/Home";
import SessionPreview from "./components/home/SessionPreview";
import History from "./components/History";
import DeskHistory from "./components/DeskHistory";
import Progress, { MODE_KEY as PROGRESS_MODE_KEY, PROGRESS_MODES, type Mode as ProgressMode } from "./components/Progress";
import SettingsView from "./components/SettingsView";
import SessionEditor, { hasDraft as hasCardioDraft } from "./components/SessionEditor";
import TabBar, { type Tab } from "./components/TabBar";
import Train from "./components/Train";
import WorkoutLogger, { hasWorkoutDraft, readWorkoutDraft } from "./components/WorkoutLogger";
import LiveBar from "./components/LiveBar";
import MorningSplash from "./components/MorningSplash";
import { useSplash } from "./lib/quotes";
import ShortcutSheet, { ShortcutIcons } from "./components/ShortcutSheet";
import WeighInSheet from "./components/WeighInSheet";
import AdjustSheet from "./components/home/AdjustSheet";
import MeditationSheet from "./components/MeditationSheet";
import ProgressPhotos from "./components/photos/ProgressPhotos";
import WorkoutSummary from "./components/WorkoutSummary";
import TemplateEditor from "./components/TemplateEditor";
import ExerciseLibrary from "./components/ExerciseLibrary";
import ExerciseDetail from "./components/ExerciseDetail";
import type { Food, NutritionData, Recipe } from "./lib/nutrition";
import { EMPTY_NUTRITION, getKcalFrom, loadNutrition, rederiveNutrition, setKcalFrom, targetFor, todayYmd, ymd } from "./lib/nutrition";
import FoodDay from "./components/food/FoodDay";
import FoodAdd from "./components/food/FoodAdd";
import FoodEditor from "./components/food/FoodEditor";
import RecipeEditor from "./components/food/RecipeEditor";
import TargetsEditor from "./components/food/TargetsEditor";
import PhasePage from "./components/food/PhasePage";
import { BlockAnalysis, BlockForm, BlockLift, BlockTracker } from "./components/BlockPages";
import { loadBlocks, useBlocks } from "./lib/blocks";
import { loadChoices, useChoices } from "./lib/coachChoices";
import { allPhases, loadPhases, usePhases } from "./lib/phases";
import WeightView from "./components/food/Weight";
import NutritionTrends from "./components/food/NutritionTrends";
import MacroCalculator from "./components/food/MacroCalculator";
import TopUpBuilder from "./components/TopUpBuilder";
import EveningScanPage from "./components/evening/EveningScanPage";
import DeskTrain from "./components/desk/DeskTrain";

export type View =
  | { k: "tabs" }
  | { k: "cardio"; session: Session | null }
  | { k: "workout"; workout: Workout | null; template: Template | null }
  | { k: "preview"; hero: HeroSession }
  | { k: "summary"; workoutId: string }
  | { k: "template"; template: Template | null }
  | { k: "exercise"; id: string }
  | { k: "settings" }
  | { k: "readiness"; checkin: Checkin | null; next: "home" | "resume" | { template: Template | null } }
  | { k: "program"; program: Program | null }
  | { k: "plan" }
  | { k: "food-add"; time?: string; preselect?: string | null; start?: "scan" | "quick" | "search" }
  | { k: "food-edit"; food: Food | null; name?: string; barcode?: string; fromAdd?: boolean }
  | { k: "recipe"; recipe: Recipe | null; items?: { food_id: string; grams: number }[] }
  | { k: "targets" }
  | { k: "phase" }
  | { k: "macro-calc" }
  | { k: "topup" }
  | { k: "evening"; day?: string }
  | { k: "block" }
  | { k: "block-lift"; b: string; ex: string }
  | { k: "block-analysis"; b: string }
  | { k: "block-edit"; b: string | null }
  | { k: "nutrition" }
  | { k: "weight" }
  | { k: "goals" }
  | { k: "photos"; add?: boolean };

function initialView(): View {
  const desktop = window.matchMedia?.("(min-width: 1024px)").matches && !(window as unknown as { Capacitor?: unknown }).Capacitor;
  if (hasWorkoutDraft() && !desktop) return { k: "workout", workout: null, template: null };
  if (hasCardioDraft()) return { k: "cardio", session: null };
  return { k: "tabs" };
}

export interface AppData {
  sessions: Session[];
  settings: Settings;
  exercises: Exercise[];
  templates: Template[];
  workouts: Workout[];
  checkins: Checkin[];
  programs: Program[];
  activeProgramId: string | null;
  planned: PlannedWorkout[];
  plannedCardio: PlannedCardio[];
  nutrition: NutritionData;
  activity: DayActivity[]; // daily steps and sleep from Health Connect
}

export default function App() {
  const [auth, setAuth] = useState<AuthSession | null | undefined>(undefined);
  // Deload weeks: the coach, trends and charts read them; re-render when they change
  useDeloads();
  useComebacks();
  const [raw, setData] = useState<AppData>({ sessions: [], settings: DEFAULT_SETTINGS, exercises: [], templates: [], workouts: [], checkins: [], programs: [], activeProgramId: null, planned: [], plannedCardio: [], nutrition: EMPTY_NUTRITION, activity: [] });
  // The weekly planner is shelved unless turned on in Settings: planned days are kept but nothing uses them
  const [plannerOn, setPlannerOnState] = useState(() => { try { return localStorage.getItem("rlntls:planner") === "on"; } catch { return false; } });
  const setPlannerOn = (on: boolean) => { setPlannerOnState(on); try { localStorage.setItem("rlntls:planner", on ? "on" : "off"); } catch { /* private mode */ } };
  const data = useMemo(() => (plannerOn ? raw : { ...raw, planned: [], plannedCardio: [] }), [raw, plannerOn]);
  const [loaded, setLoaded] = useState(false);
  // The morning quote's list: the saved setting once loaded, this device's remembered choice before that.
  // With neither (first run on a device), the screen waits for settings rather than showing the wrong list.
  const quoteStyle = loaded ? data.settings.quote_style : cachedQuoteStyle();
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("week");
  const [view, setView] = useState<View>(initialView);
  const [foodDay, setFoodDay] = useState(todayYmd);
  const [sheet, setSheet] = useState(false);
  const [weighIn, setWeighIn] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [meditate, setMeditate] = useState(false);
  // Desktop keyboard shortcuts (F food, C cardio, W weigh-in); handlers are set on each desktop render
  const deskKeys = useRef<Record<string, () => void>>({});
  const [cmdk, setCmdk] = useState(false);
  useEffect(() => {
    const onK = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && window.matchMedia("(min-width: 1024px)").matches) { e.preventDefault(); setCmdk((o) => !o); }
    };
    document.addEventListener("keydown", onK);
    return () => document.removeEventListener("keydown", onK);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (document.querySelector(".sheet.open, [aria-modal='true'].open, .nw-menu")) return;
      const f = deskKeys.current[e.key.toLowerCase()];
      if (f) { e.preventDefault(); f(); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  const [toast, setToast] = useState<string | null>(null);
  // Desktop: the shared date range in the top bar, and whether the sidebar is collapsed to icons
  const [deskRange, setDeskRangeState] = useState<DeskRange>(loadDeskRange);
  const setDeskRange = useCallback((r: DeskRange) => { setDeskRangeState(r); saveDeskRange(r); }, []);
  const [progMode, setProgModeState] = useState<ProgressMode>(() => { try { return (localStorage.getItem(PROGRESS_MODE_KEY) as ProgressMode) || "strength"; } catch { return "strength"; } });
  const setProgMode = (m: ProgressMode) => { setProgModeState(m); try { localStorage.setItem(PROGRESS_MODE_KEY, m); } catch { /* private mode */ } };
  const [deskPreview, setDeskPreview] = useState<HeroSession | null>(null);
  const [deskExercise, setDeskExercise] = useState<string | null>(null);
  const [sideCollapsed, setSideCollapsed] = useState(() => { try { return localStorage.getItem("rlntls:side-collapsed") === "1"; } catch { return false; } });

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setAuth(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setAuth(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = auth?.user.id;
  useRestAlerts(data.exercises);
  const desktop = useDesktopMedia();
  const theme = useTheme(desktop);

  // Back button: previous screen, then the Week tab, then leave the app
  const stack = useRef<View[]>([]);
  useHistoryTrap(view.k === "tabs" && tab === "week", () => {
    if (view.k !== "tabs") {
      const prev = stack.current.pop();
      setView(prev ?? { k: "tabs" });
    } else if (tab !== "week") {
      setTab("week");
    }
  }, !desktop);

  const refresh = useCallback(async () => {
    try {
      const [sessions, settings, exercises, templates, workouts, checkins, prog, planned, plannedCardio, nutrition, activity] = await Promise.all([
        loadSessions(), loadSettings(), loadExercises(), loadTemplates(), loadWorkouts(), loadCheckins(),
        loadPrograms(), loadPlanned(),
        loadPlannedCardio().catch((e) => { console.warn("loadPlannedCardio failed", e); return []; }),
        loadNutrition().catch((e) => { console.warn("loadNutrition failed", e); return null; }),
        loadActivity().catch((e) => { console.warn("loadActivity failed", e); return null; }),
      ]);
      setWeekStart(settings.week_start);
      setData((d) => ({ sessions, settings, exercises, templates, workouts, checkins, programs: prog.programs, activeProgramId: prog.activeId, planned, plannedCardio, nutrition: nutrition ?? d.nutrition, activity: activity ?? d.activity }));
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Couldn't load your data.");
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (userId) refresh();
    else setLoaded(false);
  }, [userId, refresh]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab, view.k]);

  // While typing on a phone, hide the tab bar and other bars pinned to the bottom: with the keyboard up they'd
  // sit just above it, on top of whatever field you're typing in
  useEffect(() => {
    const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.tagName === "TEXTAREA" || el.isContentEditable || (el.tagName === "INPUT" && !["checkbox", "radio", "button", "submit", "range", "date", "datetime-local", "file"].includes((el as HTMLInputElement).type)));
    const on = (e: FocusEvent) => {
      if (!typing(e.target)) return;
      document.body.classList.add("kb-open");
      // Once the keyboard has opened, make sure the field is visible above it (and not under anything pinned)
      const el = e.target as HTMLElement;
      window.setTimeout(() => {
        if (document.activeElement !== el) return;
        const r = el.getBoundingClientRect(), vh = window.visualViewport?.height ?? window.innerHeight;
        if (r.bottom > vh - 16 || r.top < 0) el.scrollIntoView({ block: "center", behavior: "smooth" });
      }, 320);
    };
    const off = () => window.setTimeout(() => { if (!typing(document.activeElement)) document.body.classList.remove("kb-open"); }, 50);
    document.addEventListener("focusin", on);
    document.addEventListener("focusout", off);
    return () => { document.removeEventListener("focusin", on); document.removeEventListener("focusout", off); document.body.classList.remove("kb-open"); };
  }, []);

  // Health Connect: in the Android app, once connected, pull new steps and sleep on open and when you come back to the app
  const reloadActivity = useCallback(() => loadActivity().then((activity) => setData((d) => ({ ...d, activity }))).catch(() => {}), []);
  useEffect(() => {
    if (!userId || !healthSupported()) return;
    const maybeSync = () => {
      if (document.visibilityState !== "visible" || !healthConnected()) return;
      const last = lastSync();
      if (last && Date.now() - last < 10 * 60000) return;
      syncHealth().then((n) => { if (n) reloadActivity(); }).catch((e) => console.warn("Health Connect sync failed", e));
    };
    maybeSync();
    document.addEventListener("visibilitychange", maybeSync);
    return () => document.removeEventListener("visibilitychange", maybeSync);
  }, [userId, reloadActivity]);

  setLegacyDeloadUntil(data.settings.deload_until);
  useEffect(() => { if (userId) void loadDeloads(true).catch(() => undefined); }, [userId]);
  useEffect(() => { if (userId) void loadComebacks().catch(() => undefined); }, [userId]);
  useEffect(() => { if (userId) void loadPhases().catch(() => undefined); }, [userId]);
  useEffect(() => { if (userId) void loadBlocks().catch(() => undefined); }, [userId]);
  useEffect(() => { if (userId) void loadChoices().catch(() => undefined); }, [userId]);
  useChoices();
  useBlocks();
  // Morning splash: phone only, and never over a workout or cardio session in progress
  const [splash, closeSplash] = useSplash(!!userId && !desktop);
  usePhases();
  // Android water widget: session, queued taps and today's total kept in step with the app
  const settingsRef = useRef(data.settings);
  settingsRef.current = data.settings;
  useEffect(() => {
    if (!userId || !loaded) return;
    startWidgetSync(() => settingsRef.current, () => {
      stack.current = [];
      setTab("week");
      setView({ k: "tabs" });
      window.setTimeout(() => document.getElementById("hydration")?.scrollIntoView({ behavior: "smooth", block: "center" }), 350);
    }, (items) => { for (const i of items) void writeWaterToHealth(i.ml, i.logged_at); });
  }, [userId, loaded]);
  useEffect(() => { if (loaded) widgetSettingsChanged(data.settings); }, [loaded, data.settings]);
  useEffect(() => { if (loaded) rememberQuoteStyle(data.settings.quote_style); }, [loaded, data.settings.quote_style]);
  // Calories from macros or labels: when the saved setting differs from what this device assumed, re-work everything loaded
  useEffect(() => {
    if (!loaded || data.settings.kcal_from === getKcalFrom()) return;
    setKcalFrom(data.settings.kcal_from);
    setData((d) => ({ ...d, nutrition: rederiveNutrition(d.nutrition) }));
  }, [loaded, data.settings.kcal_from]);

  // Desktop website: each main screen has its own address (back/forward, bookmarks, refresh)
  const routeReady = useRef(false);
  const fromPop = useRef(false);
  const applyRoute = (path: string) => {
    const r = parsePath(path);
    stack.current = [];
    setTab(r.tab);
    if (r.progMode) setProgModeState(r.progMode);
    if (r.tab === "food") setFoodDay(r.foodDay ?? todayYmd());
    if (r.tab === "exercises") setDeskExercise(r.exerciseId ?? null);
    setView(r.view === "summary" ? { k: "summary", workoutId: r.workoutId! } : r.view === "tabs" ? { k: "tabs" } : ({ k: r.view } as View));
  };
  useEffect(() => {
    if (!desktop) return;
    applyRoute(location.pathname);
    const onPop = () => { fromPop.current = true; applyRoute(location.pathname); window.setTimeout(() => { fromPop.current = false; }, 120); };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desktop]);
  useEffect(() => {
    if (!desktop) return;
    if (!routeReady.current) { routeReady.current = true; return; } // the first render is the address being read
    const rv = (["tabs", "plan", "settings", "block", "phase", "macro-calc", "weight", "nutrition", "photos", "summary", "exercise", "goals"] as const).find((k) => k === view.k);
    const path = rv ? pathFor({
      view: rv, tab, progMode,
      foodDay: foodDay !== todayYmd() ? foodDay : undefined,
      exerciseId: view.k === "exercise" ? view.id : tab === "exercises" ? deskExercise ?? undefined : undefined,
      workoutId: view.k === "summary" ? view.workoutId : undefined,
    }) : null;
    if (path && path !== location.pathname) {
      if (fromPop.current) history.replaceState(null, "", path);
      else history.pushState(null, "", path);
    }
    fromPop.current = false;
    document.title = titleFor(location.pathname);
  }, [desktop, view, tab, progMode, foodDay, deskExercise]);

  if (auth === undefined) return <div className="center-load">Loading…</div>;
  if (!auth) return <Auth />;

  // Steps in a flow (scan → workout → summary) aren't screens to go back to
  const TRANSIENT = new Set<View["k"]>(["readiness", "workout"]);
  const go = (v: View) => {
    if (view.k !== "tabs" && !TRANSIENT.has(view.k)) stack.current.push(view);
    setView(v);
  };
  const home = (t?: Tab) => {
    stack.current = [];
    if (t) setTab(t);
    setView({ k: "tabs" });
  };
  const { sessions, settings, exercises, templates, workouts, checkins } = data;
  setIllnessData(checkins, workouts); // sick days: what they do to today's session, and which sessions the coach ignores
  setComebackWorkouts(workouts); // easing back in: which comeback session is next
  const today = todaysCheckin(checkins);
  // Starting a workout: scan first if there's no scan today
  const startWorkout = (base: Template | null) => {
    if (desktop) return; // live recording is phone-only
    // A planned workout uses that week's set adjustments, if you made any when planning
    const template = base ? plannedTemplate(base, data.planned) : null;
    go(today ? { k: "workout", workout: null, template } : { k: "readiness", checkin: null, next: { template } });
  };

  const setNutri = (f: (n: NutritionData) => NutritionData) => setData((d) => ({ ...d, nutrition: f(d.nutrition) }));
  // Leave a sub-screen for the one underneath it (or `to` in its place)
  const back = (to?: View) => {
    const prev = stack.current.pop();
    setView(to ?? prev ?? { k: "tabs" });
  };


  let body;
  if (!loaded) {
    body = <div className="center-load">Loading…</div>;
  } else if (view.k === "cardio") {
    body = (
      <SessionEditor
        session={view.session}
        allSessions={sessions}
        settings={settings}
        onClose={() => home()}
        onSaved={async () => { home("week"); await refresh(); }}
        onDeleted={async () => { home(); await refresh(); }}
      />
    );
  } else if (view.k === "workout") {
    body = (
      <WorkoutLogger
        workout={view.workout}
        template={view.template}
        data={data}
        onClose={() => home()}
        onCreatedExercise={refresh}
        checkin={view.workout ? null : today}
        onScan={() => go({ k: "readiness", checkin: null, next: "resume" })}
        onSaved={async (id, isNew) => {
          await refresh();
          if (isNew) go({ k: "summary", workoutId: id });
          else home("history");
        }}
        onDeleted={async () => { home("history"); await refresh(); }}
      />
    );
  } else if (view.k === "preview") {
    body = <SessionPreview data={data} hero={view.hero} onStart={startWorkout} onClose={() => back()} onCreatedExercise={refresh} />;
  } else if (view.k === "readiness") {
    const next = view.next;
    const proceed = () => {
      if (next === "home") home();
      else if (next === "resume") go({ k: "workout", workout: null, template: null });
      else go({ k: "workout", workout: null, template: next.template });
    };
    const existing = view.checkin ?? (next === "home" ? null : today);
    body = (
      <ReadinessScan
        existing={existing}
        checkins={checkins}
        hcSleep={data.activity.find((a) => a.day === (existing ? ymd(new Date(existing.checked_at)) : todayYmd())) ?? null}
        dayTarget={targetFor(data.nutrition.targets, existing ? ymd(new Date(existing.checked_at)) : todayYmd())?.kcal ?? null}
        dayWeight={data.nutrition.weights.find((x) => x.measured_on === (existing ? ymd(new Date(existing.checked_at)) : todayYmd()))?.weight_kg ?? null}
        saveLabel={next === "home" ? "Save scan" : next === "resume" ? "Save and back to workout" : `Save and start ${next.template?.name ?? "workout"}`}
        onSaved={async (c) => {
          setData((d) => ({ ...d, checkins: [c, ...d.checkins.filter((x) => x.id !== c.id)].sort((a, b) => b.checked_at.localeCompare(a.checked_at)) }));
          proceed();
          refresh();
        }}
        onSkip={next === "home" ? undefined : () => (next === "resume" ? go({ k: "workout", workout: null, template: null }) : go({ k: "workout", workout: null, template: next.template }))}
        onCancel={() => (next === "resume" ? go({ k: "workout", workout: null, template: null }) : home())}
        onDeleted={async () => { home(); await refresh(); }}
      />
    );
  } else if (view.k === "plan") {
    // The planner always sees what's saved (even with the planner shelved), and saving a plan switches it on
    body = <WeekPlanner data={{ ...data, planned: raw.planned, plannedCardio: raw.plannedCardio }} onClose={() => home()} onSaved={async () => { setPlannerOn(true); await refresh(); home("week"); }} onRefresh={refresh} />;
  } else if (view.k === "program") {
    body = <ProgramEditor program={view.program} data={data} onClose={() => home("train")} onSaved={async () => { await refresh(); home("train"); }} />;
  } else if (view.k === "summary") {
    body = <WorkoutSummary workoutId={view.workoutId} data={data} onDone={() => home("week")} onEdit={(w) => go({ k: "workout", workout: w, template: null })} />;
  } else if (view.k === "template") {
    body = (
      <TemplateEditor
        template={view.template}
        data={data}
        onClose={() => home("train")}
        onSaved={async () => { await refresh(); home("train"); }}
        onCreatedExercise={refresh}
      />
    );
  } else if (view.k === "exercise") {
    body = (
      <ExerciseDetail
        exerciseId={view.id}
        data={data}
        onBack={() => home()}
        onChanged={refresh}
        onOpenWorkout={(w) => go({ k: "summary", workoutId: w.id })}
      />
    );
  } else if (view.k === "food-add") {
    body = (
      <FoodAdd
        key={`${foodDay}-${view.preselect ?? ""}`}
        nutri={data.nutrition}
        day={foodDay}
        time={view.time}
        preselect={view.preselect}
        start={view.start}
        setNutri={setNutri}
        onDone={() => home("food")}
        onNewFood={(name, barcode) => go({ k: "food-edit", food: null, name, barcode, fromAdd: true })}
        onEditFood={(f) => go({ k: "food-edit", food: f, fromAdd: true })}
        onNewRecipe={() => go({ k: "recipe", recipe: null })}
        onEditRecipe={(r) => go({ k: "recipe", recipe: r })}
      />
    );
  } else if (view.k === "food-edit") {
    const fromAdd = view.fromAdd;
    body = (
      <FoodEditor
        food={view.food}
        initialName={view.name}
        initialBarcode={view.barcode}
        setNutri={setNutri}
        onClose={() => back()}
        onSaved={(f) => back(fromAdd ? { k: "food-add", preselect: f.id } : undefined)}
      />
    );
  } else if (view.k === "recipe") {
    body = <RecipeEditor key={view.recipe?.id ?? "new"} recipe={view.recipe} initialItems={view.items} nutri={data.nutrition} setNutri={setNutri} onClose={() => back()} onSaved={() => back()} />;
  } else if (view.k === "nutrition") {
    body = (
      <>
        <div className="editor-bar">
          <div><h1>Nutrition trends</h1><p className="muted small">Daily averages, against your targets</p></div>
          <button className="btn ghost" onClick={() => back()}>Done</button>
        </div>
        <NutritionTrends nutri={data.nutrition} onOpenDay={(d) => { setFoodDay(d); home("food"); }} />
      </>
    );
  } else if (view.k === "block") {
    body = <BlockTracker data={data} onClose={() => back()} onLift={(b, ex) => go({ k: "block-lift", b, ex })} onAnalysis={(b) => go({ k: "block-analysis", b })} onEdit={(b) => go({ k: "block-edit", b })} />;
  } else if (view.k === "block-lift") {
    body = <BlockLift data={data} blockId={view.b} exerciseId={view.ex} onBack={() => back()} />;
  } else if (view.k === "block-analysis") {
    body = <BlockAnalysis data={data} blockId={view.b} onBack={() => back()} />;
  } else if (view.k === "block-edit") {
    body = <BlockForm data={data} blockId={view.b} onDone={() => back()} onSaved={(id) => { back(); if (!view.b) go({ k: "block-analysis", b: id }); }} />;
  } else if (view.k === "evening") {
    body = <EveningScanPage day={view.day} onClose={() => back()} onSaved={() => { back(); setToast(view.day && view.day < todayYmd() ? "Last night\u2019s scan saved. Thanks for catching up." : "Evening scan saved. Rest well."); window.setTimeout(() => setToast(null), 2500); }} />;
  } else if (view.k === "topup") {
    body = <TopUpBuilder data={data} onClose={() => back()} onCreatedExercise={refresh}
      onSaved={async (t, start) => { await refresh(); if (start) { stack.current = []; setView({ k: "preview", hero: { template: t, date: todayYmd(), label: "Top-up", sub: null } }); } else back(); }} />;
  } else if (view.k === "macro-calc") {
    body = <MacroCalculator nutri={data.nutrition} activity={data.activity} onClose={() => back()} />;
  } else if (view.k === "phase") {
    body = <PhasePage nutri={data.nutrition} setNutri={setNutri} onClose={() => back()} onMacros={() => go({ k: "targets" })} />;
  } else if (view.k === "targets") {
    body = <TargetsEditor nutri={data.nutrition} setNutri={setNutri} onClose={() => back()} />;
  } else if (view.k === "photos") {
    body = <ProgressPhotos key={view.add ? "add" : "list"} weights={data.nutrition.weights} startAdd={view.add} onBack={() => back()} onToast={(t) => { setToast(t); window.setTimeout(() => setToast(null), 2500); }} />;
  } else if (view.k === "goals") {
    body = <GoalsScreen data={data} desktop={desktop} />;
  } else if (view.k === "weight") {
    body = <WeightView nutri={data.nutrition} checkins={checkins} setNutri={setNutri} onClose={() => back()} onPhase={() => go({ k: "phase" })} onBurn={() => { go({ k: "nutrition" }); window.setTimeout(() => document.getElementById("energy")?.scrollIntoView({ behavior: "smooth", block: "start" }), 200); }} />;
  } else if (view.k === "settings") {
    body = (
      <SettingsView
        settings={settings}
        sessions={sessions}
        workouts={workouts}
        exercises={exercises}
        email={auth.user.email ?? ""}
        onSaved={(s) => { setWeekStart(s.week_start); setData((d) => ({ ...d, settings: s })); }}
        onBack={() => home()}
        activity={data.activity}
        onSynced={reloadActivity}
        plannerOn={plannerOn}
        onPlanner={setPlannerOn}
      />
    );
  } else if (tab === "week") {
    body = (
      <Home onGoals={() => go({ k: "goals" })}
        data={data}
        planner={plannerOn}
        onPreview={(h) => (desktop ? setDeskPreview((cur) => (cur && cur.template.id === h.template.id && cur.date === h.date ? null : h)) : go({ k: "preview", hero: h }))}
        onOpenWorkout={(w) => go({ k: "summary", workoutId: w.id })}
        onPlan={() => go({ k: "plan" })}
        goSettings={() => go({ k: "settings" })}
        onScan={(c) => go({ k: "readiness", checkin: c, next: "home" })}
        onSteps={() => { setProgMode("body"); home("progress"); }}
        onWeight={() => go({ k: "weight" })}
        onCardio={() => { setProgMode("cardio"); home("progress"); }}
        onEvening={(day?: string) => go({ k: "evening", day })}
        onFood={() => home("food")}
        onProgress={(m) => { setProgMode(m); home("progress"); }}
        onOpenSession={(s) => go({ k: "cardio", session: s })}
        side={desktop && deskPreview ? (
          <div className="panel detail-panel home-preview">
            <SessionPreview key={`${deskPreview.template.id}-${deskPreview.date}`} data={data} hero={deskPreview} onStart={startWorkout} onClose={() => setDeskPreview(null)} onCreatedExercise={refresh} />
          </div>
        ) : null}
      />
    );
  } else if (tab === "history") {
    body = (
      desktop ? (
        <DeskHistory
          data={data}
          inView={(iso) => inRange(deskRange, iso)}
          onOpenSession={(s) => go({ k: "cardio", session: s })}
          onOpenWorkout={(w) => go({ k: "summary", workoutId: w.id })}
          onTrain={() => home("train")}
        />
      ) : (
      <History
        data={desktop ? { ...data, sessions: data.sessions.filter((x) => inRange(deskRange, x.performed_at)), workouts: data.workouts.filter((x) => inRange(deskRange, x.started_at)) } : data}
        onOpenSession={(s) => go({ k: "cardio", session: s })}
        onOpenWorkout={(w) => go({ k: "summary", workoutId: w.id })}
        onTrain={() => home("train")}
      />
      )
    );
  } else if (tab === "train" && desktop) {
    body = <DeskTrain data={data} onChanged={refresh} onOpenExercise={(id) => { setDeskExercise(id); home("exercises"); }} onPlan={() => go({ k: "plan" })} onBlock={() => go({ k: "block" })} onTopUp={() => go({ k: "topup" })} />;
  } else if (tab === "train") {
    body = (
      <Train
        data={data}
        onLogCardio={() => go({ k: "cardio", session: null })}
        onStart={startWorkout}
        onResume={() => go({ k: "workout", workout: null, template: null })}
        onEditTemplate={(t) => go({ k: "template", template: t })}
        onChanged={refresh}
        onOpenExercise={(id) => go({ k: "exercise", id })}
        onEditProgram={(p) => go({ k: "program", program: p })}
        onPlan={() => go({ k: "plan" })}
        onBlock={() => go({ k: "block" })}
        onTopUp={() => go({ k: "topup" })}
        onExercises={() => home("exercises")}
      />
    );
  } else if (tab === "food") {
    body = (
      <FoodDay
        nutri={data.nutrition}
        day={foodDay}
        setDay={setFoodDay}
        setNutri={setNutri}
        onAdd={(time, start) => go({ k: "food-add", time, start })}
        onTargets={() => go({ k: allPhases().length ? "phase" : "targets" })}
        onMakeRecipe={(items) => go({ k: "recipe", recipe: null, items })}
        onTrends={() => go({ k: "nutrition" })}
        addPanel={desktop ? (time, setTime) => (
          <FoodAdd
            key={foodDay}
            docked={{ time, setTime }}
            nutri={data.nutrition}
            day={foodDay}
            setNutri={setNutri}
            onDone={() => {}}
            onNewFood={(name, barcode) => go({ k: "food-edit", food: null, name, barcode })}
            onEditFood={(f) => go({ k: "food-edit", food: f })}
            onNewRecipe={() => go({ k: "recipe", recipe: null })}
            onEditRecipe={(r) => go({ k: "recipe", recipe: r })}
          />
        ) : undefined}
      />
    );
  } else if (tab === "exercises" && desktop) {
    // Laptop: the library on the left, the selected exercise on the right
    body = (
      <div className="split">
        <aside className="split-list"><ExerciseLibrary data={data} selected={deskExercise} onOpen={setDeskExercise} onChanged={refresh} /></aside>
        <div className="split-detail">
          {deskExercise && exercises.some((e) => e.id === deskExercise)
            ? <div className="panel detail-panel"><ExerciseDetail key={deskExercise} exerciseId={deskExercise} data={data} onBack={() => setDeskExercise(null)} onChanged={refresh} onOpenWorkout={(w) => go({ k: "summary", workoutId: w.id })} /></div>
            : <div className="panel split-empty"><p>Pick an exercise to see its progression, best lifts and recent sessions.</p></div>}
        </div>
      </div>
    );
  } else if (tab === "exercises") {
    body = <ExerciseLibrary data={data} onOpen={(id) => go({ k: "exercise", id })} onChanged={refresh} />;
  } else {
    body = <Progress data={data} mode={desktop ? progMode : undefined} onChanged={refresh} onOpenWorkout={(w) => go({ k: "summary", workoutId: w.id })} onLog={() => home("train")} onOpenExercise={(id) => go({ k: "exercise", id })} onOpenCheckin={(c) => go({ k: "readiness", checkin: c, next: "home" })} onOpenFoodDay={(d) => { setFoodDay(d); home("food"); }} setNutri={setNutri} onPhotos={(add) => go({ k: "photos", add })} />;
  }

  const FOOD_VIEWS = new Set<View["k"]>(["food-add", "food-edit", "recipe", "targets", "phase", "macro-calc", "weight", "nutrition"]);
  const activeTab: Tab = view.k === "tabs" ? (tab === "exercises" && !desktop ? "train" : tab) : FOOD_VIEWS.has(view.k) ? "food" : view.k === "exercise" && !desktop ? "train" : view.k === "cardio" || view.k === "workout" || view.k === "template" || view.k === "program" || view.k === "plan" || (view.k === "readiness" && view.next !== "home") ? "train" : view.k === "exercise" ? "exercises" : tab;
  const liveBar = (desk: boolean) => (
    <LiveBar desktop={desk} inWorkout={view.k === "workout"} inCardio={view.k === "cardio"}
      onWorkout={() => go({ k: "workout", workout: null, template: null })} onCardio={() => go({ k: "cardio", session: null })} />
  );

  const banner = loadError && (
    <div className="banner">
      <p>{loadError}</p>
      <button className="link small" onClick={refresh}>Try again</button>
    </div>
  );

  if (desktop) {
    const deskActive: DeskNav = view.k === "plan" ? "plan" : view.k === "settings" ? "settings"
      : view.k === "block" || view.k === "block-lift" || view.k === "block-analysis" || view.k === "block-edit" ? "block"
        : view.k === "phase" ? "phase" : view.k === "macro-calc" ? "macro" : view.k === "weight" ? "weight" : view.k === "goals" ? "goals" : activeTab;
    const onNav = (n: DeskNav) => {
      const top = (v: View) => { stack.current = []; setView(v); };
      if (n === "plan") top({ k: "plan" });
      else if (n === "settings") top({ k: "settings" });
      else if (n === "block") { setTab("train"); top({ k: "block" }); }
      else if (n === "phase") { setTab("food"); top({ k: "phase" }); }
      else if (n === "macro") { setTab("food"); top({ k: "macro-calc" }); }
      else if (n === "weight") { setTab("progress"); top({ k: "weight" }); }
      else if (n === "goals") { setTab("progress"); top({ k: "goals" }); }
      else home(n);
    };
    const logFoodDesk = () => { setFoodDay(todayYmd()); stack.current = []; setView({ k: "food-add" }); };
    const todayScan = todaysCheckin(checkins);
    const newMenu: NewGroup[] = [
      { title: "Log", items: [
        { label: "Food", kbd: "F", onClick: logFoodDesk },
        { label: "Cardio", kbd: "C", onClick: () => go({ k: "cardio", session: null }) },
        { label: "Weigh-in", kbd: "W", onClick: () => setWeighIn(true) },
        { label: "Body fat reading", onClick: () => { onNav("weight"); window.setTimeout(() => { const el = document.querySelector<HTMLElement>(".bf-section"); el?.scrollIntoView({ behavior: "smooth", block: "center" }); el?.querySelector<HTMLInputElement>("input.input")?.focus({ preventScroll: true }); }, 250); } },
        { label: todayScan ? "Readiness scan (done today)" : "Readiness scan", onClick: () => go({ k: "readiness", checkin: todayScan ?? null, next: "home" }) },
        { label: "Meditation", onClick: () => setMeditate(true) },
      ] },
      { title: "Plan and adjust", items: [
        { label: "Adjust training", onClick: () => setAdjustOpen(true) },
        { label: "Goals and milestones", onClick: () => onNav("goals") },
        { label: "Phase & goal", onClick: () => onNav("phase") },
        { label: "Macro calculator", onClick: () => onNav("macro") },
        { label: "Training block", onClick: () => onNav("block") },
        ...(plannerOn ? [{ label: "Plan my week", onClick: () => onNav("plan") }] : []),
      ] },
      { title: "Phone only", items: [{ label: "Start a workout", note: "record it on your phone" }] },
    ];
    deskKeys.current = { f: logFoodDesk, c: () => go({ k: "cardio", session: null }), w: () => setWeighIn(true), "/": () => { const el = document.querySelector<HTMLInputElement>(".food-dock-add input[type=search]"); if (el) el.focus(); else logFoodDesk(); } };
    // Ctrl+K: every page, the quick actions, exercises, templates and workouts
    const cmdItems: CmdItem[] = [
      ...(["week", "food", "progress", "goals", "history", "train", "exercises", "block", "phase", "macro", "weight", "settings", ...(plannerOn ? ["plan"] : [])] as DeskNav[])
        .map((n) => ({ id: `nav-${n}`, group: "Pages", label: NAV_LABEL[n], run: () => onNav(n) })),
      ...PROGRESS_MODES.map((m) => ({ id: `prog-${m.id}`, group: "Pages", label: `Progress · ${m.label}`, keywords: "charts", run: () => { setProgMode(m.id); home("progress"); } })),
      { id: "nav-nutrition", group: "Pages", label: "Nutrition trends", keywords: "food averages", run: () => { setTab("food"); stack.current = []; setView({ k: "nutrition" }); } },
      { id: "nav-photos", group: "Pages", label: "Progress photos", run: () => { setTab("progress"); stack.current = []; setView({ k: "photos" }); } },
      ...newMenu.flatMap((g) => g.items.filter((x) => x.onClick).map((x) => ({ id: `act-${x.label}`, group: "Actions", label: x.label.startsWith("Readiness") || x.label === "Meditation" || x.label.startsWith("Body fat") ? x.label : g.title === "Log" ? `Log ${x.label.toLowerCase()}` : x.label, hint: x.kbd, run: x.onClick! }))),
      ...exercises.map((e) => ({ id: `ex-${e.id}`, group: "Exercises", label: e.name, run: () => { setDeskExercise(e.id); home("exercises"); } })),
      ...templates.map((t) => ({ id: `tpl-${t.id}`, group: "Templates", label: t.name, keywords: "template edit", run: () => go({ k: "template", template: t }) })),
      ...[...workouts].sort((a, b) => b.started_at.localeCompare(a.started_at)).slice(0, 200).map((w) => {
        const d = new Date(w.started_at);
        return { id: `w-${w.id}`, group: "Workouts", label: `${w.name} · ${d.toLocaleDateString("en-IE", { weekday: "short", day: "numeric", month: "short", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" })}`, keywords: d.toLocaleDateString("en-IE", { month: "long" }), run: () => go({ k: "summary", workoutId: w.id }) };
      }),
    ];
    // Editors and forms read best at a comfortable width; overview pages use the full width
    const narrow = ["cardio", "template", "program", "readiness", "workout", "food-edit", "recipe", "targets", "block-edit", "block-lift", "block-analysis", "block"].includes(view.k);
    const SECTION = NAV_LABEL;
    const sub: string | null = (() => {
      switch (view.k) {
        case "cardio": return view.session ? "Edit cardio" : "Log cardio";
        case "summary": return workouts.find((w) => w.id === view.workoutId)?.name ?? "Workout";
        case "template": return view.template ? view.template.name : "New template";
        case "program": return view.program ? view.program.name : "New program";
        case "exercise": return exercises.find((e) => e.id === view.id)?.name ?? "Exercise";
        case "readiness": return "Readiness scan";
        case "food-add": return "Log food";
        case "food-edit": return view.food ? "Edit food" : "New food";
        case "recipe": return view.recipe ? "Edit recipe" : "New recipe";
        case "targets": return "Targets";
        case "phase": return "Phase";
        case "macro-calc": return "Macro calculator";
        case "topup": return "Top-up workout";
        case "evening": return "Evening scan";
        case "block": case "block-lift": case "block-analysis": case "block-edit": return "Training block";
        case "nutrition": return "Nutrition trends";
        case "weight": return "Weight";
        case "photos": return "Progress photos";
        case "workout": return "Workout";
        case "preview": return view.hero.template.name;
        default: return null;
      }
    })();
    const sectionTop = (deskActive === "phase" && view.k === "phase") || (deskActive === "macro" && view.k === "macro-calc") || (deskActive === "weight" && view.k === "weight") || (deskActive === "goals" && view.k === "goals") || (deskActive === "block" && view.k === "block");
    const crumbs: Crumb[] = [{ label: SECTION[deskActive], onClick: () => onNav(deskActive) }, ...(sub && !sectionTop ? [{ label: sub }] : [])];
    // Screens whose charts and lists follow the top bar's date range
    const onProgress = view.k === "tabs" && tab === "progress";
    const showRange = onProgress || (view.k === "tabs" && tab === "history") || view.k === "nutrition" || view.k === "weight";
    const tabs = onProgress ? {
      items: [...PROGRESS_MODES, { id: "photos", label: "Photos" }],
      active: progMode as string,
      onPick: (id: string) => (id === "photos" ? go({ k: "photos" }) : setProgMode(id as ProgressMode)),
    } : undefined;
    return (
      <DesktopContext.Provider value={true}>
        <DeskRangeContext.Provider value={{ range: deskRange, setRange: setDeskRange }}>
          <div className={`desk-shell${sideCollapsed ? " side-collapsed" : ""}`}>
            <Sidebar active={deskActive} onNav={onNav} email={auth.user.email ?? ""} collapsed={sideCollapsed} hidePlan={!plannerOn} theme={theme}
              onToggle={() => setSideCollapsed((c) => { try { localStorage.setItem("rlntls:side-collapsed", c ? "0" : "1"); } catch { /* private mode */ } return !c; })} />
            <div className="desk-main">
              <TopBar crumbs={crumbs} showRange={showRange} tabs={tabs} menu={newMenu} onSearch={() => setCmdk(true)} />
              <main className={`app desk${narrow ? " narrow" : ""}`}>
                {liveBar(true)}
                {banner}
                {body}
              </main>
            </div>
            <div className="desk-modal">
              <AdjustSheet open={adjustOpen} onClose={() => setAdjustOpen(false)} workouts={data.workouts} plannerOn={plannerOn} />
              <WeighInSheet open={weighIn} onClose={() => setWeighIn(false)} nutri={data.nutrition} setNutri={setNutri}
                onSaved={(t) => { setToast(t); window.setTimeout(() => setToast(null), 2500); }} />
              <MeditationSheet open={meditate} onClose={() => setMeditate(false)}
                onSaved={(t) => { setToast(t); window.setTimeout(() => setToast(null), 2500); }} />
            </div>
            <CommandPalette open={cmdk} onClose={() => setCmdk(false)} items={cmdItems} />
            {splash && quoteStyle && <MorningSplash style={quoteStyle} onDone={closeSplash} />}
            {toast && <div className="toast" role="status">{toast}</div>}
          </div>
        </DeskRangeContext.Provider>
      </DesktopContext.Provider>
    );
  }

  // The + opens shortcuts: start training, log food, weigh in and so on
  const draft = readWorkoutDraft();
  const up = draft ? null : nextUp(data);
  const logFood = (start?: "scan" | "quick") => { setFoodDay(todayYmd()); stack.current = []; setView({ k: "food-add", start }); setTab("food"); };
  const quick = [
    {
      title: "Training",
      items: [
        draft
          ? { key: "workout", label: "Resume workout", sub: draft.name, icon: ShortcutIcons.workout, onClick: () => go({ k: "workout", workout: null, template: null }) }
          : { key: "workout", label: "Start workout", sub: up?.template.name ?? "Empty workout", icon: ShortcutIcons.workout, onClick: () => startWorkout(up?.template ?? null) },
        { key: "cardio", label: "Log cardio", icon: ShortcutIcons.cardio, onClick: () => go({ k: "cardio", session: null }) },
        { key: "scan", label: "Readiness", sub: today ? "Done today" : undefined, icon: ShortcutIcons.readiness, onClick: () => go({ k: "readiness", checkin: today ?? null, next: "home" }) },
        { key: "meditation", label: "Meditation", icon: ShortcutIcons.meditation, onClick: () => setMeditate(true) },
      ],
    },
    {
      title: "Food and body",
      items: [
        { key: "food", label: "Log food", icon: ShortcutIcons.food, onClick: () => logFood() },
        { key: "barcode", label: "Barcode", icon: ShortcutIcons.barcode, onClick: () => logFood("scan") },
        { key: "quick", label: "Quick add", icon: ShortcutIcons.quick, onClick: () => logFood("quick") },
        { key: "weight", label: "Weigh in", icon: ShortcutIcons.weight, onClick: () => setWeighIn(true) },
      ],
    },
  ];
  const links = [
    { key: "goals", label: "Goals and milestones", icon: ShortcutIcons.goals, onClick: () => { setTab("progress"); go({ k: "goals" }); } },
    { key: "adjust", label: "Adjust training", icon: ShortcutIcons.adjust, onClick: () => setAdjustOpen(true) },
    { key: "block", label: "Training block", icon: ShortcutIcons.block, onClick: () => { setTab("train"); go({ k: "block" }); } },
    { key: "phase", label: "Phase and goal", icon: ShortcutIcons.phase, onClick: () => { setTab("food"); go({ k: "phase" }); } },
    { key: "macros", label: "Macro calculator", icon: ShortcutIcons.macros, onClick: () => { setTab("food"); go({ k: "macro-calc" }); } },
    { key: "train", label: "Programs and templates", icon: ShortcutIcons.programs, onClick: () => home("train") },
    ...(plannerOn ? [{ key: "plan", label: "Plan my week", icon: ShortcutIcons.plan, onClick: () => go({ k: "plan" }) }] : []),
    { key: "trends", label: "Nutrition trends", icon: ShortcutIcons.trends, onClick: () => { setTab("food"); go({ k: "nutrition" }); } },
    { key: "library", label: "Exercise library", icon: ShortcutIcons.library, onClick: () => home("exercises") },
  ];

  return (
    <>
      <main className="app">
        {banner}
        {body}
      </main>
      {liveBar(false)}
      <TabBar tab={activeTab} plusOpen={sheet} onTab={(t) => (t === "train" ? setSheet((o) => !o) : home(t))} />
      <ShortcutSheet open={sheet} onClose={() => setSheet(false)} quick={quick} links={links} />
      <AdjustSheet open={adjustOpen} onClose={() => setAdjustOpen(false)} workouts={data.workouts} plannerOn={plannerOn} />
      <WeighInSheet open={weighIn} onClose={() => setWeighIn(false)} nutri={data.nutrition} setNutri={setNutri}
        onSaved={(t) => { setToast(t); window.setTimeout(() => setToast(null), 2500); }} />
      <MeditationSheet open={meditate} onClose={() => setMeditate(false)}
        onSaved={(t) => { setToast(t); window.setTimeout(() => setToast(null), 2500); }} />
      {toast && <div className="toast" role="status">{toast}</div>}
      {splash && quoteStyle && view.k !== "workout" && view.k !== "cardio" && <MorningSplash style={quoteStyle} onDone={closeSplash} />}
    </>
  );
}
