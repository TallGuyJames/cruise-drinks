// Drinks library data. Reads www/data/recipes.json once and caches it.
// Recipe schema: see docs/CONTRACT.md.

let cache = null;

// Returns Promise<Recipe[]>.
export function loadRecipes() {
  if (!cache) {
    cache = fetch(new URL("../data/recipes.json", import.meta.url))
      .then((r) => {
        if (!r.ok) throw new Error("recipes.json: HTTP " + r.status);
        return r.json();
      })
      .then((list) => (Array.isArray(list) ? list : []))
      .catch((e) => { cache = null; throw e; });
  }
  return cache;
}

// query: free text matched against name, ingredient items and tags (case-insensitive).
// filters: { category?: string, alcoholic?: boolean, tag?: string }. Returns Promise<Recipe[]> sorted by name.
export async function search(query = "", filters = {}) {
  const q = String(query).trim().toLowerCase();
  const list = await loadRecipes();
  return list
    .filter((r) => filters.category === undefined || r.category === filters.category)
    .filter((r) => filters.alcoholic === undefined || r.alcoholic === filters.alcoholic)
    .filter((r) => filters.tag === undefined || (r.tags || []).includes(filters.tag))
    .filter((r) => !q || [r.name, ...(r.tags || []), ...(r.ingredients || []).map((i) => i.item)]
      .some((s) => String(s).toLowerCase().includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// Returns Promise<Recipe | null>.
export async function getById(id) {
  return (await loadRecipes()).find((r) => r.id === id) || null;
}
