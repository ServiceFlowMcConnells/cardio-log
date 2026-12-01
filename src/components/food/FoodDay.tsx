import { useEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import type { Food, LogEntry, NewEntry, NutritionData } from "../../lib/nutrition";
import { UNIT_LABEL, addDays, addEntries, convertAmount, copyOf, deleteEntries, deleteEntry, fromYmd, hourOf, hourTime, ingredientsFrom, isTime, macrosFor, moveEntries, nowHour, perServing, scaleMacros, sumMacros, targetFor, todayYmd, updateEntry } from "../../lib/nutrition";
import { HourPicker, MacroInputs, MacroLine, MacroSub, fmtG, fmtKcal, formKcal, macroForm, num, type MacroForm } from "./bits";
import { DayCalendar, MacroBar, MacroHero } from "./DayHeader";
import { DateField } from "./Pickers";
import { UnitPicker, amountLabel } from "./AmountPanel";
import { useDesktop } from "../../lib/desktop";

interface Props {
  nutri: NutritionData;
  day: string;
  setDay: (d: string) => void;
  setNutri: (f: (n: NutritionData) => NutritionData) => void;
  onAdd: (time?: string, start?: "search" | "scan") => void;
  onTargets: () => void;
  onMakeRecipe: (items: { food_id: string; grams: number }[]) => void;
  onTrends: () => void;
  /** Laptop: the add-food panel docked beside the day, logging at the given time. */
  addPanel?: (time: string, setTime: (t: string) => void) => ReactNode;
}

function dayTitle(d: string) {
  const t = todayYmd();
  if (d === t) return "Today";
  if (d === addDays(t, -1)) return "Yesterday";
  if (d === addDays(t, 1)) return "Tomorrow";
  return fromYmd(d).toLocaleDateString("en-IE", { weekday: "long", day: "numeric", month: "short" });
}

/** Display names for a meal by its time (labels only; nothing is stored). */

const amountText = (e: LogEntry, foods: Food[]) => (e.kind === "quick" ? (e.amount !== 1 ? `${fmtG(e.amount)} portion${e.amount === 1 ? "" : "s"} · quick add` : "quick add") : e.kind === "import" ? "imported day total" : e.kind === "food" ? amountLabel(foods.find((f) => f.id === e.food_id) ?? null, e.amount, e.unit) : e.unit !== "serving" ? `${fmtG(e.amount)} ${UNIT_LABEL[e.unit]}` : `${fmtG(e.amount)} serving${e.amount === 1 ? "" : "s"}`);

function PencilIcon() {
  return <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor"><path d="M4 17.2V20h2.8l8.3-8.3-2.8-2.8L4 17.2zm13.7-7.6a1 1 0 0 0 0-1.4l-1.9-1.9a1 1 0 0 0-1.4 0l-1.5 1.5 2.8 2.8 2-1z" /></svg>;
}
function BinIcon() {
  return <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg>;
}
function Check({ on }: { on: boolean }) {
  return (
    <span className={`sel-dot${on ? " on" : ""}`} aria-hidden="true">
      {on && <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
    </span>
  );
}

/** "Search for a food" with a barcode button, like MacroFactor: opens Log food searching, or scanning. */
function SearchBar({ onAdd, docked }: { onAdd: Props["onAdd"]; docked: boolean }) {
  return (
    <div className={`food-searchbar${docked ? " docked" : ""}`}>
      <button className="fsb-main" onClick={() => onAdd(undefined, "search")}>
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L20 20" /></svg>
        <span>Search for a food</span>
      </button>
      <button className="fsb-scan" aria-label="Scan a barcode" onClick={() => onAdd(undefined, "scan")}>
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 7V5a1 1 0 0 1 1-1h2M17 4h2a1 1 0 0 1 1 1v2M20 17v2a1 1 0 0 1-1 1h-2M7 20H5a1 1 0 0 1-1-1v-2M8 8v8M11 8v8M14 8v8M17 8v8" /></svg>
      </button>
    </div>
  );
}

const out_count = (rs: LogEntry[], nutri: NutritionData) => rs.reduce((a, e) => a + (nutri.recipes.find((r) => r.id === e.recipe_id)?.items.length ?? 0), 0);

export default function FoodDay({ nutri, day, setDay, setNutri, onAdd, onTargets, onMakeRecipe, onTrends, addPanel }: Props) {
  const desktop = useDesktop();
  const [open, setOpen] = useState<string | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [sheet, setSheet] = useState<null | { mode: "copy" | "move"; day: string; time: string; keep: boolean }>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  // The selection bar: its main actions, or Copy/Move destinations
  const [barMode, setBarMode] = useState<"main" | "copy" | "move">("main");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [cal, setCal] = useState(false);
  // Swipe a row left to swap its pencil for a bin
  const [swiped, setSwiped] = useState<string | null>(null);
  const [dragX, setDragX] = useState<{ id: string; dx: number } | null>(null);
  const drag = useRef<{ id: string; x: number; y: number; dx: number; horiz: boolean | null } | null>(null);
  const justSwiped = useRef(false);
  const [undo, setUndo] = useState<LogEntry | null>(null);
  const undoTimer = useRef<number>();

  const onDown = (id: string) => (ev: RPointerEvent) => {
    if (ev.pointerType === "mouse" && ev.button !== 0) return;
    drag.current = { id, x: ev.clientX, y: ev.clientY, dx: 0, horiz: null };
  };
  const onMove = (ev: RPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = ev.clientX - d.x, dy = ev.clientY - d.y;
    if (d.horiz == null && Math.hypot(dx, dy) > 8) d.horiz = Math.abs(dx) > Math.abs(dy) * 1.2;
    if (!d.horiz) return;
    d.dx = dx;
    const base = swiped === d.id ? -20 : 0;
    setDragX({ id: d.id, dx: Math.max(-48, Math.min(0, base + dx * 0.5)) });
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    setDragX(null);
    if (!d || !d.horiz) return;
    justSwiped.current = true;
    window.setTimeout(() => { justSwiped.current = false; }, 50);
    if (d.dx < -40) setSwiped(d.id);
    else if (d.dx > 30 && swiped === d.id) setSwiped(null);
  };

  async function quickDelete(e: LogEntry) {
    setSwiped(null);
    setNutri((n) => ({ ...n, log: n.log.filter((x) => x.id !== e.id) }));
    try {
      await deleteEntry(e.id);
      setUndo(e);
      window.clearTimeout(undoTimer.current);
      undoTimer.current = window.setTimeout(() => setUndo(null), 5000);
    } catch (err) {
      setNutri((n) => ({ ...n, log: [...n.log, e] }));
      setError(err instanceof Error ? err.message : "Couldn't remove that.");
    }
  }
  async function undoDelete() {
    const e = undo;
    if (!e) return;
    setUndo(null);
    try {
      const added = await addEntries([copyOf(e, e.eaten_on, e.eaten_time)]);
      setNutri((n) => ({ ...n, log: [...n.log, ...added] }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't put it back.");
    }
  }

  const entries = nutri.log.filter((e) => e.eaten_on === day);
  const total = sumMacros(entries);
  const target = targetFor(nutri.targets, day);
  const yesterday = nutri.log.filter((e) => e.eaten_on === addDays(day, -1));
  const selected = entries.filter((e) => sel.has(e.id));

  // Every hour of the day from 07:00 (or your first entry, if earlier) to 23:00, like MacroFactor
  const hours = entries.map((e) => hourOf(e.eaten_time));
  const isToday = day === todayYmd();
  const first = Math.min(7, ...hours);
  const last = 23;
  // Opening today: bring the current hour into view if it's below the fold
  const nowRow = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!isToday) return;
    const el = nowRow.current;
    if (el && el.getBoundingClientRect().bottom > window.innerHeight - 80) el.scrollIntoView({ block: "center" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day]);
  const byHour = new Map<number, LogEntry[]>();
  for (const e of entries) byHour.set(hourOf(e.eaten_time), [...(byHour.get(hourOf(e.eaten_time)) ?? []), e]);

  // Laptop: the hour the docked add panel logs at (an empty hour's "+ add" sets it)
  const [addAt, setAddAt] = useState(() => (day === todayYmd() ? hourTime(new Date().getHours()) : "12:00"));
  useEffect(() => { setAddAt(day === todayYmd() ? hourTime(new Date().getHours()) : "12:00"); }, [day]);
  const goDay = (d: string) => { setOpen(null); setSel(new Set()); setSheet(null); setCal(false); setDay(d); };
  const toggle = (ids: string[], on?: boolean) => {
    setOpen(null);
    setSwiped(null);
    setConfirmRemove(false);
    setSel((s) => {
      const n = new Set(s);
      const turnOn = on ?? ids.some((id) => !n.has(id));
      for (const id of ids) turnOn ? n.add(id) : n.delete(id);
      return n;
    });
  };
  const clearSel = () => { setSel(new Set()); setSheet(null); setConfirmRemove(false); setBarMode("main"); };

  async function run(fn: () => Promise<void>, done?: string) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      clearSel();
      if (done) { setNote(done); window.setTimeout(() => setNote(null), 2500); }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't do that.");
    } finally {
      setBusy(false);
    }
  }

  const copyDay = () => run(async () => {
    const added = await addEntries(yesterday.map((e) => copyOf(e, day, e.eaten_time)));
    setNutri((n) => ({ ...n, log: [...n.log, ...added] }));
  });

  // Keep times: each food goes to the same time on the new day (copying all of today to tomorrow keeps the day's shape)
  const applySheet = () => sheet && run(async () => {
    if (sheet.mode === "copy") {
      const added = await addEntries(selected.map((e) => copyOf(e, sheet.day, sheet.keep ? e.eaten_time : sheet.time)));
      setNutri((n) => ({ ...n, log: [...n.log, ...added] }));
    } else {
      const groups = new Map<string, string[]>();
      for (const e of selected) { const t = sheet.keep ? e.eaten_time : sheet.time; groups.set(t, [...(groups.get(t) ?? []), e.id]); }
      const moved = (await Promise.all([...groups].map(([t, ids]) => moveEntries(ids, sheet.day, t)))).flat();
      const m = new Map(moved.map((e) => [e.id, e]));
      setNutri((n) => ({ ...n, log: n.log.map((e) => m.get(e.id) ?? e) }));
    }
  }, `${sheet.mode === "copy" ? "Copied" : "Moved"} ${selected.length} to ${dayTitle(sheet.day).toLowerCase()}${sheet.keep ? "" : ` at ${sheet.time}`}`);

  // Copy/Move from the bar: To now (today, this hour), to today or tomorrow keeping each food's time
  const sendTo = (mode: "copy" | "move", toDay: string, time: string | null) => run(async () => {
    if (mode === "copy") {
      const added = await addEntries(selected.map((e) => copyOf(e, toDay, time ?? e.eaten_time)));
      setNutri((n) => ({ ...n, log: [...n.log, ...added] }));
    } else {
      const groups = new Map<string, string[]>();
      for (const e of selected) { const t = time ?? e.eaten_time; groups.set(t, [...(groups.get(t) ?? []), e.id]); }
      const moved = (await Promise.all([...groups].map(([t, ids]) => moveEntries(ids, toDay, t)))).flat();
      const m = new Map(moved.map((e) => [e.id, e]));
      setNutri((n) => ({ ...n, log: n.log.map((e) => m.get(e.id) ?? e) }));
    }
  }, `${mode === "copy" ? "Copied" : "Moved"} ${selected.length} to ${time ? `now (${time})` : dayTitle(toDay).toLowerCase()}`);

  // Explode: a logged recipe becomes its ingredients at the same time, scaled to the servings you had
  const recipeSel = selected.filter((e) => e.kind === "recipe" && e.recipe_id && nutri.recipes.some((r) => r.id === e.recipe_id));
  const explode = () => run(async () => {
    const out: NewEntry[] = [];
    for (const e of recipeSel) {
      const r = nutri.recipes.find((x) => x.id === e.recipe_id)!;
      for (const it of r.items) {
        const f = nutri.foods.find((x) => x.id === it.food_id);
        if (!f) continue;
        const g = Math.round(((it.grams * e.amount) / (r.servings || 1)) * 10) / 10;
        if (!(g > 0)) continue;
        const m = macrosFor(f, g, "g");
        out.push({ eaten_on: e.eaten_on, eaten_time: e.eaten_time, kind: "food", food_id: f.id, recipe_id: null, name: f.brand ? `${f.name} (${f.brand})` : f.name, amount: g, unit: f.liquid ? "ml" : "g", kcal: m.kcal, protein: m.protein, carbs: m.carbs, fat: m.fat });
      }
    }
    if (!out.length) throw new Error("That recipe's foods aren't in your foods any more, so it can't be split.");
    const added = await addEntries(out);
    const ids = recipeSel.map((e) => e.id);
    await deleteEntries(ids);
    setNutri((n) => ({ ...n, log: [...n.log.filter((e) => !ids.includes(e.id)), ...added] }));
  }, `Split into ${out_count(recipeSel, nutri)} foods`);

  // The ▶ beside an hour: move what's selected to that hour today, and keep it selected so you can keep nudging
  const moveToHour = async (t: string) => {
    setBusy(true);
    setError(null);
    try {
      const moved = await moveEntries(selected.map((e) => e.id), day, t);
      const m = new Map(moved.map((e) => [e.id, e]));
      setNutri((n) => ({ ...n, log: n.log.map((e) => m.get(e.id) ?? e) }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't move that.");
    } finally { setBusy(false); }
  };
  const selHours = new Set(selected.map((e) => hourOf(e.eaten_time)));

  const removeSel = () => run(async () => {
    const ids = selected.map((e) => e.id);
    await deleteEntries(ids);
    setNutri((n) => ({ ...n, log: n.log.filter((e) => !ids.includes(e.id)) }));
  });

  const makeRecipe = () => {
    const { items, skipped } = ingredientsFrom(selected, nutri.foods, nutri.recipes);
    if (!items.length) { setError("Quick adds can't go in a recipe. Select foods you've logged from the database or your foods."); return; }
    if (skipped) setNote(`${skipped} quick add${skipped === 1 ? "" : "s"} left out: a recipe needs foods.`);
    clearSel();
    onMakeRecipe(items);
  };

  const renderEntry = (e: LogEntry) => open === e.id ? (
              <div key={e.id} className="panel list-panel"><EntryEditor entry={e} nutri={nutri} setNutri={setNutri} onClose={() => setOpen(null)} /></div>
            ) : (
              <div
                key={e.id}
                className={`food-row${sel.has(e.id) ? " on" : ""}${swiped === e.id ? " swiped" : ""}`}
                onPointerDown={onDown(e.id)}
                onPointerMove={onMove}
                onPointerUp={onUp}
                onPointerCancel={onUp}
                style={dragX?.id === e.id ? { transform: `translateX(${dragX.dx}px)`, transition: "none" } : swiped === e.id ? { transform: "translateX(-20px)" } : undefined}
              >
                <button className="food-row-main" onClick={() => { if (justSwiped.current) return; if (swiped) { setSwiped(null); return; } toggle([e.id]); }} aria-pressed={sel.has(e.id)}>
                  <span className="food-row-name">{e.name}</span>
                  <MacroSub m={e} amount={amountText(e, nutri.foods)} />
                </button>
                {swiped === e.id
                  ? <button className="pencil bin" aria-label={`Delete ${e.name}`} onClick={() => quickDelete(e)}><BinIcon /></button>
                  : <button className="pencil" aria-label={`Edit ${e.name}`} onClick={() => { if (justSwiped.current) return; clearSel(); setSwiped(null); setOpen(e.id); }}><PencilIcon /></button>}
                {sel.size > 0 && swiped !== e.id && <button className="sel-btn" aria-label={sel.has(e.id) ? "Deselect" : "Select"} onClick={() => toggle([e.id])}><Check on={sel.has(e.id)} /></button>}
              </div>
  );
  // One hour as its own row: empty hours, and every hour while moving foods (each hour gets its ▶)
  const hourRow = (h: number) => {
    const t = hourTime(h);
    const list = byHour.get(h) ?? [];
    const allOn = list.length > 0 && list.every((e) => sel.has(e.id));
    const sub = sumMacros(list);
    return (
      <section key={t} className={`hour${list.length ? "" : " empty-hour"}${isToday && h === new Date().getHours() ? " now-hour" : ""}`} ref={isToday && h === new Date().getHours() ? (el) => { nowRow.current = el; } : undefined}>
        <div className="hour-head">
          {list.length > 0 ? (
            <MacroSub m={sub} big />
          ) : <span />}
          <span className="hour-tools">
            {sel.size > 0 && !sheet && !(selHours.size === 1 && selHours.has(h)) && (
              <button className="hour-move" disabled={busy} onClick={() => moveToHour(t)} aria-label={`Move ${selected.length === 1 ? "it" : `the ${selected.length} selected`} to ${t}`}>▶</button>
            )}
            {list.length > 0
              ? <button className={`time-pill num${allOn || selHours.has(h) ? " on" : ""}`} onClick={() => toggle(list.map((e) => e.id))} aria-label={`Select everything at ${t}`}>{t}</button>
              : <button className="time-pill num" onClick={() => onAdd(t)} aria-label={`Log food at ${t}`}>{t}</button>}
          </span>
        </div>
        {list.length > 0 && (
          <div className="hour-items">
            {list.map(renderEntry)}
          </div>
        )}
      </section>
    );
  };


  // The day as meal cards, every empty hour as its own row with its time on the right, and a line at the current hour
  const nowH = new Date().getHours();
  const mealCard = (h: number) => {
    const t = hourTime(h);
    const list = byHour.get(h) ?? [];
    const allOn = list.every((e) => sel.has(e.id));
    return (
      <section key={t} className={`meal-card${isToday && h === nowH ? " now-hour" : ""}`} ref={isToday && h === nowH ? (el) => { nowRow.current = el; } : undefined}>
        <div className="meal-head">
          <button className={`time-pill num${allOn ? " on" : ""}`} onClick={() => toggle(list.map((e) => e.id))} aria-label={`Select everything at ${t}`}>{t}</button>
          <span className="meal-tot"><MacroSub m={sumMacros(list)} /></span>
        </div>
        <div className="meal-items">{list.map(renderEntry)}</div>
        <button className="link small meal-add" onClick={() => onAdd(t)}>+ Add at {t}</button>
      </section>
    );
  };
  // Laptop: the day as a table, every hour a row; hours with food show their subtotal and the foods under it
  const deskTable = () => {
    const body: JSX.Element[] = [];
    const nowLine = (h: number) => (
      <tr key="now" className="ft-now"><td colSpan={9}>
        <button ref={(el) => { nowRow.current = el; }} onClick={() => { setOpen(null); setAddAt(hourTime(h)); }}><span className="num">{String(nowH).padStart(2, "0")}:{String(new Date().getMinutes()).padStart(2, "0")} · now</span><i aria-hidden="true" /><span>+ Log</span></button>
      </td></tr>
    );
    for (let h = first; h <= last; h++) {
      const t = hourTime(h);
      const list = byHour.get(h) ?? [];
      if (!list.length) {
        if (isToday && h === nowH) { body.push(nowLine(h)); continue; }
        body.push(
          <tr key={t} className={`ft-empty${addAt === t && !open ? " on" : ""}`} onClick={() => { setOpen(null); setAddAt(t); }} tabIndex={0} onKeyDown={(ev) => { if (ev.key === "Enter") { setOpen(null); setAddAt(t); } }} aria-label={`Log food at ${t}`}>
            <td /><td className="num">{t}</td><td colSpan={7}>+ add</td>
          </tr>,
        );
        continue;
      }
      const sub = sumMacros(list);
      const allOn = list.every((e) => sel.has(e.id));
      body.push(
        <tr key={t} className="ft-hour">
          <td><button className={`ft-check${allOn ? " on" : ""}`} role="checkbox" aria-checked={allOn} aria-label={`Select everything at ${t}`} onClick={() => toggle(list.map((e) => e.id))}><Check on={allOn} /></button></td>
          <td className="num"><button className="ft-time" onClick={() => { setOpen(null); setAddAt(t); }} aria-label={`Log more at ${t}`}>{t}</button></td>
          <td colSpan={2} />
          <td className="r num">{fmtKcal(sub.kcal)}</td><td className="r num">{fmtG(sub.protein)}</td><td className="r num">{fmtG(sub.fat)}</td><td className="r num">{fmtG(sub.carbs)}</td><td />
        </tr>,
      );
      for (const e of list) {
        const on = sel.has(e.id);
        body.push(
          <tr key={e.id} className={`ft-item${on ? " sel" : ""}${open === e.id ? " open" : ""}`} onClick={() => { clearSel(); setOpen(open === e.id ? null : e.id); }}>
            <td><button className={`ft-check${on ? " on" : ""}`} role="checkbox" aria-checked={on} aria-label={`Select ${e.name}`} onClick={(ev) => { ev.stopPropagation(); toggle([e.id]); }}><Check on={on} /></button></td>
            <td />
            <td className="ft-name">{e.name}</td>
            <td className="muted">{amountText(e, nutri.foods)}</td>
            <td className="r num">{fmtKcal(e.kcal)}</td><td className="r num">{fmtG(e.protein)}</td><td className="r num">{fmtG(e.fat)}</td><td className="r num">{fmtG(e.carbs)}</td>
            <td className="r"><button className="ft-edit" aria-label={`Edit ${e.name}`} onClick={(ev) => { ev.stopPropagation(); clearSel(); setOpen(e.id); }}><PencilIcon /></button></td>
          </tr>,
        );
      }
      if (isToday && h === nowH) body.push(nowLine(h));
    }
    return (
      <table className="dt food-table" aria-label={`Food on ${dayTitle(day)}`}>
        <colgroup><col style={{ width: 34 }} /><col style={{ width: 64 }} /><col /><col style={{ width: "16%" }} /><col style={{ width: 64 }} /><col style={{ width: 52 }} /><col style={{ width: 52 }} /><col style={{ width: 52 }} /><col style={{ width: 40 }} /></colgroup>
        <thead><tr><th /><th>Time</th><th>Food</th><th>Amount</th><th className="r">kcal</th><th className="r">P</th><th className="r">F</th><th className="r">C</th><th /></tr></thead>
        <tbody>{body}</tbody>
        <tfoot><tr><td /><td /><td>Day total</td><td /><td className="r num">{fmtKcal(total.kcal)}</td><td className="r num">{fmtG(total.protein)}</td><td className="r num">{fmtG(total.fat)}</td><td className="r num">{fmtG(total.carbs)}</td><td /></tr></tfoot>
      </table>
    );
  };

  const rows: JSX.Element[] = [];
  if (sel.size > 0) {
    for (let h = first; h <= last; h++) rows.push(hourRow(h));
  } else {
    for (let h = first; h <= last; h++) {
      const has = (byHour.get(h) ?? []).length > 0;
      if (isToday && h === nowH && !has) {
        rows.push(
          <button key="now" className="now-line" ref={(el) => { nowRow.current = el; }} onClick={() => onAdd(hourTime(h))} aria-label={`Now, ${hourTime(h)}. Log food now`}>
            <span className="num">{hourTime(h)} · now</span><i aria-hidden="true" /><span className="small">+ Log</span>
          </button>,
        );
        continue;
      }
      rows.push(has ? mealCard(h) : hourRow(h));
    }
  }

  // Swipe left or right on the empty parts of the log to go forward or back a day (foods have their own swipe)
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const [slide, setSlide] = useState<"next" | "prev" | null>(null);
  const blank = (t: EventTarget | null) => !(t instanceof Element) || !t.closest("button, input, select, textarea, a, .food-row, .entry-edit, .list-panel, .sel-bar");
  const swipeHandlers = desktop ? {} : {
    onPointerDown: (e: RPointerEvent) => { swipe.current = e.pointerType !== "mouse" && blank(e.target) ? { x: e.clientX, y: e.clientY } : null; },
    onPointerUp: (e: RPointerEvent) => {
      const st = swipe.current;
      swipe.current = null;
      if (!st) return;
      const dx = e.clientX - st.x, dy = e.clientY - st.y;
      if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2) return;
      setSlide(dx < 0 ? "next" : "prev");
      goDay(addDays(day, dx < 0 ? 1 : -1));
    },
    onPointerCancel: () => { swipe.current = null; },
  };

  const head = (
      <div className="page-head food-head">
        <h1>Food</h1>
        <div className="day-nav">
          <button className="icon-btn" aria-label="Previous day" onClick={() => goDay(addDays(day, -1))}>‹</button>
          <button className={`day-label${cal ? " on" : ""}`} onClick={() => setCal((c) => !c)} aria-expanded={cal} aria-haspopup="dialog">{dayTitle(day)}<span className="day-caret" aria-hidden="true">▾</span></button>
          <button className="icon-btn" aria-label="Next day" onClick={() => goDay(addDays(day, 1))}>›</button>
          {cal && <DayCalendar nutri={nutri} day={day} onPick={goDay} onClose={() => setCal(false)} />}
        </div>
      </div>
  );
  // The hero scrolls away with the log; then a slim macro bar stays pinned under the title
  const [heroGone, setHeroGone] = useState(false);
  const heroObs = useRef<IntersectionObserver | null>(null);
  const heroRef = (el: HTMLElement | null) => {
    heroObs.current?.disconnect();
    if (!el || typeof IntersectionObserver === "undefined") return;
    heroObs.current = new IntersectionObserver(([en]) => setHeroGone(!en.isIntersecting), { rootMargin: "-120px 0px 0px 0px" });
    heroObs.current.observe(el);
  };
  useEffect(() => () => heroObs.current?.disconnect(), []);
  const summary = <MacroHero total={total} target={target} dayLabel={dayTitle(day)} onTargets={onTargets} onTrends={onTrends} heroRef={desktop ? undefined : heroRef} />;
  const [help, setHelp] = useState(false);

  return (
    <>
      {/* Phones: the title, day and macros stay pinned at the top while the log scrolls */}
      {desktop ? head : <div className="food-sticky">{head}{heroGone && <MacroBar total={total} target={target} onTop={() => window.scrollTo({ top: 0, behavior: "smooth" })} />}</div>}
      {!desktop && summary}

      <div className={`cols${desktop && addPanel ? " food-cols" : ""}`}>
        {desktop && (
          <div className="col food-side">
            {summary}
            {open && entries.some((e) => e.id === open)
              ? <div className="panel list-panel ft-editor"><EntryEditor key={open} entry={entries.find((e) => e.id === open)!} nutri={nutri} setNutri={setNutri} onClose={() => setOpen(null)} /></div>
              : addPanel?.(addAt, setAddAt)}
          </div>
        )}

        <div className={`col food-swipe${slide ? ` slide-${slide}` : ""}`} key={desktop ? undefined : day} onAnimationEnd={() => setSlide(null)} {...swipeHandlers}>
          {error && <p className="error">{error}</p>}
          {note && <p className="ok">{note}</p>}
          {undo && (
            <div className={`undo-toast${desktop ? "" : " above-bar"}`} role="status">
              <span>Removed {undo.name}</span>
              <button className="link small" onClick={undoDelete}>Undo</button>
            </div>
          )}
          {desktop && !addPanel && <SearchBar onAdd={onAdd} docked={false} />}
          {entries.length === 0 && yesterday.length > 0 && (
            <button className="btn ghost block" disabled={busy} onClick={copyDay} style={{ marginBottom: 10 }}>
              Copy everything from {isToday ? "yesterday" : "the day before"} ({fmtKcal(sumMacros(yesterday).kcal)} kcal)
            </button>
          )}
          {entries.length > 0 && sel.size === 0 && !(desktop && addPanel) && (
            <div className="food-help">
              <button className="note-why" aria-expanded={help} onClick={() => setHelp((h) => !h)}>{help ? "Hide tips" : "?"}</button>
              {help && <p className="muted small">Tap foods to select them: copy, move, remove or make a recipe. The pencil edits one; swipe left to delete. Tap an hour to log food at that time.</p>}
            </div>
          )}
          {desktop && addPanel ? <div className="panel list-panel ft-wrap">{deskTable()}</div> : <div className={`timeline${sel.size > 0 ? "" : " cards"}`}>{rows}</div>}
        </div>
      </div>

      {sheet && sel.size > 0 && (
        <div className="panel sel-pop" role="dialog" aria-label={`${sheet.mode === "copy" ? "Copy" : "Move"} to a date and time`}>
          <div className="sel-sheet">
            <strong>{sheet.mode === "copy" ? "Copy" : "Move"} {selected.length} to</strong>
            <div className="sel-sheet-row">
              <DateField value={sheet.day} onChange={(d) => setSheet({ ...sheet, day: d })} title={`${sheet.mode === "copy" ? "Copy" : "Move"} to`} />
              {!sheet.keep && <HourPicker value={sheet.time} onChange={(t) => setSheet({ ...sheet, time: t })} />}
            </div>
            <div className="seg" role="group" aria-label="Times">
              <button className={sheet.keep ? "on" : ""} aria-pressed={sheet.keep} onClick={() => setSheet({ ...sheet, keep: true })}>Keep their times</button>
              <button className={!sheet.keep ? "on" : ""} aria-pressed={!sheet.keep} onClick={() => setSheet({ ...sheet, keep: false })}>All at one time</button>
            </div>
            <div className="sel-sheet-row">
              <button className="btn ghost" onClick={() => setSheet(null)}>Back</button>
              <button className="btn primary" style={{ flex: 1 }} disabled={busy || !/^\d{4}-\d{2}-\d{2}$/.test(sheet.day)} onClick={applySheet}>{busy ? "…" : sheet.mode === "copy" ? "Copy here" : "Move here"}</button>
            </div>
          </div>
        </div>
      )}

      {/* One slot above the tab bar: the search bar, or (with foods selected) the selection bar in its place,
          cross-fading so the log underneath never moves */}
      {(!desktop || sel.size > 0) && (
        <div className={`food-dock${desktop ? " desk-dock" : ""}${open && sel.size === 0 ? " hidden" : ""}`}>
          {!desktop && <div className={`dock-layer${sel.size > 0 ? " off" : ""}`} aria-hidden={sel.size > 0}><SearchBar onAdd={onAdd} docked /></div>}
          <div className={`dock-layer${sel.size > 0 ? "" : " off"}`} aria-hidden={sel.size === 0}>
            <div className="sel-dock" role="toolbar" aria-label="Selected foods">
              {barMode === "main"
                ? <button className="sel-x" onClick={clearSel} aria-label="Clear selection">✕</button>
                : <button className="sel-back" onClick={() => setBarMode("main")} aria-label="Back">‹</button>}
              <span className="sel-count"><strong>{barMode === "copy" ? "Copy" : barMode === "move" ? "Move" : "Select"}</strong><span className="small muted">{selected.length} food{selected.length === 1 ? "" : "s"} · {fmtKcal(sumMacros(selected).kcal)} kcal</span></span>
              <span className="sel-div" aria-hidden="true" />
              <div className="sel-actions" key={barMode}>
                {barMode === "main" ? (
                  <>
                    <button className="fchip" onClick={() => { setConfirmRemove(false); setBarMode("copy"); }}>Copy</button>
                    <button className="fchip" onClick={() => { setConfirmRemove(false); setBarMode("move"); }}>Move</button>
                    {selected.length >= 2 && <button className="fchip" onClick={makeRecipe}>Make recipe</button>}
                    {recipeSel.length > 0 && <button className="fchip" disabled={busy} onClick={explode}>Explode</button>}
                    <button className={`fchip danger${confirmRemove ? " on" : ""}`} disabled={busy} onClick={() => (confirmRemove ? removeSel() : setConfirmRemove(true))}>{confirmRemove ? "Tap to confirm" : "Remove"}</button>
                  </>
                ) : (
                  <>
                    <button className="fchip" disabled={busy} onClick={() => sendTo(barMode, todayYmd(), nowHour())}>To Now</button>
                    <button className="fchip" disabled={busy} onClick={() => sendTo(barMode, todayYmd(), null)}>To Today</button>
                    <button className="fchip" disabled={busy} onClick={() => sendTo(barMode, addDays(todayYmd(), 1), null)}>To Tomorrow</button>
                    <button className="fchip" disabled={busy} onClick={() => setSheet({ mode: barMode, day: addDays(day, 1), time: selected[0]?.eaten_time.slice(0, 2) + ":00", keep: true })}>Date &amp; time…</button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function EntryEditor({ entry: e, nutri, setNutri, onClose }: { entry: LogEntry; nutri: NutritionData; setNutri: (f: (n: NutritionData) => NutritionData) => void; onClose: () => void }) {
  const food = e.food_id ? nutri.foods.find((f) => f.id === e.food_id) : undefined;
  const recipe = e.recipe_id ? nutri.recipes.find((r) => r.id === e.recipe_id) : undefined;
  const [amount, setAmount] = useState(String(e.amount));
  const [unit, setUnit] = useState(e.unit);
  const [time, setTime] = useState(hourTime(hourOf(e.eaten_time)));
  // Quick adds: the macros are for one portion, times the portions (a whole pizza, then 0.5 of it)
  const isQuick = e.kind === "quick";
  const [q, setQ] = useState<MacroForm>(() => macroForm(isQuick && e.amount > 0 && e.amount !== 1 ? scaleMacros(e, 1 / e.amount) : e));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const a = num(amount);

  let macros = null as null | { kcal: number; protein: number; carbs: number; fat: number };
  const macroOnly = e.kind === "quick" || e.kind === "import";
  if (macroOnly) {
    const k = formKcal(q);
    const one = k != null && k > 0 ? { kcal: k, protein: num(q.protein) ?? 0, carbs: num(q.carbs) ?? 0, fat: num(q.fat) ?? 0 } : null;
    macros = one && isQuick ? (a != null && a > 0 ? scaleMacros(one, a) : null) : one;
  } else if (a != null && a > 0) {
    if (food) macros = macrosFor(food, a, unit);
    else if (recipe) macros = scaleMacros(perServing(recipe, nutri.foods), a);
    else macros = scaleMacros(e, a / e.amount); // food since removed: scale what was logged
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try { await fn(); onClose(); } catch (err) { setError(err instanceof Error ? err.message : "Couldn't save."); setBusy(false); }
  }

  const save = () => run(async () => {
    if (!macros) return;
    if (!isTime(time)) return;
    const next: NewEntry = { eaten_on: e.eaten_on, eaten_time: time, kind: e.kind, food_id: e.food_id, recipe_id: e.recipe_id, name: e.name, amount: isQuick ? a! : macroOnly ? 1 : a!, unit: macroOnly ? "serving" : unit, ...macros };
    const saved = await updateEntry(e.id, next);
    setNutri((n) => ({ ...n, log: n.log.map((x) => (x.id === e.id ? saved : x)) }));
  });
  const remove = () => run(async () => {
    await deleteEntry(e.id);
    setNutri((n) => ({ ...n, log: n.log.filter((x) => x.id !== e.id) }));
  });

  return (
    <div className="entry-edit">
      <div className="page-head" style={{ marginBottom: 8 }}>
        <strong>{e.name}</strong>
        <button className="link small" onClick={onClose}>Close</button>
      </div>
      {macroOnly ? (
        <>
          {isQuick && (
            <>
              <div className="amount-row">
                <label className="field" style={{ flex: 1 }}>
                  <span>Portions</span>
                  <input className="input" inputMode="decimal" value={amount} onChange={(ev) => setAmount(ev.target.value)} onFocus={(ev) => ev.target.select()} aria-label="Portions" />
                </label>
              </div>
              <div className="chip-row" style={{ marginTop: 6 }}>
                {[0.25, 0.5, 0.75, 1, 1.5, 2].map((v) => <button key={v} className={`fchip${a === v ? " on" : ""}`} onClick={() => setAmount(String(v))}>{v === 0.25 ? "¼" : v === 0.5 ? "½" : v === 0.75 ? "¾" : v === 1.5 ? "1½" : String(v)}</button>)}
              </div>
              <p className="small muted" style={{ margin: "10px 0 4px" }}>Macros for 1 portion</p>
            </>
          )}
          <MacroInputs v={q} set={setQ} />
        </>
      ) : (
        <div className="amount-row">
          <label className="field" style={{ flex: 1 }}>
            <span>{unit === "serving" ? "Servings" : `Amount (${UNIT_LABEL[unit]})`}</span>
            <input className="input" inputMode="decimal" value={amount} onChange={(ev) => setAmount(ev.target.value)} onFocus={(ev) => ev.target.select()} />
          </label>
        </div>
      )}
      {!macroOnly && food && <UnitPicker food={food} unit={unit} onChange={(u) => { if (a) setAmount(String(convertAmount(food, a, unit, u))); setUnit(u); }} />}
      <div className="field" style={{ marginTop: 10 }}>
        <span className="small muted" style={{ display: "block", marginBottom: 4 }}>Time</span>
        <HourPicker value={time} onChange={setTime} />
      </div>
      {macros && <p className="small" style={{ marginTop: 8 }}><MacroLine m={macros} /></p>}
      {error && <p className="error">{error}</p>}
      <div className="tpl-foot">
        <button className="btn danger" disabled={busy} onClick={remove}>Delete</button>
        <button className="btn primary" disabled={busy || !macros || !isTime(time)} onClick={save}>{busy ? "Saving…" : "Save"}</button>
      </div>
    </div>
  );
}
