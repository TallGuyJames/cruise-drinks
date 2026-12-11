import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { filterRecipes, queryWords, ingredientLine, fmtAmount } from "../www/js/recipes.js";
import * as M from "../www/js/model.js";

const R = [
  { id: "mojito", name: "Mojito", category: "cocktail", alcoholic: true,
    ingredients: [{ amount: 2, unit: "oz", item: "white rum" }, { amount: 8, unit: "", item: "mint leaves" }], tags: ["rum", "classic"] },
  { id: "virgin-mojito", name: "Virgin Mojito", category: "cocktail", alcoholic: false,
    ingredients: [{ amount: 8, unit: "", item: "mint leaves" }, { amount: 4, unit: "oz", item: "soda water" }], tags: ["mocktail"] },
  { id: "pina-colada", name: "Piña Colada", category: "cocktail", alcoholic: true,
    ingredients: [{ amount: 2, unit: "oz", item: "white rum" }, { amount: 1.5, unit: "oz", item: "cream of coconut" }], tags: ["Tropical"] },
  { id: "lager", name: "Lager", category: "beer", alcoholic: true }, // no ingredients, tags, steps
  { id: "iced-tea", name: "Iced Tea", category: "other", alcoholic: false, ingredients: null, tags: "not-an-array" }
];
const names = (list) => list.map((r) => r.id);

test("empty query returns everything sorted by name, without mutating input", () => {
  const before = names(R);
  assert.deepEqual(names(filterRecipes(R)), ["iced-tea", "lager", "mojito", "pina-colada", "virgin-mojito"]);
  assert.deepEqual(names(filterRecipes(R, "   ")), names(filterRecipes(R, "")));
  assert.deepEqual(names(R), before);
});

test("matches name, tag and ingredient, case-insensitive and trimmed", () => {
  assert.deepEqual(names(filterRecipes(R, "  MOJITO ")), ["mojito", "virgin-mojito"]);
  assert.deepEqual(names(filterRecipes(R, "mocktail")), ["virgin-mojito"]);
  assert.deepEqual(names(filterRecipes(R, "coconut")), ["pina-colada"]);
  assert.deepEqual(names(filterRecipes(R, "tropical")), ["pina-colada"]);
  assert.deepEqual(names(filterRecipes(R, "zzz")), []);
});

test("multi-word query is an AND across fields", () => {
  assert.deepEqual(names(filterRecipes(R, "rum mint")), ["mojito"]);
  assert.deepEqual(names(filterRecipes(R, "mint   soda")), ["virgin-mojito"]);
  assert.deepEqual(names(filterRecipes(R, "rum soda")), []);
});

test("accents are ignored both ways", () => {
  assert.deepEqual(names(filterRecipes(R, "pina")), ["pina-colada"]);
  assert.deepEqual(names(filterRecipes(R, "PIÑA")), ["pina-colada"]);
});

test("filters: category, alcoholic, tag, ids; combined with a query", () => {
  assert.deepEqual(names(filterRecipes(R, "", { category: "beer" })), ["lager"]);
  assert.deepEqual(names(filterRecipes(R, "", { alcoholic: false })), ["iced-tea", "virgin-mojito"]);
  assert.deepEqual(names(filterRecipes(R, "", { tag: "tropical" })), ["pina-colada"]);
  assert.deepEqual(names(filterRecipes(R, "", { ids: ["lager", "mojito", "gone"] })), ["lager", "mojito"]);
  assert.deepEqual(names(filterRecipes(R, "", { ids: new Set(["iced-tea"]) })), ["iced-tea"]);
  assert.deepEqual(names(filterRecipes(R, "", { ids: [] })), []);
  assert.deepEqual(names(filterRecipes(R, "mojito", { alcoholic: true, category: "cocktail" })), ["mojito"]);
  // undefined/null filters mean "any"
  assert.equal(filterRecipes(R, "", { category: undefined, alcoholic: undefined, tag: null, ids: null }).length, R.length);
  assert.equal(filterRecipes(R, "", null).length, R.length);
});

test("tolerates junk input and missing optional fields", () => {
  assert.deepEqual(filterRecipes(null, "x"), []);
  assert.deepEqual(names(filterRecipes([null, 5, { id: "a", name: "A" }], "a")), ["a"]);
  assert.deepEqual(names(filterRecipes(R, "lager")), ["lager"]);
  assert.deepEqual(names(filterRecipes([{ id: "n", name: "N", ingredients: [null, { amount: 1 }] }], "n")), ["n"]);
  assert.deepEqual(queryWords(null), []);
  assert.deepEqual(queryWords(" Rum  Mint "), ["rum", "mint"]);
});

test("ingredientLine and fmtAmount", () => {
  assert.equal(ingredientLine({ amount: 1.5, unit: "oz", item: "white rum" }), "1 1/2 oz white rum");
  assert.equal(ingredientLine({ amount: 0.75, unit: "oz", item: "lime juice" }), "3/4 oz lime juice");
  assert.equal(ingredientLine({ amount: 8, unit: "", item: "mint leaves" }), "8 mint leaves");
  assert.equal(ingredientLine({ unit: "", item: "ice" }), "ice");
  assert.equal(ingredientLine(null), "");
  assert.equal(fmtAmount(2), "2");
  assert.equal(fmtAmount(0.25), "1/4");
  assert.equal(fmtAmount(0.4), "0.4");
  assert.equal(fmtAmount(1.999), "2");
});

test("recipes.json follows the schema and ids are unique", () => {
  const list = JSON.parse(readFileSync(new URL("../www/data/recipes.json", import.meta.url), "utf8"));
  assert.ok(Array.isArray(list) && list.length > 0);
  const seen = new Set();
  for (const r of list) {
    assert.match(r.id, /^[a-z0-9]+(-[a-z0-9]+)*$/, "kebab id: " + r.id);
    assert.ok(!seen.has(r.id), "duplicate id: " + r.id);
    seen.add(r.id);
    assert.ok(typeof r.name === "string" && r.name.trim(), r.id + " name");
    assert.ok(M.CATEGORIES.includes(r.category), r.id + " category");
    assert.equal(typeof r.alcoholic, "boolean", r.id + " alcoholic");
  }
  // A real search over the real data: every recipe can be found by its own name.
  for (const r of list) assert.ok(filterRecipes(list, r.name).some((x) => x.id === r.id), "findable: " + r.id);
});

test("model favorites: toggleFavorite / isFavorite", () => {
  const s0 = M.createState(Date.UTC(2026, 11, 10, 14), (() => { let n = 0; return () => "id-" + (++n); })());
  const s1 = M.toggleFavorite(s0, "mojito");
  assert.deepEqual(s0.favorites, [], "input not mutated");
  assert.deepEqual(s1.favorites, ["mojito"]);
  assert.equal(M.isFavorite(s1, "mojito"), true);
  assert.equal(M.isFavorite(s1, "lager"), false);
  const s2 = M.toggleFavorite(M.toggleFavorite(s1, "lager"), "mojito");
  assert.deepEqual(s2.favorites, ["lager"]);
  assert.equal(M.toggleFavorite(s0, ""), s0, "invalid id ignored");
  assert.equal(M.toggleFavorite(s0, 42), s0);
  const full = { ...s0, favorites: Array.from({ length: M.LIMITS.favorites }, (_, i) => "r" + i) };
  assert.equal(M.toggleFavorite(full, "one-more"), full, "capped");
  assert.equal(M.toggleFavorite(full, "r0").favorites.length, M.LIMITS.favorites - 1, "can still remove when full");
});

test("renamed recipes are still found by their old names (via tags)", () => {
  const list = JSON.parse(readFileSync(new URL("../www/data/recipes.json", import.meta.url), "utf8"));
  const find = (q) => filterRecipes(list, q).map((r) => r.id);
  for (const q of ["dark and stormy", "Dark 'n' Stormy", "dark n stormy"]) assert.ok(find(q).includes("dark-n-stormy"), q);
  for (const q of ["painkiller", "pain killer", "Pain-Killer"]) assert.ok(find(q).includes("painkiller"), q);
  for (const q of ["arnold palmer", "arnoldpalmer"]) assert.ok(find(q).includes("arnold-palmer"), q);
  const byId = Object.fromEntries(list.map((r) => [r.id, r]));
  assert.equal(byId["dark-n-stormy"].name, "Rum and Ginger Beer");
  assert.equal(byId["painkiller"].name, "Tropical Rum Cream");
  assert.equal(byId["arnold-palmer"].name, "Half and Half Iced Tea");
});

test("recipe categories: mocktails are their own category; no alcoholic mocktail or alcohol-free cocktail", () => {
  const list = JSON.parse(readFileSync(new URL("../www/data/recipes.json", import.meta.url), "utf8"));
  const byId = Object.fromEntries(list.map((r) => [r.id, r]));
  for (const r of list) {
    if (r.category === "mocktail") assert.equal(r.alcoholic, false, r.id);
    if (r.category === "cocktail") assert.equal(r.alcoholic, true, r.id);
  }
  assert.ok(list.filter((r) => r.category === "mocktail").length >= 8);
  assert.equal(byId["irish-coffee"].category, "cocktail");
  assert.equal(byId["hard-cider"].category, "beer");
  assert.equal(byId["hard-seltzer"].category, "beer");
  for (const id of ["shandy", "hard-seltzer", "wine-spritzer", "vodka-soda"]) assert.ok(!byId[id].tags.includes("light"), id);
  assert.deepEqual(byId["hot-toddy"].tags, ["whiskey", "hot"]);
});
