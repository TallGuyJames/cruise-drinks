// Drinks library page: search and filter recipes, view one, favorite it, or log it with "I had this".
import * as M from "./model.js";
import { boot, $, el, fmtMoney } from "./ui.js";
import { loadRecipes, filterRecipes, ingredientLine } from "./recipes.js";
import { track } from "./stats.js";

const app = await boot();

const KINDS = [
  { value: "all", label: "All" },
  { value: "alc", label: "Alcoholic" },
  { value: "non", label: "Non-alcoholic" },
  { value: "fav", label: "★ Favorites" }
];
const view = { query: "", kind: "all", category: null };
let recipes = [];

const isFav = (id) => M.isFavorite(app.state, id);
const kindOf = (r) => (r.alcoholic ? "alc" : "non");
const kindLabel = (r) => (r.alcoholic ? "Alcoholic" : "Non-alcoholic");
const catLabel = (r) => M.CATEGORY_LABELS[r.category] || "Other";
const priceFor = (r) => M.recipeToDrinkInput(r, app.state.settings).price;

// ---------- filters ----------

function chip(label, pressed, onclick) {
  return el("button", { type: "button", className: "chip", text: label, onclick, attrs: { "aria-pressed": String(pressed) } });
}

function setView(patch) {
  Object.assign(view, patch);
  renderChips();
  renderList();
}

function renderChips() {
  $("kindChips").replaceChildren(...KINDS.map((k) => chip(k.label, view.kind === k.value, () => setView({ kind: k.value }))));
  const present = M.CATEGORIES.filter((c) => recipes.some((r) => r.category === c));
  $("catChips").replaceChildren(
    chip("Any type", view.category === null, () => setView({ category: null })),
    ...present.map((c) => chip(M.CATEGORY_LABELS[c], view.category === c,
      () => setView({ category: view.category === c ? null : c }))));
}

function currentList() {
  const f = {};
  if (view.category) f.category = view.category;
  if (view.kind === "alc") f.alcoholic = true;
  else if (view.kind === "non") f.alcoholic = false;
  else if (view.kind === "fav") f.ids = app.state.favorites;
  return filterRecipes(recipes, view.query, f);
}

// ---------- list ----------

function starButton(r, onChange) {
  const on = isFav(r.id);
  return el("button", {
    type: "button", className: "star" + (on ? " on" : ""), text: on ? "★" : "☆",
    attrs: { "aria-pressed": String(on), "aria-label": "Favorite " + r.name },
    onclick: async () => { await toggleFav(r); onChange(); } // onChange re-renders and places focus
  });
}

function row(r) {
  const li = el("li", { className: "lib-row" });
  const fill = () => li.replaceChildren(
    el("button", { type: "button", className: "lib-open", onclick: () => openDetail(r) },
      el("span", { className: "lib-name", text: r.name }),
      el("span", { className: "lib-meta" }, catLabel(r) + " · ", el("span", { className: "tag " + kindOf(r), text: kindLabel(r) }))),
    starButton(r, () => {
      if (view.kind !== "fav") { fill(); li.querySelector(".star").focus(); return; }
      // Favorites view: an unstarred row disappears. Move focus to the row that takes its place
      // (or the one above it), or to the search box when the list is now empty.
      const i = [...$("recipes").children].indexOf(li);
      renderList();
      const rows = $("recipes").children;
      const target = rows[i] || rows[i - 1];
      (target ? target.querySelector(".star") : $("q")).focus();
    }));
  fill();
  return li;
}

function renderList() {
  const list = currentList();
  $("recipes").replaceChildren(...list.map(row));
  $("count").textContent = list.length === 1 ? "1 drink" : list.length + " drinks";
  const empty = $("empty");
  empty.hidden = list.length > 0;
  if (list.length) return;
  if (view.kind === "fav" && !app.state.favorites.length) {
    empty.replaceChildren(el("p", { text: "No favorites yet." }),
      el("p", { className: "small", text: "Tap the star next to a drink to keep it here for quick logging." }),
      el("button", { type: "button", className: "btn2", text: "Show all drinks", onclick: () => setView({ kind: "all" }) }));
  } else if (view.query.trim() || view.category || view.kind !== "all") {
    empty.replaceChildren(el("p", { text: "No drinks match." }),
      el("p", { className: "small", text: "Try fewer words or another filter. You can still log any drink with +1 on Today." }),
      el("button", { type: "button", className: "btn2", text: "Clear search and filters", onclick: clearAll }));
  } else {
    empty.replaceChildren(el("p", { text: "No drinks in the library." }));
  }
}

function clearAll() {
  $("q").value = "";
  setView({ query: "", kind: "all", category: null });
  $("q").focus();
}

// ---------- favorites ----------

async function toggleFav(r) {
  const adding = !isFav(r.id);
  if ((await app.commit(M.toggleFavorite(app.state, r.id))) && adding) track("recipe_favorited", { recipeId: r.id });
}

// ---------- detail ----------

function openDetail(r) {
  track("recipe_viewed", { recipeId: r.id });
  const d = el("dialog", { className: "editor lib-detail", attrs: { "aria-labelledby": "detailTitle" } });
  const close = () => d.close();
  const fill = () => {
    const ingredients = (Array.isArray(r.ingredients) ? r.ingredients : []).map(ingredientLine).filter(Boolean);
    const steps = (Array.isArray(r.steps) ? r.steps : []).filter((s) => typeof s === "string" && s.trim());
    const facts = [["Glass", r.glass], ["Garnish", r.garnish]].filter(([, v]) => typeof v === "string" && v.trim());
    d.replaceChildren(...[
      el("div", { className: "lib-detail-head" },
        el("h2", { id: "detailTitle", text: r.name }),
        starButton(r, () => { fill(); renderList(); d.querySelector(".star").focus(); })),
      el("p", { className: "lib-meta" }, catLabel(r) + " · ", el("span", { className: "tag " + kindOf(r), text: kindLabel(r) })),
      el("button", { type: "button", className: "btn-main lib-had", onclick: () => { close(); logRecipe(r); } },
        "I had this", el("span", { className: "lib-had-price", text: fmtMoney(priceFor(r)) })),
      el("p", { className: "small", text: "Uses your " + catLabel(r).toLowerCase() + " price from Settings. Tap the drink on Today to change it." }),
      ingredients.length ? [el("h3", { text: "Ingredients" }), el("ul", { className: "lib-ingredients" }, ingredients.map((t) => el("li", { text: t })))] : null,
      steps.length ? [el("h3", { text: "Steps" }), el("ol", { className: "lib-steps" }, steps.map((t) => el("li", { text: t })))] : null,
      facts.length ? el("dl", { className: "lib-facts" }, facts.flatMap(([k, v]) => [el("dt", { text: k }), el("dd", { text: v })])) : null,
      el("div", { className: "ed-actions" }, el("span", { className: "spacer" }),
        el("button", { type: "button", className: "btn2", text: "Close", onclick: close }))
    ].flat().filter(Boolean)); // replaceChildren does not flatten arrays like el() does
  };
  fill();
  d.addEventListener("click", (ev) => { if (ev.target === d) close(); }); // tap on the backdrop
  d.addEventListener("close", () => d.remove());
  document.body.append(d);
  d.showModal();
  d.querySelector(".lib-had").focus();
}

// ---------- logging ----------

let toastTimer = null;

async function logRecipe(r) {
  const { state, drink } = M.addDrink(app.state, M.recipeToDrinkInput(r, app.state.settings), Date.now());
  if (!(await app.commit(state))) return;
  track("drink_logged", { kind: drink.kind, category: drink.category, fromRecipe: true });
  if (navigator.vibrate) navigator.vibrate(30);
  toast("Logged " + M.drinkLabel(drink) + " · " + fmtMoney(drink.price),
    el("button", { type: "button", className: "btn2", text: "Undo", onclick: () => undoLog(drink) }), 6000);
}

async function undoLog(drink) {
  hideToast();
  if (!M.findDrink(app.state, drink.id)) return;
  if (!(await app.commit(M.deleteDrink(app.state, drink.id)))) return;
  track("drink_undone", { kind: drink.kind });
  toast("Removed.", null, 2500);
}

function toast(text, action, ms) {
  const t = $("toast");
  clearTimeout(toastTimer);
  t.replaceChildren(el("span", { className: "lib-toast-text", text }), ...(action ? [action] : []));
  t.hidden = false;
  toastTimer = setTimeout(hideToast, ms);
}

function hideToast() {
  clearTimeout(toastTimer);
  $("toast").hidden = true;
  $("toast").replaceChildren();
}

// ---------- search box ----------

let searchTimer = null;
let searchTracked = false;
$("q").addEventListener("input", () => {
  view.query = $("q").value;
  renderList();
  // One event per page visit, after the user pauses typing. Never the query text.
  clearTimeout(searchTimer);
  if (!searchTracked && view.query.trim()) {
    searchTimer = setTimeout(() => { searchTracked = true; track("library_search", {}); }, 1200);
  }
});
$("searchForm").addEventListener("submit", (ev) => { ev.preventDefault(); $("q").blur(); });

// Pick up favorites changed elsewhere when the app comes back on screen.
document.addEventListener("visibilitychange", async () => {
  if (!document.hidden) { await app.reload(); if (recipes.length) renderList(); }
});

try {
  recipes = await loadRecipes();
  renderChips();
  renderList();
} catch {
  $("count").textContent = "";
  $("empty").replaceChildren(el("p", { text: "Could not load the drinks list. Close and reopen the app to try again." }));
  $("empty").hidden = false;
}
