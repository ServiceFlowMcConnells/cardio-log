import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import type { DbFood, Food, Macros, NewEntry, NutritionData, Recipe, RecentItem, Unit } from "../../lib/nutrition";
import { UNIT_LABEL, VOLUME_UNITS, WEIGHT_UNITS, addEntries, adoptFood, convertAmount, foodUsage, lookupBarcode, saveFood, fromYmd, isTime, hourTime, macrosFor, nowHour, perServing, recentItems, scaleMacros, setFoodFlags, setRecipeFavorite, sumMacros, targetFor, todayYmd } from "../../lib/nutrition";
import { useDesktop } from "../../lib/desktop";
import FoodSearch, { MyFoodRow, type Picked } from "./FoodSearch";
import { TimeSheet } from "./Pickers";
import AmountPanel, { amountLabel, defaultAmount, defaultLine, type Loggable } from "./AmountPanel";
import { HourPicker, MacroInputs, MacroLine, MacroSub, PlusIcon, Star, fmtG, fmtKcal, formKcal, macroForm, num, type MacroForm } from "./bits";

type Tab = "recent" | "saved" | "recipes";

/** One thing on the plate. Foods keep a reference so the numbers follow the food; quick adds are fixed. */
type PlateItem = {
  key: string;
  kind: "food" | "recipe" | "quick";
  name: string;
  amount: string;
  unit: Unit;
  foodId?: string;
  db?: DbFood; // a database food not in your foods yet (saved when you log the plate)
  recipeId?: string;
  quick?: Macros;
};

type Draft = { day: string; time: string; items: PlateItem[] };
// The plate survives a trip to "New food" or "New recipe" and back (cleared once logged or cancelled)
let saved: Draft | null = null;
let seq = 0;

interface Props {
  nutri: NutritionData;
  day: string;
  time?: string;
  setNutri: (f: (n: NutritionData) => NutritionData) => void;
  onDone: () => void;
  onNewFood: (name: string, barcode?: string) => void;
  onEditFood: (f: Food) => void;
  onNewRecipe: () => void;
  onEditRecipe: (r: Recipe) => void;
  /** Laptop Food page: the add panel docked beside the day. No plate: each food logs straight away at this time. */
  docked?: { time: string; setTime: (t: string) => void };
  preselect?: string | null; // a food id just created
  start?: "scan" | "quick" | "search"; // opened from a shortcut or the search bar: scanner, quick add, or typing
}

const dayName = (d: string) => (d === todayYmd() ? "Today" : fromYmd(d).toLocaleDateString("en-IE", { weekday: "long", day: "numeric", month: "short" }));

export default function FoodAdd({ nutri, day, time: time0, setNutri, onDone, onNewFood, onEditFood, onNewRecipe, onEditRecipe, preselect, start, docked }: Props) {
  const desktop = useDesktop();
  const resume = saved && saved.day === day ? saved : null;
  const [ownTime, setOwnTime] = useState(hourTime(Number((resume?.time ?? time0 ?? (day === todayYmd() ? nowHour() : "12:00")).slice(0, 2))));
  const time = docked ? docked.time : ownTime;
  const setTime = docked ? docked.setTime : setOwnTime;
  const [added, setAdded] = useState<string | null>(null);
  const [items, setItems] = useState<PlateItem[]>(resume?.items ?? []);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<Tab>("recent");
  const [sel, setSel] = useState<{ item: Loggable; db?: DbFood } | null>(null);
  const [quick, setQuick] = useState(start === "quick");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Phones: the search sheet over the day, with the plate behind it (MacroFactor style)
  const [view, setView] = useState<"search" | "plate">("search");
  const [timeOpen, setTimeOpen] = useState(false);
  const [dock, setDock] = useState<HTMLDivElement | null>(null);
  const [scanReq, setScanReq] = useState(0);
  const [focusReq, setFocusReq] = useState(0);

  useEffect(() => { if (!docked) saved = { day, time, items }; }, [day, time, items, docked]);

  useEffect(() => {
    if (!preselect) return;
    const f = nutri.foods.find((x) => x.id === preselect);
    if (f) setSel({ item: { type: "food", food: f, id: f.id } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselect]);

  const foodsById = useMemo(() => new Map(nutri.foods.map((f) => [f.id, f])), [nutri.foods]);
  const recipesById = useMemo(() => new Map(nutri.recipes.map((r) => [r.id, r])), [nutri.recipes]);
  const usage = useMemo(() => foodUsage(nutri.log), [nutri.log]);
  const recents = useMemo(() => recentItems(nutri.log, nutri.foods, nutri.recipes), [nutri]);
  // My foods: only what you made yourself (foods from your own labels and your recipes), most recently used first;
  // never-logged ones last, A to Z. Scanned and database foods stay in search and Recent.
  const myFoods = useMemo(() => {
    const recipeLast = new Map<string, string>();
    for (const e of nutri.log) if (e.kind === "recipe" && e.recipe_id && e.eaten_on > (recipeLast.get(e.recipe_id) ?? "")) recipeLast.set(e.recipe_id, e.eaten_on);
    const list: ({ kind: "food"; food: Food; last: string; name: string } | { kind: "recipe"; recipe: Recipe; last: string; name: string })[] = [
      ...nutri.foods.filter((f) => !f.archived && f.source === "custom").map((f) => ({ kind: "food" as const, food: f, last: usage.get(f.id)?.last ?? "", name: f.name })),
      ...nutri.recipes.map((r) => ({ kind: "recipe" as const, recipe: r, last: recipeLast.get(r.id) ?? "", name: r.name })),
    ];
    return list.sort((a, b) => b.last.localeCompare(a.last) || a.name.localeCompare(b.name));
  }, [nutri.foods, nutri.recipes, nutri.log, usage]);
  const recipes = useMemo(() => [...nutri.recipes].sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.name.localeCompare(b.name)), [nutri.recipes]);

  const macrosOfItem = (it: PlateItem): Macros | null => {
    const a = num(it.amount);
    if (a == null || a <= 0) return null;
    if (it.kind === "quick") return it.quick ? scaleMacros(it.quick, a) : null; // quick add: macros are one portion
    if (it.kind === "recipe") { const r = it.recipeId ? recipesById.get(it.recipeId) : undefined; return r ? scaleMacros(perServing(r, nutri.foods), a) : null; }
    const f = (it.foodId && foodsById.get(it.foodId)) || it.db;
    return f ? macrosFor(f, a, it.unit) : null;
  };
  const plateMacros = sumMacros(items.map(macrosOfItem).filter((m): m is Macros => m != null));
  const dayMacros = sumMacros(nutri.log.filter((e) => e.eaten_on === day));
  const target = targetFor(nutri.targets, day);
  const allValid = items.length > 0 && items.every((it) => macrosOfItem(it) != null);

  const push = (it: Omit<PlateItem, "key">) => {
    if (docked) {
      // Docked on the laptop: log it now, no plate
      setSel(null); setQuick(false);
      logItems([{ ...it, key: `p${++seq}` }]).then(() => {
        setAdded(`Added ${it.name} at ${time}`);
        window.setTimeout(() => setAdded((a) => (a?.startsWith(`Added ${it.name}`) ? null : a)), 3000);
      }).catch((e) => setError(e instanceof Error ? e.message : "Couldn't log that."));
      return;
    }
    setItems((xs) => [...xs, { ...it, key: `p${++seq}` }]);
    setSel(null);
    setQuick(false);
    setQuery("");
  };

  const pushFood = (f: Food, amount?: number, unit?: Unit) => {
    const d = amount != null && unit ? { amount, unit } : defaultAmount({ type: "food", food: f, id: f.id }, nutri);
    push({ kind: "food", name: f.brand ? `${f.name} (${f.brand})` : f.name, amount: String(d.amount), unit: d.unit, foodId: f.id });
  };
  const pushRecipe = (r: Recipe, amount?: number) => {
    push({ kind: "recipe", name: r.name, amount: String(amount ?? defaultAmount({ type: "recipe", recipe: r }, nutri).amount), unit: "serving", recipeId: r.id });
  };

  function pushRecent(r: RecentItem) {
    if (r.kind === "food") { const f = r.id ? foodsById.get(r.id) : undefined; if (f) pushFood(f, r.amount, r.unit); }
    else if (r.kind === "recipe") { const rec = r.id ? recipesById.get(r.id) : undefined; if (rec) pushRecipe(rec, r.amount); }
    else push({ kind: "quick", name: r.name, amount: String(r.amount > 0 ? r.amount : 1), unit: "serving", quick: r.macros });
  }
  function openRecent(r: RecentItem) {
    if (r.kind === "food") { const f = r.id ? foodsById.get(r.id) : undefined; if (f) setSel({ item: { type: "food", food: f, id: f.id } }); }
    else if (r.kind === "recipe") { const rec = r.id ? recipesById.get(r.id) : undefined; if (rec) setSel({ item: { type: "recipe", recipe: rec } }); }
    else pushRecent(r);
  }
  function pick(p: Picked) {
    if (p.type === "food") setSel({ item: { type: "food", food: p.food, id: p.food.id } });
    else if (p.type === "recipe") setSel({ item: { type: "recipe", recipe: p.recipe } });
    else {
      const mine = nutri.foods.find((f) => f.source === p.db.source && f.source_ref === p.db.ref);
      setSel(mine ? { item: { type: "food", food: mine, id: mine.id } } : { item: { type: "food", food: p.db, id: null, note: p.db.source === "cofid" ? "McCance & Widdowson (CoFID 2021)" : "Open Food Facts" }, db: p.db });
      // Search results don't carry portion sizes; the product page does, when the label has one
      if (!mine && p.db.source === "off" && !p.db.serving_g) {
        lookupBarcode(p.db.ref).then((full) => {
          if (!full?.serving_g) return;
          setSel((cur) => (cur?.db?.ref === p.db.ref ? { item: { type: "food", food: full, id: null, note: "Open Food Facts" }, db: full } : cur));
        }).catch(() => { /* keep per 100 g */ });
      }
    }
  }

  /** + on a search result: straight onto the plate at its usual amount (your last, else a serving, else 100 g/ml). */
  function addPicked(p: Picked) {
    const q = query; // keep the search so you can add several from it
    window.setTimeout(() => setQuery(q), 0);
    if (p.type === "food") return pushFood(p.food);
    if (p.type === "recipe") return pushRecipe(p.recipe);
    const mine = nutri.foods.find((f) => f.source === p.db.source && f.source_ref === p.db.ref);
    if (mine) return pushFood(mine);
    const d = defaultAmount({ type: "food", food: p.db, id: null }, nutri);
    push({ kind: "food", name: p.db.brand ? `${p.db.name} (${p.db.brand})` : p.db.name, amount: String(d.amount), unit: d.unit, db: p.db });
  }

  async function setServing(label: string, grams: number) {
    if (!sel || sel.item.type !== "food") return;
    let saved: Food;
    if (sel.item.id) {
      const f = foodsById.get(sel.item.id)!;
      saved = await saveFood({ name: f.name, brand: f.brand, source: f.source, source_ref: f.source_ref, barcode: f.barcode, kcal: f.kcal, protein: f.protein, carbs: f.carbs, fat: f.fat, fibre: f.fibre, serving_g: grams, serving_label: label, liquid: f.liquid }, f.id);
    } else if (sel.db) {
      saved = await adoptFood({ ...sel.db, serving_g: grams, serving_label: label }, nutri.foods);
    } else return;
    setNutri((n) => ({ ...n, foods: n.foods.some((x) => x.id === saved.id) ? n.foods.map((x) => (x.id === saved.id ? saved : x)) : [...n.foods, saved] }));
    setSel({ item: { type: "food", food: saved, id: saved.id } });
  }
  function addSelected(amount: number, unit: Unit) {
    if (!sel) return;
    const it = sel.item;
    if (it.type === "recipe") return pushRecipe(it.recipe, amount);
    if (it.id) { const f = foodsById.get(it.id); if (f) return pushFood(f, amount, unit); }
    if (sel.db) push({ kind: "food", name: sel.db.brand ? `${sel.db.name} (${sel.db.brand})` : sel.db.name, amount: String(amount), unit, db: sel.db });
  }

  async function logPlate() {
    if (!allValid || !isTime(time)) return;
    setBusy(true);
    setError(null);
    try {
      await logItems(items);
      saved = null;
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't log that.");
      setBusy(false);
    }
  }

  /** Saves plate items as log entries at the chosen time (adopting database foods into yours first). */
  async function logItems(list: PlateItem[]) {
    const macrosOf = (it: PlateItem) => macrosOfItem(it);
    {
      let foods = nutri.foods;
      const adopted: Food[] = [];
      const entries: NewEntry[] = [];
      for (const it of list) {
        const a = num(it.amount) ?? 1;
        const base = { eaten_on: day, eaten_time: time, name: it.name, amount: a, unit: it.kind === "quick" ? ("serving" as const) : it.unit };
        if (it.kind === "quick") { entries.push({ ...base, kind: "quick", food_id: null, recipe_id: null, ...scaleMacros(it.quick!, a) }); continue; }
        if (it.kind === "recipe") { entries.push({ ...base, kind: "recipe", food_id: null, recipe_id: it.recipeId!, ...macrosOf(it)! }); continue; }
        let f = it.foodId ? foods.find((x) => x.id === it.foodId) : undefined;
        if (!f && it.db) {
          f = await adoptFood(it.db, foods);
          adopted.push(f);
          foods = [...foods.filter((x) => x.id !== f!.id), f];
        }
        if (!f) continue;
        entries.push({ ...base, kind: "food", food_id: f.id, recipe_id: null, ...macrosFor(f, a, it.unit) });
      }
      const added = await addEntries(entries);
      setNutri((n) => ({ ...n, foods: [...n.foods.filter((x) => !adopted.some((y) => y.id === x.id)), ...adopted], log: [...n.log, ...added] }));
    }
  }

  const cancel = () => { saved = null; onDone(); };
  const total = { kcal: dayMacros.kcal + plateMacros.kcal, protein: dayMacros.protein + plateMacros.protein, carbs: dayMacros.carbs + plateMacros.carbs, fat: dayMacros.fat + plateMacros.fat };

  const plate = (
    <section className="panel plate">
      <div className="plate-top">
        <HourPicker value={time} onChange={setTime} title={`Log at · ${dayName(day)}`} />
      </div>
      <div className="plate-bars" aria-label="Day so far including this plate">
        <MiniBar label="kcal" v={total.kcal} t={target?.kcal ?? null} cls="k" />
        <MiniBar label="P" v={total.protein} t={target?.protein ?? null} cls="p" />
        <MiniBar label="F" v={total.fat} t={target?.fat ?? null} cls="f" />
        <MiniBar label="C" v={total.carbs} t={target?.carbs ?? null} cls="c" />
      </div>

      <h2 className="plate-h">Your plate <span className="muted small">{dayName(day)} at {time}</span></h2>
      {items.length === 0 ? (
        <p className="muted small">Add foods below; they collect here until you log them together.</p>
      ) : (
        <>
          <div className="plate-list">
            {items.map((it) => {
              const m = macrosOfItem(it);
              const f = it.foodId ? foodsById.get(it.foodId) : it.db;
              return (
                <div key={it.key} className="plate-row">
                  <span style={{ minWidth: 0, flex: 1 }}>
                    <span className="entry-name">{it.name}</span>
                    <span className="small muted" style={{ display: "block" }}>{m ? <MacroSub m={m} /> : "Enter an amount"}</span>
                  </span>
                  {(
                    <span className="plate-amt">
                      <input className="cell" inputMode="decimal" value={it.amount} aria-label={`Amount of ${it.name}`} onFocus={(e) => e.target.select()} onChange={(e) => setItems(items.map((x) => (x.key === it.key ? { ...x, amount: e.target.value } : x)))} />
                      {it.kind === "food" && f ? (
                        <select className="unit-sel" value={it.unit} aria-label={`Unit for ${it.name}`} onChange={(e) => setItems(items.map((x) => {
                          if (x.key !== it.key) return x;
                          const a = num(x.amount);
                          const u = e.target.value as Unit;
                          return { ...x, unit: u, amount: a == null ? x.amount : String(convertAmount(f, a, x.unit, u)) };
                        }))}>
                          {(f.liquid ? [...VOLUME_UNITS, ...WEIGHT_UNITS] : [...WEIGHT_UNITS, ...VOLUME_UNITS]).map((u) => <option key={u} value={u}>{UNIT_LABEL[u]}</option>)}
                          {f.serving_g ? <option value="serving">srv</option> : null}
                        </select>
                      ) : <span className="small muted unit-lbl">{it.kind === "quick" ? "portion" : it.unit === "serving" ? "srv" : UNIT_LABEL[it.unit]}</span>}
                    </span>
                  )}
                  <button className="icon-btn" aria-label={`Remove ${it.name}`} onClick={() => setItems(items.filter((x) => x.key !== it.key))}>✕</button>
                </div>
              );
            })}
          </div>
          <div className="plate-total"><MacroLine m={plateMacros} /></div>
        </>
      )}
      {error && <p className="error">{error}</p>}
      <div className="plate-actions">
        <button className="btn ghost" onClick={cancel}>{items.length ? "Discard" : "Close"}</button>
        <button className="btn primary plate-log" style={{ flex: 1 }} disabled={!allValid || busy || !isTime(time)} onClick={logPlate}>
          {busy ? "Logging…" : items.length ? `Log ${items.length} food${items.length === 1 ? "" : "s"} · ${fmtKcal(plateMacros.kcal)} kcal` : "Log foods"}
        </button>
      </div>
    </section>
  );

  const chips = (
    <div className="chip-row">
      <button className="fchip" onClick={() => { setQuery(""); setTab("saved"); }}>My foods</button>
      <button className="fchip" onClick={() => setQuick(true)}>Quick add</button>
      <button className="fchip" onClick={() => onNewFood(query.trim())}>New food from a label</button>
      <button className="fchip" onClick={onNewRecipe}>New recipe</button>
    </div>
  );
  const picker = sel ? (
    <AmountPanel
      key={sel.item.type === "recipe" ? sel.item.recipe.id : `${sel.item.id ?? sel.db?.ref}-${sel.item.food.serving_g ?? ""}`}
      onSetServing={sel.item.type === "food" ? setServing : undefined}
      item={sel.item}
      nutri={nutri}
      actionLabel={docked ? `Add at ${time}` : "Add to plate"}
      onAdd={(a, u) => addSelected(a, u)}
      onBack={() => setSel(null)}
      onEdit={sel.item.type === "recipe" ? () => onEditRecipe((sel.item as { recipe: Recipe }).recipe) : sel.item.id ? () => onEditFood(foodsById.get((sel.item as { id: string }).id)!) : undefined}
    />
  ) : quick ? (
    <QuickAdd onCancel={() => setQuick(false)} onAdd={(name, m) => push({ kind: "quick", name, amount: "1", unit: "serving", quick: m })} />
  ) : (
    <>
      {desktop && chips}
      <div style={desktop ? { marginTop: 12 } : undefined}>
        <FoodSearch nutri={nutri} onPick={pick} query={query} setQuery={setQuery} autoFocus={(desktop && !docked) || start === "search"} onNewFood={onNewFood} autoScan={start === "scan"}
          dock={desktop ? undefined : dock} scanRequest={scanReq} focusRequest={focusReq} onAdd={addPicked} onEditFood={onEditFood} onRemoveFood={removeFood} />
      </div>
      {!query.trim() && (
        <>
          <div className="seg" role="group" aria-label="List" style={{ marginTop: 14 }}>
            {(["recent", "saved", "recipes"] as Tab[]).map((t) => (
              <button key={t} className={tab === t ? "on" : ""} aria-pressed={tab === t} onClick={() => setTab(t)}>{t === "recent" ? "Recent" : t === "saved" ? "My foods" : "Recipes"}</button>
            ))}
          </div>
          {tab === "recent" && (recents.length === 0 ? (
            <div className="empty" style={{ marginTop: 10 }}>
              <p>Foods you log show up here.</p>
              <p className="muted small">Next time the + puts the same amount on your plate in one tap.</p>
            </div>
          ) : (
            <div className="panel list-panel" style={{ marginTop: 10 }}>
              {recents.map((r) => (
                <div key={r.key} className="list-row rec-row">
                  <button className="rec-main" onClick={() => openRecent(r)}>
                    <strong>{r.name}</strong>
                    <span className="small muted" style={{ display: "block" }}><MacroSub fire m={r.macros} amount={r.kind === "quick" ? "quick add" : r.kind === "food" ? amountLabel(r.id ? foodsById.get(r.id) ?? null : null, r.amount, r.unit) : `${fmtG(r.amount)} serving${r.amount === 1 ? "" : "s"}`} /></span>
                  </button>
                  <button className="add-btn" onClick={() => pushRecent(r)} aria-label={`Add ${r.name} to the plate`}><PlusIcon /></button>
                </div>
              ))}
            </div>
          ))}
          {tab === "saved" && (myFoods.length === 0 ? (
            <div className="empty" style={{ marginTop: 10 }}>
              <p>Foods you make from a label and your recipes live here.</p>
              <button className="btn" onClick={() => onNewFood("")}>New food from a label</button>
            </div>
          ) : (
            <div className="panel list-panel" style={{ marginTop: 10 }}>
              {myFoods.map((x) => x.kind === "food" ? (
                <MyFoodRow key={x.food.id} food={x.food} nutri={nutri} usage={usage.get(x.food.id)} onOpen={() => setSel({ item: { type: "food", food: x.food, id: x.food.id } })} onAdd={() => pushFood(x.food)}
                  onEdit={() => onEditFood(x.food)} onRemove={() => removeFood(x.food)}
                  extra={<button className={`star-btn${x.food.favorite ? " on" : ""}`} aria-pressed={x.food.favorite} aria-label={x.food.favorite ? "Unstar" : "Star"} onClick={() => toggleFav(x.food.id, "food", !x.food.favorite)}><Star on={x.food.favorite} /></button>} />
              ) : (
                <div key={x.recipe.id} className="list-row rec-row">
                  <button className="rec-main" onClick={() => setSel({ item: { type: "recipe", recipe: x.recipe } })}>
                    <strong>{x.recipe.name}</strong> <span className="tag-recipe">Recipe</span>
                    <span className="small muted" style={{ display: "block" }}><MacroSub fire m={perServing(x.recipe, nutri.foods)} amount={`1 serving${x.recipe.servings !== 1 ? ` (makes ${fmtG(x.recipe.servings)})` : ""}`} /></span>
                    <span className="small muted" style={{ display: "block" }}>{x.last ? `Last logged ${x.last === todayYmd() ? "today" : new Date(`${x.last}T12:00:00`).toLocaleDateString("en-IE", { day: "numeric", month: "short" })}` : "Not logged recently"}</span>
                  </button>
                  <button className={`star-btn${x.recipe.favorite ? " on" : ""}`} aria-pressed={x.recipe.favorite} aria-label={x.recipe.favorite ? "Unstar" : "Star"} onClick={() => toggleFav(x.recipe.id, "recipe", !x.recipe.favorite)}><Star on={x.recipe.favorite} /></button>
                  <button className="add-btn" onClick={() => pushRecipe(x.recipe)} aria-label={`Add ${x.recipe.name} to the plate`}><PlusIcon /></button>
                </div>
              ))}
            </div>
          ))}
          {tab === "recipes" && (recipes.length === 0 ? (
            <div className="empty" style={{ marginTop: 10 }}>
              <p>Save meals you make often, like your porridge or a batch of chilli, and log them in one go.</p>
              <button className="btn" onClick={onNewRecipe}>New recipe</button>
            </div>
          ) : (
            <div className="panel list-panel" style={{ marginTop: 10 }}>
              {recipes.map((r) => {
                const ps = perServing(r, nutri.foods);
                return (
                  <div key={r.id} className="list-row rec-row">
                    <button className="rec-main" onClick={() => setSel({ item: { type: "recipe", recipe: r } })}>
                      <strong>{r.name}</strong>
                      <span className="small muted" style={{ display: "block" }}><MacroSub fire m={ps} amount={`1 serving${r.servings !== 1 ? ` (makes ${fmtG(r.servings)})` : ""}`} /></span>
                    </button>
                    <button className={`star-btn${r.favorite ? " on" : ""}`} aria-pressed={r.favorite} aria-label={r.favorite ? "Unstar" : "Star"} onClick={() => toggleFav(r.id, "recipe", !r.favorite)}><Star on={r.favorite} /></button>
                    <button className="add-btn" onClick={() => pushRecipe(r)} aria-label={`Add ${r.name} to the plate`}><PlusIcon /></button>
                  </div>
                );
              })}
            </div>
          ))}
        </>
      )}
    </>
  );

  // Remove one of your foods: hidden from search and My foods, past logs keep their numbers
  async function removeFood(f: Food) {
    setNutri((n) => ({ ...n, foods: n.foods.map((x) => (x.id === f.id ? { ...x, archived: true } : x)) }));
    try { await setFoodFlags(f.id, { archived: true }); }
    catch { setNutri((n) => ({ ...n, foods: n.foods.map((x) => (x.id === f.id ? { ...x, archived: false } : x)) })); }
  }

  async function toggleFav(id: string, kind: "food" | "recipe", on: boolean) {
    setNutri((n) => (kind === "food" ? { ...n, foods: n.foods.map((f) => (f.id === id ? { ...f, favorite: on } : f)) } : { ...n, recipes: n.recipes.map((r) => (r.id === id ? { ...r, favorite: on } : r)) }));
    try { await (kind === "food" ? setFoodFlags(id, { favorite: on }) : setRecipeFavorite(id, on)); } catch { /* shows next refresh */ }
  }

  const logLabel = busy ? "Logging…" : items.length ? `Log ${items.length}` : "Log foods";

  if (!desktop) {
    const searching = !sel && !quick;
    return (
      <div className={`food-add fa-sheet${view === "plate" ? " show-plate" : ""}`}>
        <div className="fa-top">
          <button className="fa-x" onClick={cancel} aria-label={items.length ? "Discard the plate and close" : "Close"}>✕</button>
          <button className={`fa-time num${timeOpen ? " on" : ""}`} onClick={() => setTimeOpen((o) => !o)} aria-label={`Time ${time}. Change`}>{time}</button>
          <div className="fa-macros" aria-label="Day so far including the plate">
            <MiniBar label="kcal" v={total.kcal} t={target?.kcal ?? null} cls="k" />
            <MiniBar label="F" v={total.fat} t={target?.fat ?? null} cls="f" />
            <MiniBar label="P" v={total.protein} t={target?.protein ?? null} cls="p" />
            <MiniBar label="C" v={total.carbs} t={target?.carbs ?? null} cls="c" />
          </div>
          <button className={`fa-plate-pill${view === "plate" ? " on" : ""}${items.length ? " full" : ""}`} onClick={() => { setTimeOpen(false); setView((v) => (v === "plate" ? "search" : "plate")); }} aria-label={view === "plate" ? "Back to search" : `Your plate, ${items.length} food${items.length === 1 ? "" : "s"}`} aria-pressed={view === "plate"}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M7 3v8M5 3v4a2 2 0 0 0 4 0V3M7 11v10M16 21V3c-2 1.5-3 4-3 7v4h3" /></svg>
            {items.length > 0 && <span className="fa-count">{items.length}</span>}
          </button>
        </div>
        <TimeSheet open={timeOpen} value={time} onPick={setTime} onClose={() => setTimeOpen(false)} title={`Log at · ${dayName(day)}`} />

        {/* Behind: the plate */}
        <div className="fa-body fa-plate" hidden={view !== "plate"}>{plate}</div>

        {/* In front: search, lists and amounts */}
        <div className="fa-body fa-search" hidden={view === "plate"}>
          {searching && (
            <div className="fa-tabs" role="toolbar" aria-label="Ways to add">
              <button onClick={() => setScanReq((n) => n + 1)}>Scan</button>
              <button className={!query.trim() && tab === "saved" ? "on" : ""} aria-pressed={!query.trim() && tab === "saved"} onClick={() => { setQuery(""); setTab("saved"); }}>My foods</button>
              <button onClick={() => setQuick(true)}>Quick add</button>
              <button onClick={() => onNewFood(query.trim())}>New food</button>
              <button onClick={onNewRecipe}>New recipe</button>
            </div>
          )}
          {picker}
        </div>

        {view === "plate" ? (
          <div className="fa-dock">
            <button className="fa-search-stub" onClick={() => { setView("search"); setFocusReq((n) => n + 1); }}>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
              Search for a food
            </button>
            <button className="fa-log" disabled={!allValid || busy || !isTime(time)} onClick={logPlate}>{logLabel}</button>
          </div>
        ) : searching ? (
          <div className="fa-dock">
            <div className="fa-dock-box" ref={setDock} />
            <button className="fa-log" disabled={!allValid || busy || !isTime(time)} onClick={logPlate}>{logLabel}</button>
          </div>
        ) : null}
      </div>
    );
  }

  if (docked) {
    // Keyboard: arrows move between the search box and the result rows; Enter opens a row, + adds it as usual
    const dockKeys = (e: KeyboardEvent<HTMLElement>) => {
      const root = e.currentTarget;
      const rows = [...root.querySelectorAll<HTMLElement>(".list-panel .rec-main, .list-panel > button.list-row")];
      const input = root.querySelector<HTMLInputElement>("input[type=search]");
      const i = rows.indexOf(document.activeElement as HTMLElement);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (!rows.length) return;
        e.preventDefault();
        const next = e.key === "ArrowDown" ? (i < 0 ? 0 : Math.min(rows.length - 1, i + 1)) : i <= 0 ? -1 : i - 1;
        (next < 0 ? input : rows[next])?.focus();
        if (next >= 0) rows[next].scrollIntoView({ block: "nearest" });
      } else if (e.key === "+" && i >= 0) {
        e.preventDefault();
        rows[i].parentElement?.querySelector<HTMLButtonElement>(".add-btn")?.click();
      }
    };
    return (
      <section className="panel food-dock-add" aria-label="Add food" onKeyDown={dockKeys}>
        <div className="fda-head">
          <h2>Add food</h2>
          <HourPicker value={time} onChange={setTime} title={`Log at · ${dayName(day)}`} />
        </div>
        {added && <p className="ok small" role="status">{added}</p>}
        {error && <p className="error">{error}</p>}
        {picker}
        <p className="fda-keys muted small" aria-hidden="true"><kbd>/</kbd> search · <kbd>↑</kbd><kbd>↓</kbd> choose · <kbd>Enter</kbd> set amount · <kbd>+</kbd> add as usual</p>
      </section>
    );
  }

  return (
    <div className="food-add">
      <div className="editor-bar">
        <div>
          <h1>Log food</h1>
          <p className="muted small">{dayName(day)}</p>
        </div>
      </div>
      <div className="cols plate-cols">
        <div className="col plate-col">{plate}</div>
        <div className="col">{picker}</div>
      </div>
      {items.length > 0 && !desktop && (
        <div className="save-bar plate-float">
          <button className="btn primary block" disabled={!allValid || busy || !isTime(time)} onClick={logPlate}>
            {busy ? "Logging…" : `Log ${items.length} food${items.length === 1 ? "" : "s"} at ${time} · ${fmtKcal(plateMacros.kcal)} kcal`}
          </button>
        </div>
      )}
    </div>
  );
}

function MiniBar({ label, v, t, cls }: { label: string; v: number; t: number | null; cls: string }) {
  const over = t != null && v > t * 1.05;
  return (
    <div className="mini">
      <span className="small num"><strong>{cls === "k" ? fmtKcal(v) : Math.round(v)}</strong>{t != null && <span className="muted"> / {cls === "k" ? fmtKcal(t) : t}</span>} {label}</span>
      <div className="tbar-track"><div className={`tbar-fill ${cls}${over ? " over" : ""}`} style={{ width: `${t ? Math.min(100, (v / t) * 100) : 0}%` }} /></div>
    </div>
  );
}

function QuickAdd({ onAdd, onCancel }: { onAdd: (name: string, m: Macros) => void; onCancel: () => void }) {
  const [name, setName] = useState("");
  const [v, setV] = useState<MacroForm>(() => macroForm(null));
  const k = formKcal(v);
  const p = num(v.protein) ?? 0, c = num(v.carbs) ?? 0, f = num(v.fat) ?? 0;
  return (
    <section className="panel amount-panel">
      <button className="link small" onClick={onCancel}>‹ Back</button>
      <h2 style={{ marginTop: 8 }}>Quick add</h2>
      <p className="muted small">For a meal out or anything you don't want to look up.</p>
      <label className="field" style={{ marginTop: 10 }}>
        <span>Name (optional)</span>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Chicken wrap from the canteen" />
      </label>
      <div style={{ marginTop: 10 }}><MacroInputs v={v} set={setV} /></div>
      <button className="btn primary block" style={{ marginTop: 12 }} disabled={k == null || k <= 0} onClick={() => k != null && onAdd(name.trim() || "Quick add", { kcal: k, protein: p, carbs: c, fat: f })}>
        {k != null && k > 0 ? `Add ${fmtKcal(k)} kcal to plate` : "Add to plate"}
      </button>
    </section>
  );
}
