// Branded food search via Open Food Facts (Irish products first, then UK). Signed-in users only (verify_jwt).
// POST { q } for a quick text search, { q, deep: true } for a slower, wider one (the classic search, which matches
// differently, plus products not tagged as sold here), or { code } for a barcode. Returns per-100 g values (per 100 ml for liquids).
const UA = "TrainingLog/1.0 (personal training app)";
const FIELDS = "code,product_name,product_name_en,generic_name,brands,nutriments,serving_size,serving_quantity,serving_quantity_unit,quantity,product_quantity,product_quantity_unit,nutrition_data_per";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type P = Record<string, unknown>;
const num = (v: unknown) => { const n = typeof v === "number" ? v : parseFloat(String(v ?? "")); return Number.isFinite(n) ? n : null; };
const r1 = (n: number) => Math.round(n * 10) / 10;

/** Search-a-licious gives brands as taxonomy ids ("xx:dublin-meat-co", "xx:Aunt Bessie's"): back to a name. */
export function tidyBrand(v: unknown): string | null {
  let b = String(v ?? "").trim().replace(/^[a-z]{2}:/, "").trim();
  if (!b) return null;
  if (!/[A-Z]/.test(b)) b = b.replace(/-s(?=-|$)/g, "'s").replace(/[-_]+/g, " ").replace(/\s+/g, " ").replace(/(^|\s)(\p{L})/gu, (_, a, c) => a + c.toUpperCase());
  return b;
}
/** Words for loose matching: lower case, no accents or apostrophes ("Walsh's" → "walshs") */
const words = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/['’`]/g, "").split(/[^a-z0-9]+/).filter(Boolean);
const stem = (w: string) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w);
/** How many of the query words appear in a product's name and brand, allowing plurals, possessives and word starts */
function hits(q: string[], text: string): number {
  const ws = words(text);
  return q.filter((t) => ws.some((w) => w.startsWith(t) || stem(w) === stem(t) || (t.length >= 4 && stem(t).startsWith(stem(w)) && w.length >= 4))).length;
}
/** A text field that may come back as a string or as { main, en, … } per language. */
const text = (v: unknown) => (v && typeof v === "object" ? String((v as P).en ?? (v as P).main ?? Object.values(v as P)[0] ?? "") : String(v ?? "")).trim();

function toFood(p: P) {
  const nu = (p.nutriments ?? {}) as P;
  let kcal = num(nu["energy-kcal_100g"]);
  if (kcal == null) { const kj = num(nu["energy-kj_100g"]) ?? num(nu["energy_100g"]); if (kj != null) kcal = kj / 4.184; }
  const name = text(p.product_name) || text(p.product_name_en) || text(p.generic_name);
  if (kcal == null || !name || !p.code) return null;
  const brands = Array.isArray(p.brands) ? p.brands : String(p.brands ?? "").split(",");
  const brand = tidyBrand(brands[0]);
  let sq = num(p.serving_quantity);
  const unit = String(p.serving_quantity_unit ?? "g").toLowerCase();
  let label = sq && sq > 0 && p.serving_size ? String(p.serving_size).slice(0, 40) : null;
  if (!(sq && sq > 0)) {
    // No serving on the label data: try the pack size, e.g. "6 x 62 g" or "8 wraps" in a 496 g pack
    const q = String(p.quantity ?? "");
    const multi = q.match(/(\d+)\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*(g|ml)\b/i);
    const count = q.match(/^\s*(\d+)\s+([a-z]+)/i);
    const pq = num(p.product_quantity);
    if (multi) { sq = parseFloat(multi[2].replace(",", ".")); label = `1 (${sq} ${multi[3].toLowerCase()})`; }
    else if (count && pq && +count[1] > 1 && +count[1] <= 48 && !/^(g|kg|ml|l|cl|oz)$/i.test(count[2])) {
      sq = Math.round((pq / +count[1]) * 10) / 10;
      label = `1 ${count[2].toLowerCase().replace(/ies$/, "y").replace(/s$/, "")}`;
    }
  }
  // Liquid when the label is per 100 ml, or the pack or serving is sold by volume (1 L, 330 ml, 50 cl)
  const per = String(p.nutrition_data_per ?? "").toLowerCase();
  const liquid = per === "100ml" || unit === "ml" || String(p.product_quantity_unit ?? "").toLowerCase() === "ml" ||
    /\d\s*(ml|cl|l|litres?|liters?)\b/i.test(String(p.quantity ?? ""));
  return {
    ref: String(p.code), name, brand, barcode: String(p.code), liquid,
    kcal: Math.round(kcal), protein: r1(num(nu.proteins_100g) ?? 0), carbs: r1(num(nu.carbohydrates_100g) ?? 0), fat: r1(num(nu.fat_100g) ?? 0),
    fibre: num(nu.fiber_100g) == null ? null : r1(num(nu.fiber_100g)!),
    // Alcohol: Open Food Facts gives % by volume; ethanol weighs 0.789 g/ml, so grams per 100 ml = ABV × 0.789
    ...((num(nu.alcohol_100g) ?? 0) > 0.5 ? { alcohol: r1(num(nu.alcohol_100g)! * 0.789) } : {}),
    serving_g: sq && sq > 0 && (unit === "g" || unit === "ml") ? sq : null,
    serving_label: sq && sq > 0 && (unit === "g" || unit === "ml") ? label : null,
  };
}

// Quick search: Search-a-licious (search.openfoodfacts.org; the country field is `countries` since Dec 2026, it was
// `countries_tags`). Deep search: the classic world.openfoodfacts.org search, which matches words differently and often
// finds products the quick one misses. Each request gives up after a few seconds so one slow service can't hang the app.
async function sal(q: string, country: string | null, size: number): Promise<P[]> {
  const query = country ? `(${q}) AND countries:"en:${country}"` : q;
  const url = `https://search.openfoodfacts.org/search?q=${encodeURIComponent(query)}&page_size=${size}&langs=en&fields=${FIELDS}`;
  const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error(`search-a-licious ${r.status}`);
  return ((await r.json()).hits ?? []) as P[];
}

async function legacy(q: string, country: string | null, size: number): Promise<P[]> {
  const params = new URLSearchParams({ search_terms: q, search_simple: "1", action: "process", json: "1", page_size: String(size), fields: FIELDS, sort_by: "unique_scans_n" });
  if (country) { params.set("tagtype_0", "countries"); params.set("tag_contains_0", "contains"); params.set("tag_0", country); }
  const r = await fetch(`https://world.openfoodfacts.org/cgi/search.pl?${params}`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error(`classic search ${r.status}`);
  return ((await r.json()).products ?? []) as P[];
}

/** Run the searches together and keep them in this order: Irish first, then UK, then anywhere. */
async function gather(label: string, jobs: [string, Promise<P[]>][]) {
  const done = await Promise.allSettled(jobs.map((j) => j[1]));
  const counts: string[] = [];
  const out: P[] = [];
  done.forEach((d, i) => {
    if (d.status === "fulfilled") { out.push(...d.value); counts.push(`${jobs[i][0]} ${d.value.length}`); }
    else { counts.push(`${jobs[i][0]} failed`); console.error(`food-search ${jobs[i][0]}: ${d.reason instanceof Error ? d.reason.message : d.reason}`); }
  });
  console.log(`food-search ${label}: ${counts.join(", ")}`);
  if (done.every((d) => d.status === "rejected")) throw new Error("Open Food Facts didn't answer");
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const { q, code, deep } = await req.json().catch(() => ({}));
    if (code && /^\d{6,14}$/.test(String(code))) {
      const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}?fields=${FIELDS}`, { headers: { "User-Agent": UA } });
      const j = r.ok ? await r.json() : null;
      const f = j?.product ? toFood({ ...j.product, code }) : null;
      return Response.json({ results: f ? [f] : [] }, { headers: cors });
    }
    const term = String(q ?? "").trim().slice(0, 80).replace(/['’`]/g, "").replace(/["\\:()[\]{}^~*?!+\-]/g, " ").replace(/\s+/g, " ").trim();
    if (term.length < 2) return Response.json({ results: [] }, { headers: cors });
    const found = deep
      ? await gather(`deep "${term}"`, [["classic IE", legacy(term, "ireland", 40)], ["classic UK", legacy(term, "united-kingdom", 30)], ["classic world", legacy(term, null, 30)]])
      : await gather(`"${term}"`, [["IE", sal(term, "ireland", 40)], ["UK", sal(term, "united-kingdom", 30)], ["world", sal(term, null, 30)]]).catch(async (e) => {
          console.error(`food-search: quick search down (${e.message}); trying the classic search`);
          return gather(`fallback "${term}"`, [["classic IE", legacy(term, "ireland", 30)], ["classic UK", legacy(term, "united-kingdom", 20)]]);
        });
    const seen = new Set<string>();
    const results = [];
    for (const p of found) {
      const f = toFood(p);
      if (!f || seen.has(f.ref)) continue;
      seen.add(f.ref);
      results.push(f);
    }
    // Few results for several words (often a brand the quick search doesn't match, like "Walshs blaa"):
    // also look for any of the words, then keep products whose name or brand has most of them
    const qw = words(term);
    if (!deep && results.length < 6 && qw.length >= 2) {
      const anyOf = qw.map((w) => (stem(w) !== w ? `(${w} OR ${stem(w)})` : w)).join(" OR ");
      const more = await gather(`any "${term}"`, [["IE any", sal(`(${anyOf})`, "ireland", 60)], ["UK any", sal(`(${anyOf})`, "united-kingdom", 40)], ["world any", sal(`(${anyOf})`, null, 40)]]).catch(() => [] as P[]);
      const need = Math.max(1, qw.length - 1);
      const scored = more.map((p) => ({ f: toFood(p), i: 0 })).filter((x): x is { f: NonNullable<ReturnType<typeof toFood>>; i: number } => x.f != null && !seen.has(x.f.ref))
        .map((x, i) => ({ ...x, i, n: hits(qw, `${x.f.name} ${x.f.brand ?? ""}`) }))
        .filter((x) => x.n >= need)
        .sort((a, b) => b.n - a.n || a.i - b.i);
      for (const x of scored) { if (seen.has(x.f.ref)) continue; seen.add(x.f.ref); results.push(x.f); }
    }
    return Response.json({ results }, { headers: cors });
  } catch (e) {
    console.error(`food-search failed: ${e instanceof Error ? e.message : e}`);
    return Response.json({ error: String(e instanceof Error ? e.message : e) }, { status: 502, headers: cors });
  }
});
