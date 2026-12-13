import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { DbFood, Food, Macros, NutritionData, Recipe } from "../../lib/nutrition";
import { foodByBarcode, foodUsage, loadFoodDb, lookupBarcode, matchScore, searchBranded, todayYmd } from "../../lib/nutrition";
import BarcodeScanner from "./BarcodeScanner";
import { defaultLine } from "./AmountPanel";
import { MacroSub, PlusIcon } from "./bits";

const Line = ({ m, amount }: { m: Macros; amount: string }) => <MacroSub m={m} amount={amount} fire />;

/** A result row: tap to choose an amount; with onAdd, a + puts it on the plate at its usual amount. */
function Row({ onOpen, onAdd, label, children }: { onOpen: () => void; onAdd?: () => void; label: string; children: ReactNode }) {
  if (!onAdd) return <button className="list-row" onClick={onOpen}>{children}<span className="muted" aria-hidden="true">›</span></button>;
  return (
    <div className="list-row rec-row">
      <button className="rec-main" onClick={onOpen}>{children}</button>
      <button className="add-btn" onClick={onAdd} aria-label={`Add ${label} to the plate`}><PlusIcon /></button>
    </div>
  );
}

const SOURCE: Record<Food["source"], string> = { custom: "Your label", off: "Open Food Facts", cofid: "McCance & Widdowson" };
function ago(day: string): string {
  const d = Math.round((new Date(`${todayYmd()}T12:00:00`).getTime() - new Date(`${day}T12:00:00`).getTime()) / 864e5);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : d < 7 ? `${d} days ago` : d < 60 ? `${Math.round(d / 7)} wk ago` : `${Math.round(d / 30)} mo ago`;
}

/** One of your own foods, with what you need to tell look-alikes apart (how often and when you last logged it,
 *  where its numbers came from) and a ⋯ for edit and remove. Removing hides it from search and lists; past logs keep it. */
export function MyFoodRow({ food, nutri, usage, onOpen, onAdd, onEdit, onRemove, extra }: {
  food: Food; nutri: NutritionData; usage: { uses: number; last: string } | undefined;
  onOpen: () => void; onAdd?: () => void; onEdit?: () => void; onRemove?: () => void; extra?: ReactNode;
}) {
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const used = usage ? `Logged ${usage.uses}× · last ${ago(usage.last)}` : "Not logged recently";
  return (
    <div className="my-food">
      <div className="list-row rec-row">
        <button className="rec-main" onClick={onOpen}>
          <strong>{food.name}</strong>{food.brand && <span className="muted"> · {food.brand}</span>}
          <span className="small muted" style={{ display: "block" }}><Line {...defaultLine({ type: "food", food, id: food.id }, nutri)} /></span>
          <span className="small muted mf-meta">{used} · {SOURCE[food.source]}{food.barcode ? " · barcode" : ""}</span>
        </button>
        {extra}
        {(onEdit || onRemove) && <button className={`icon-btn mf-more${menu ? " on" : ""}`} aria-expanded={menu} aria-label={`More for ${food.name}`} onClick={() => { setMenu((m) => !m); setConfirm(false); }}>⋯</button>}
        {onAdd && <button className="add-btn" onClick={onAdd} aria-label={`Add ${food.name} to the plate`}><PlusIcon /></button>}
      </div>
      {menu && (
        <div className="mf-actions">
          {onEdit && <button className="btn ghost small" onClick={onEdit}>Edit food</button>}
          {onRemove && <button className={`btn ghost small${confirm ? " danger" : ""}`} onClick={() => (confirm ? onRemove() : setConfirm(true))}>{confirm ? "Tap again to remove" : "Remove from my foods"}</button>}
          {confirm && <span className="small muted">Past logs keep it.</span>}
        </div>
      )}
    </div>
  );
}

export type Picked = { type: "food"; food: Food } | { type: "db"; db: DbFood } | { type: "recipe"; recipe: Recipe };


/** Search box over your foods (and recipes), the McCance & Widdowson reference foods, and Open Food Facts. */
export default function FoodSearch({ nutri, onPick, recipes = true, query, setQuery, autoFocus, onNewFood, autoScan, dock, scanRequest, focusRequest, onAdd, onEditFood, onRemoveFood }: {
  onEditFood?: (f: Food) => void;
  onRemoveFood?: (f: Food) => void;
  nutri: NutritionData;
  onPick: (p: Picked) => void;
  recipes?: boolean;
  query: string;
  setQuery: (q: string) => void;
  autoFocus?: boolean;
  onNewFood?: (name: string, barcode?: string) => void; // offered when a scanned barcode isn't found
  autoScan?: boolean; // open the camera straight away
  /** Phones: put the search box in this element (a bar docked above the keyboard) instead of above the results. */
  dock?: HTMLElement | null;
  /** Bump to open the camera, or to focus the box. */
  scanRequest?: number;
  focusRequest?: number;
  /** Show a + on each result that adds it straight to the plate. */
  onAdd?: (p: Picked) => void;
}) {
  const [scanning, setScanning] = useState(() => Boolean(autoScan) && typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia));
  const [scan, setScan] = useState<null | { code: string; busy?: boolean; missing?: boolean; error?: string }>(null);
  const canScan = typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (scanRequest && canScan) { setScan(null); setScanning(true); } }, [scanRequest, canScan]);
  useEffect(() => { if (focusRequest) inputRef.current?.focus(); }, [focusRequest]);

  async function onCode(code: string) {
    setScanning(false);
    const mine = foodByBarcode(nutri.foods, code);
    if (mine) { setScan(null); onPick({ type: "food", food: mine }); return; }
    setScan({ code, busy: true });
    try {
      const found = await lookupBarcode(code);
      if (found) { setScan(null); onPick({ type: "db", db: found }); }
      else setScan({ code, missing: true });
    } catch (e) {
      setScan({ code, error: e instanceof Error ? e.message : "Lookup failed." });
    }
  }
  const [db, setDb] = useState<DbFood[] | null>(null);
  const [dbErr, setDbErr] = useState(false);
  const [branded, setBranded] = useState<{ q: string; results: DbFood[]; deep: "busy" | "done" | "failed" } | null>(null);
  const [brandBusy, setBrandBusy] = useState(false);
  const [brandErr, setBrandErr] = useState<string | null>(null);
  const q = query.trim();

  useEffect(() => {
    if (q.length < 2 || db) return;
    loadFoodDb().then(setDb).catch(() => setDbErr(true));
  }, [q, db]);

  const usage = useMemo(() => foodUsage(nutri.log), [nutri.log]);
  const mine = useMemo(() => {
    if (q.length < 1) return [];
    const bonus = (s: number, extra: number) => (s < 0 ? -1 : s + extra);
    // Foods you actually log rise above look-alikes you don't, most-logged first
    const used = (id: string) => { const u = usage.get(id)?.uses ?? 0; return u ? 2 + Math.log2(1 + u) : 0; };
    const fs = nutri.foods.filter((f) => !f.archived).map((f) => ({ p: { type: "food", food: f } as Picked, s: bonus(matchScore(`${f.name} ${f.brand ?? ""}`, q), (f.favorite ? 1 : 0) + used(f.id)), u: usage.get(f.id)?.uses ?? 0 }));
    const rs = recipes ? nutri.recipes.map((r) => ({ p: { type: "recipe", recipe: r } as Picked, s: bonus(matchScore(r.name, q), 1), u: 0 })) : [];
    return [...fs, ...rs].filter((x) => x.s >= 0).sort((a, b) => b.s - a.s || b.u - a.u).slice(0, 12).map((x) => x.p);
  }, [nutri, q, recipes, usage]);

  const generic = useMemo(() => {
    if (!db || q.length < 2) return [];
    const have = new Set(nutri.foods.filter((f) => f.source === "cofid").map((f) => f.source_ref));
    return db.map((d) => ({ d, s: matchScore(d.name, q) })).filter((x) => x.s >= 0 && !have.has(x.d.ref)).sort((a, b) => b.s - a.s).slice(0, 25).map((x) => x.d);
  }, [db, q, nutri.foods]);

  async function findBranded() {
    if (q.length < 2) return;
    setBrandBusy(true);
    setBrandErr(null);
    // Products whose name and brand contain every word you typed come first; otherwise Irish, UK, then anywhere
    const rank = (list: DbFood[]) => {
      // Apostrophes ignored both sides, so "walshs" matches "Walsh's"
      const noApos = (t: string) => t.replace(/['’`]/g, "");
      const hit = (d: DbFood) => matchScore(noApos(`${d.name} ${d.brand ?? ""}`), noApos(q)) >= 0;
      return [...list.filter(hit), ...list.filter((d) => !hit(d))];
    };
    let quick: DbFood[] = [];
    try {
      quick = rank(await searchBranded(q));
      setBranded({ q, results: quick, deep: "busy" });
    } catch (e) {
      setBrandErr(e instanceof Error ? e.message : "Search failed.");
    } finally {
      setBrandBusy(false);
    }
    // Then look further with the classic search and add anything new underneath
    try {
      const more = await searchBranded(q, true);
      setBranded((b) => {
        if (b && b.q !== q) return b; // a newer search has started
        const base = b ? b.results : quick;
        const seen = new Set(base.map((d) => d.ref));
        const extra = rank(more.filter((d) => !seen.has(d.ref)));
        return { q, results: [...base, ...extra], deep: "done" };
      });
      setBrandErr(null);
    } catch {
      setBranded((b) => (b && b.q === q ? { ...b, deep: "failed" } : b ?? { q, results: quick, deep: "failed" }));
    }
  }

  const showBranded = branded && branded.q === q;
  const have = new Set(nutri.foods.filter((f) => f.source === "off").map((f) => f.source_ref));

  const box = (
  <form className={`food-search${dock ? " docked" : ""}`} role="search" onSubmit={(e) => { e.preventDefault(); findBranded(); }}>
      <input
        className="input"
        type="search"
        value={query}
        autoFocus={autoFocus}
        onChange={(e) => setQuery(e.target.value)}
        ref={inputRef}
        // Phones (not docked): once the keyboard is up, bring the box to the top so results show below it, above the keyboard
        onFocus={(e) => { if (dock) return; const el = e.currentTarget; if (window.matchMedia("(max-width: 1023px)").matches) window.setTimeout(() => { const top = el.getBoundingClientRect().top + window.scrollY - 12; window.scrollTo({ top, behavior: "smooth" }); }, 350); }}
        placeholder={dock ? "Search for a food" : "Search foods, e.g. porridge oats, Brennans"}
        aria-label="Search foods"
        enterKeyHint="search"
      />
      {canScan && (
        <button type="button" className="scan-btn" aria-label="Scan a barcode" onClick={() => { setScan(null); setScanning(true); }}>
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 7V5a1 1 0 0 1 1-1h2M17 4h2a1 1 0 0 1 1 1v2M20 17v2a1 1 0 0 1-1 1h-2M7 20H5a1 1 0 0 1-1-1v-2M8 8v8M11 8v8M14 8v8M17 8v8" /></svg>
        </button>
      )}
    </form>
  );

  return (
    <>
      {scanning && <BarcodeScanner onCode={onCode} onClose={() => setScanning(false)} />}
      {dock ? createPortal(box, dock) : dock === undefined ? box : null}
      {scan && (
        <div className={`panel scan-result${scan.missing || scan.error ? " warn" : ""}`}>
          {scan.busy ? <p className="small">Looking up {scan.code}…</p>
            : scan.error ? <p className="small error">{scan.error}</p>
            : (
              <>
                <p className="small"><strong>{scan.code}</strong> isn't in Open Food Facts yet.</p>
                {onNewFood && <button className="btn block" style={{ marginTop: 8 }} onClick={() => onNewFood("", scan.code)}>Add it from the label</button>}
                <p className="muted small" style={{ marginTop: 6 }}>Saved with its barcode, so it comes straight up next time you scan it.</p>
              </>
            )}
          {!scan.busy && <button className="link small" style={{ marginTop: 6 }} onClick={() => setScan(null)}>Dismiss</button>}
        </div>
      )}

      {q.length > 0 && (
        <>
          {mine.length > 0 && (
            <>
              <h3 className="group-h">Your foods{recipes ? " and recipes" : ""}</h3>
              <div className="panel list-panel">
                {mine.map((p) => p.type === "food" ? (
                  <MyFoodRow key={"food" + p.food.id} food={p.food} nutri={nutri} usage={usage.get(p.food.id)} onOpen={() => onPick(p)} onAdd={onAdd && (() => onAdd(p))}
                    onEdit={onEditFood && (() => onEditFood(p.food))} onRemove={onRemoveFood && (() => onRemoveFood(p.food))} />
                ) : p.type === "recipe" ? (
                  <Row key={"recipe" + p.recipe.id} onOpen={() => onPick(p)} onAdd={onAdd && (() => onAdd(p))} label={p.recipe.name}>
                    <span><strong>{p.recipe.name}</strong> <span className="chip">recipe</span><span className="small muted" style={{ display: "block" }}><Line {...defaultLine({ type: "recipe", recipe: p.recipe }, nutri)} /></span></span>
                  </Row>
                ) : null)}
              </div>
            </>
          )}

          {q.length >= 2 && (
            <>
              <h3 className="group-h">Basic foods <span className="small muted">McCance &amp; Widdowson</span></h3>
              {dbErr ? <p className="error">Couldn't load the food database. Check your connection.</p>
                : !db ? <p className="muted small">Loading…</p>
                : generic.length === 0 ? <p className="muted small">No basic foods match. Try fewer words, e.g. "oats" or "chicken".</p>
                : (
                  <div className="panel list-panel">
                    {generic.map((d) => (
                      <Row key={d.ref} onOpen={() => onPick({ type: "db", db: d })} onAdd={onAdd && (() => onAdd({ type: "db", db: d }))} label={d.name}>
                        <span>{d.name}<span className="small muted" style={{ display: "block" }}><Line {...defaultLine({ type: "food", food: d, id: null }, nutri)} /></span></span>
                      </Row>
                    ))}
                  </div>
                )}

              <h3 className="group-h">Branded foods <span className="small muted">Open Food Facts, Irish first</span></h3>
              {!showBranded ? (
                <button className="btn ghost block" disabled={brandBusy} onClick={findBranded}>{brandBusy ? "Searching…" : `Search branded foods for "${q}"`}</button>
              ) : branded!.results.length === 0 ? (
                branded!.deep === "busy"
                  ? <p className="muted small">Nothing yet. Looking further…</p>
                  : <p className="muted small">Nothing found. Try the brand and product, e.g. "Avonmore milk", scan the barcode, or add it as a new food from the label.</p>
              ) : (
                <div className="panel list-panel">
                  {branded!.results.map((d) => (
                    <Row key={d.ref} onOpen={() => onPick({ type: "db", db: d })} onAdd={onAdd && (() => onAdd({ type: "db", db: d }))} label={d.name}>
                      <span><strong>{d.name}</strong>{d.brand && <span className="muted"> · {d.brand}</span>}{have.has(d.ref) && <span className="chip" style={{ marginLeft: 6 }}>saved</span>}<span className="small muted" style={{ display: "block" }}><Line {...defaultLine({ type: "food", food: d, id: null }, nutri)} /></span></span>
                    </Row>
                  ))}
                </div>
              )}
              {showBranded && branded!.results.length > 0 && branded!.deep === "busy" && <p className="muted small" style={{ marginTop: 6 }}>Looking further for more matches…</p>}
              {brandErr && <p className="error">{brandErr}</p>}
              {showBranded && <p className="muted small" style={{ marginTop: 6 }}>Crowd-sourced data: check it against the label the first time you use it.</p>}
            </>
          )}
        </>
      )}
    </>
  );
}
