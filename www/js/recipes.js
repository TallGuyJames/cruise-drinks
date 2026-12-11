// Drinks library data. Reads www/data/recipes.json once and caches it.
// Recipe schema: see docs/CONTRACT.md. The pure helpers (filterRecipes, queryWords, ingredientLine)
// work on any array, so tests can call them without fetch.

let cache = null;

// Returns Promise<Recipe[]>. Entries without an id or name are dropped.
export function loadRecipes() {
  if (!cache) {
    cache = fetch(new URL("../data/recipes.json", import.meta.url))
      .then((r) => {
        if (!r.ok) throw new Error("recipes.json: HTTP " + r.status);
        return r.json();
      })
      .then((list) => (Array.isArray(list) ? list.filter((r) => r && typeof r === "object" && r.id && r.name) : []))
      .catch((e) => { cache = null; throw e; });
  }
  return cache;
}

// Lowercase without accents, so "pina" finds "Piña Colada".
const fold = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const arr = (x) => (Array.isArray(x) ? x : []);

// "  Piña  COLADA " -> ["pina", "colada"]. Quote marks are dropped: "Dark 'n' Stormy" -> dark, n, stormy.
export function queryWords(query) {
  return fold(query).replace(/['\u2018\u2019"\u201c\u201d]/g, "").split(/\s+/).filter(Boolean);
}

// Everything a query can match, folded: name, tags, ingredient items. Hyphenated tags also count
// without hyphens, so the tag "pain-killer" finds "painkiller" as well as "pain killer".
function recipeText(r) {
  const tags = arr(r.tags).filter((t) => typeof t === "string");
  return [r.name, ...tags, ...tags.filter((t) => t.includes("-")).map((t) => t.replace(/-/g, "")),
    ...arr(r.ingredients).map((i) => i && i.item)]
    .filter((s) => s != null && s !== "").map(fold).join("\n");
}

// Pure search. Every query word must appear in the name, a tag or an ingredient (AND).
// filters: { category?, alcoholic?: boolean, tag?, ids?: Set|string[] (e.g. favorites) }.
// Returns a new array sorted by name; never mutates list.
export function filterRecipes(list, query = "", filters = {}) {
  const words = queryWords(query);
  const f = filters || {};
  const ids = f.ids == null ? null : f.ids instanceof Set ? f.ids : new Set(f.ids);
  const tag = f.tag == null ? null : fold(f.tag);
  return arr(list).filter((r) => {
    if (!r || typeof r !== "object") return false;
    if (f.category != null && r.category !== f.category) return false;
    if (typeof f.alcoholic === "boolean" && !!r.alcoholic !== f.alcoholic) return false;
    if (tag !== null && !arr(r.tags).some((t) => fold(t) === tag)) return false;
    if (ids && !ids.has(r.id)) return false;
    if (!words.length) return true;
    const text = recipeText(r);
    return words.every((w) => text.includes(w));
  }).sort((a, b) => String(a.name ?? "").localeCompare(String(b.name ?? "")));
}

// query / filters as in filterRecipes. Returns Promise<Recipe[]> sorted by name.
export async function search(query = "", filters = {}) {
  return filterRecipes(await loadRecipes(), query, filters);
}

// Returns Promise<Recipe | null>.
export async function getById(id) {
  return (await loadRecipes()).find((r) => r.id === id) || null;
}

// {amount: 1.5, unit: "oz", item: "white rum"} -> "1 1/2 oz white rum". Tolerates missing fields.
export function ingredientLine(i) {
  if (!i || typeof i !== "object") return "";
  const amt = typeof i.amount === "number" && i.amount > 0 ? fmtAmount(i.amount) : "";
  return [amt, i.unit || "", i.item || ""].filter(Boolean).join(" ");
}

const FRACTIONS = { 0.13: "1/8", 0.25: "1/4", 0.33: "1/3", 0.5: "1/2", 0.67: "2/3", 0.75: "3/4" };

// 0.75 -> "3/4", 1.5 -> "1 1/2", 2 -> "2", 0.4 -> "0.4"
export function fmtAmount(n) {
  const whole = Math.floor(n);
  const frac = Math.round((n - whole) * 100) / 100;
  if (frac === 0) return String(whole);
  if (frac === 1) return String(whole + 1);
  if (FRACTIONS[frac]) return whole ? whole + " " + FRACTIONS[frac] : FRACTIONS[frac];
  return String(Math.round(n * 100) / 100);
}
