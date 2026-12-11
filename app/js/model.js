// Port & Pour data model. PURE functions only: no DOM, no storage, no clock.
// Every function that changes data returns a NEW state and never mutates its input.
// Times are epoch milliseconds. Money is whole cents (integers). Ids are UUID strings.
// See docs/CONTRACT.md for the schema.

export const SCHEMA_VERSION = 2;
export const CATEGORIES = ["cocktail", "beer", "wine", "spirit", "mocktail", "soda", "coffee", "water", "other"];
export const CATEGORY_LABELS = {
  cocktail: "Cocktail", beer: "Beer", wine: "Wine", spirit: "Spirit", mocktail: "Mocktail",
  soda: "Soda", coffee: "Coffee", water: "Water", other: "Other"
};
// Generic menu prices in cents, before gratuity. The user can change them in Settings.
// A category added later (e.g. mocktail) gets its default here when older saved settings lack it.
export const DEFAULT_CATEGORY_PRICES = {
  cocktail: 1400, beer: 900, wine: 1200, spirit: 1200, mocktail: 800, soda: 400, coffee: 500, water: 0, other: 500
};
export const DEFAULT_SETTINGS = {
  dailyLimit: null,        // alcoholic drinks per drink-day, null = no warning
  resetHour: 6,            // drink-day starts at this local hour
  gratuityPct: 18,         // added on top of menu prices when valuing drinks
  categoryPrices: DEFAULT_CATEGORY_PRICES,
  quickAlcCategory: "cocktail", // category used by the Alcoholic +1 button
  quickNonCategory: "soda",     // category used by the Non-alcoholic +1 button
  statsOptOut: false,
  ageConfirmed: false,
  isSupporter: false
};
export const LIMITS = { name: 80, note: 1000, drinks: 50000, trips: 500, people: 20, favorites: 2000 };

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const defaultUuid = () => globalThis.crypto.randomUUID();

// ---------- small validators ----------

const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const str = (x, max) => (typeof x === "string" ? x.trim().slice(0, max) : "");
const isTime = (x) => typeof x === "number" && Number.isFinite(x) && x > 0 && x < 8.64e15;
const isId = (x) => typeof x === "string" && x.length > 0 && x.length <= 64;
const cents = (x) => (typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= 1e9 ? Math.round(x) : null);
const intIn = (x, lo, hi) => (typeof x === "number" && Number.isInteger(x) && x >= lo && x <= hi ? x : null);
export function isDayKey(k) {
  if (typeof k !== "string" || !DAY_RE.test(k)) return false;
  const [y, m, d] = k.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10) === k;
}

export const defaultKindFor = (category) =>
  ["cocktail", "beer", "wine", "spirit"].includes(category) ? "alc" : "non";

// ---------- days ----------

// A drink-day runs from resetHour (default 6:00 AM) to resetHour the next morning, by local time.
// Returns "YYYY-MM-DD".
export function dayKey(t, resetHour = 6) {
  const d = new Date(typeof t === "number" ? t : t.getTime());
  if (d.getHours() < resetHour) d.setDate(d.getDate() - 1);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

// Adds n days to a day key ("2026-12-31", 1) -> "2027-01-01".
export function addDays(key, n) {
  const [y, m, d] = key.split("-").map(Number);
  const x = new Date(Date.UTC(y, m - 1, d + n));
  return x.toISOString().slice(0, 10);
}

// ---------- state ----------

export function createState(now, uuid = defaultUuid) {
  const person = { id: uuid(), name: "Me" };
  const trip = newTrip({ name: "My trip", start: dayKey(now, DEFAULT_SETTINGS.resetHour) }, uuid);
  return {
    schema: SCHEMA_VERSION,
    installId: uuid(),
    people: [person],
    trips: [trip],
    drinks: [],
    favorites: [],
    settings: cloneSettings(DEFAULT_SETTINGS),
    activePersonId: person.id,
    activeTripId: trip.id,
    draft: ""
  };
}

function cloneSettings(s) {
  return { ...s, categoryPrices: { ...s.categoryPrices } };
}

// Cleans an unknown object into a valid v2 state. Throws Error if it is not a v2 state at all.
// Invalid individual drinks/trips are dropped; missing pieces are filled with defaults.
export function normalizeState(raw, now, uuid = defaultUuid) {
  if (!isObj(raw) || raw.schema !== SCHEMA_VERSION) throw new Error("Not a Port & Pour backup.");
  const base = createState(now, uuid);
  const settings = normalizeSettings(raw.settings);

  const people = (Array.isArray(raw.people) ? raw.people : [])
    .filter((p) => isObj(p) && isId(p.id)).slice(0, LIMITS.people)
    .map((p) => ({ id: p.id, name: str(p.name, LIMITS.name) || "Me" }));
  if (!people.length) people.push(base.people[0]);

  const trips = (Array.isArray(raw.trips) ? raw.trips : [])
    .filter((t) => isObj(t) && isId(t.id) && isDayKey(t.start)).slice(0, LIMITS.trips)
    .map((t) => ({
      id: t.id,
      name: str(t.name, LIMITS.name) || "Trip",
      start: t.start,
      days: intIn(t.days, 1, 365),
      packagePerDay: cents(t.packagePerDay)
    }));
  if (!trips.length) trips.push(base.trips[0]);

  const personIds = new Set(people.map((p) => p.id));
  const tripIds = new Set(trips.map((t) => t.id));
  const seen = new Set();
  const drinks = [];
  for (const d of Array.isArray(raw.drinks) ? raw.drinks : []) {
    if (drinks.length >= LIMITS.drinks) break;
    if (!isObj(d) || !isId(d.id) || seen.has(d.id) || !isTime(d.t)) continue;
    if (d.kind !== "alc" && d.kind !== "non") continue;
    seen.add(d.id);
    const category = CATEGORIES.includes(d.category) ? d.category : "other";
    drinks.push({
      id: d.id,
      t: d.t,
      kind: d.kind,
      name: str(d.name, LIMITS.name),
      category,
      price: cents(d.price) ?? settings.categoryPrices[category],
      note: str(d.note, LIMITS.note),
      recipeId: isId(d.recipeId) ? d.recipeId : null,
      personId: personIds.has(d.personId) ? d.personId : people[0].id,
      tripId: tripIds.has(d.tripId) ? d.tripId : trips[0].id,
      dayKey: isDayKey(d.dayKey) ? d.dayKey : dayKey(d.t, settings.resetHour)
    });
  }
  drinks.sort((a, b) => a.t - b.t);

  return {
    schema: SCHEMA_VERSION,
    installId: isId(raw.installId) ? raw.installId : base.installId,
    people,
    trips,
    drinks,
    favorites: (Array.isArray(raw.favorites) ? raw.favorites : []).filter(isId).slice(0, LIMITS.favorites),
    settings,
    activePersonId: personIds.has(raw.activePersonId) ? raw.activePersonId : people[0].id,
    activeTripId: tripIds.has(raw.activeTripId) ? raw.activeTripId : newestTrip({ trips }).id,
    draft: str(raw.draft, LIMITS.note)
  };
}

export function normalizeSettings(raw) {
  const s = cloneSettings(DEFAULT_SETTINGS);
  if (!isObj(raw)) return s;
  if (raw.dailyLimit === null || intIn(raw.dailyLimit, 1, 99) !== null) s.dailyLimit = raw.dailyLimit;
  if (intIn(raw.resetHour, 0, 12) !== null) s.resetHour = raw.resetHour;
  if (typeof raw.gratuityPct === "number" && raw.gratuityPct >= 0 && raw.gratuityPct <= 100) s.gratuityPct = raw.gratuityPct;
  if (isObj(raw.categoryPrices)) {
    for (const c of CATEGORIES) {
      const v = cents(raw.categoryPrices[c]);
      if (v !== null) s.categoryPrices[c] = v;
    }
  }
  if (CATEGORIES.includes(raw.quickAlcCategory)) s.quickAlcCategory = raw.quickAlcCategory;
  if (CATEGORIES.includes(raw.quickNonCategory)) s.quickNonCategory = raw.quickNonCategory;
  for (const k of ["statsOptOut", "ageConfirmed", "isSupporter"]) if (typeof raw[k] === "boolean") s[k] = raw[k];
  return s;
}

// Shallow-merges a settings patch, then validates. Invalid values are ignored.
export function updateSettings(state, patch) {
  const merged = { ...state.settings, ...patch };
  if (patch.categoryPrices) merged.categoryPrices = { ...state.settings.categoryPrices, ...patch.categoryPrices };
  return { ...state, settings: normalizeSettings(merged) };
}

export const setDraft = (state, text) => ({ ...state, draft: str(text, LIMITS.note) });

// ---------- drinks ----------

// input: { kind?, name?, category?, price?, note?, recipeId? }. Missing kind -> "alc".
// Missing category -> the quick-button category for that kind. Missing price -> category default.
// Returns { state, drink }.
export function addDrink(state, input, now, uuid = defaultUuid) {
  const s = state.settings;
  const kind = input.kind === "non" ? "non" : "alc";
  const category = CATEGORIES.includes(input.category) ? input.category
    : kind === "alc" ? s.quickAlcCategory : s.quickNonCategory;
  const drink = {
    id: uuid(),
    t: now,
    kind,
    name: str(input.name, LIMITS.name),
    category,
    price: cents(input.price) ?? s.categoryPrices[category],
    note: str(input.note, LIMITS.note),
    recipeId: isId(input.recipeId) ? input.recipeId : null,
    personId: state.activePersonId,
    tripId: state.activeTripId,
    dayKey: dayKey(now, s.resetHour)
  };
  return { state: { ...state, drinks: [...state.drinks, drink].sort((a, b) => a.t - b.t) }, drink };
}

// Turns a recipe (see recipes.json schema) into input for addDrink.
export function recipeToDrinkInput(recipe, settings) {
  const category = CATEGORIES.includes(recipe.category) ? recipe.category : "other";
  return {
    kind: recipe.alcoholic ? "alc" : "non",
    name: recipe.name,
    category,
    price: settings.categoryPrices[category],
    recipeId: recipe.id
  };
}

export const findDrink = (state, id) => state.drinks.find((d) => d.id === id) || null;

// patch may contain: kind, t, name, category, price, note. Changing t recomputes dayKey,
// which moves the drink to another day. Throws if the drink does not exist or t is invalid.
export function editDrink(state, id, patch) {
  const cur = findDrink(state, id);
  if (!cur) throw new Error("Drink not found.");
  const next = { ...cur };
  if (patch.kind === "alc" || patch.kind === "non") next.kind = patch.kind;
  if ("t" in patch) {
    if (!isTime(patch.t)) throw new Error("Invalid time.");
    next.t = patch.t;
    next.dayKey = dayKey(patch.t, state.settings.resetHour);
  }
  if ("name" in patch) next.name = str(patch.name, LIMITS.name);
  if (CATEGORIES.includes(patch.category)) next.category = patch.category;
  if ("price" in patch) {
    const p = cents(patch.price);
    if (p === null) throw new Error("Invalid price.");
    next.price = p;
  }
  if ("note" in patch) next.note = str(patch.note, LIMITS.note);
  const drinks = state.drinks.map((d) => (d.id === id ? next : d)).sort((a, b) => a.t - b.t);
  return { ...state, drinks };
}

export const deleteDrink = (state, id) => ({ ...state, drinks: state.drinks.filter((d) => d.id !== id) });

// Removes the most recent drink of `kind` logged today (by the active person).
// Returns { state, removed } where removed is null when there was nothing to undo.
export function undoLast(state, kind, now) {
  const today = dayKey(now, state.settings.resetHour);
  let removed = null;
  for (const d of state.drinks) {
    if (d.kind === kind && d.dayKey === today && d.personId === state.activePersonId && (!removed || d.t >= removed.t)) removed = d;
  }
  if (!removed) return { state, removed: null };
  return { state: deleteDrink(state, removed.id), removed };
}

// Drinks on one drink-day, oldest first. personId defaults to the active person; pass null for everyone.
export function drinksForDay(state, key, personId = state.activePersonId) {
  return state.drinks.filter((d) => d.dayKey === key && (personId === null || d.personId === personId));
}

export function drinksForTrip(state, tripId, personId = state.activePersonId) {
  return state.drinks.filter((d) => d.tripId === tripId && (personId === null || d.personId === personId));
}

// Value of drinks including gratuity, in cents.
export function valueOf(drinks, gratuityPct) {
  const raw = drinks.reduce((sum, d) => sum + d.price, 0);
  return Math.round(raw * (1 + gratuityPct / 100));
}

// { alc, non, total, value } for any list of drinks. value includes gratuity.
export function totals(drinks, gratuityPct) {
  let alc = 0;
  for (const d of drinks) if (d.kind === "alc") alc++;
  return { alc, non: drinks.length - alc, total: drinks.length, value: valueOf(drinks, gratuityPct) };
}

// Sorted list of day keys that have drinks, newest first, each with its totals.
export function dayList(state, personId = state.activePersonId) {
  const keys = [...new Set(state.drinks.filter((d) => personId === null || d.personId === personId).map((d) => d.dayKey))];
  return keys.sort().reverse().map((key) => {
    const drinks = drinksForDay(state, key, personId);
    return { key, drinks, totals: totals(drinks, state.settings.gratuityPct) };
  });
}

// Daily limit warning. level: "none" | "near" (within 2) | "reached".
export function limitStatus(alcCount, limit) {
  if (!limit || limit <= 0) return { level: "none", left: null };
  const left = limit - alcCount;
  if (left <= 0) return { level: "reached", left: 0 };
  if (left <= 2) return { level: "near", left };
  return { level: "none", left };
}

// ---------- trips ----------

function newTrip(input, uuid) {
  return {
    id: uuid(),
    name: str(input.name, LIMITS.name) || "My trip",
    start: input.start,
    days: intIn(input.days, 1, 365),
    packagePerDay: cents(input.packagePerDay)
  };
}

export const getTrip = (state, id) => state.trips.find((t) => t.id === id) || null;
export const activeTrip = (state) => getTrip(state, state.activeTripId) || state.trips[0];
export const tripsNewestFirst = (state) => [...state.trips].sort((a, b) => (a.start < b.start ? 1 : a.start > b.start ? -1 : 0));
const newestTrip = (state) => tripsNewestFirst(state)[0];

// input: { name, start: "YYYY-MM-DD", days?: int, packagePerDay?: cents }. New drinks go to this trip.
// Returns { state, trip }. Throws on an invalid start date.
export function startTrip(state, input, uuid = defaultUuid) {
  if (!isDayKey(input.start)) throw new Error("Invalid start date.");
  const trip = newTrip(input, uuid);
  return { state: { ...state, trips: [...state.trips, trip], activeTripId: trip.id }, trip };
}

// patch: { name?, start?, days?, packagePerDay? } (days/packagePerDay may be null to clear).
export function updateTrip(state, id, patch) {
  const cur = getTrip(state, id);
  if (!cur) throw new Error("Trip not found.");
  const next = { ...cur };
  if ("name" in patch) next.name = str(patch.name, LIMITS.name) || cur.name;
  if ("start" in patch) {
    if (!isDayKey(patch.start)) throw new Error("Invalid start date.");
    next.start = patch.start;
  }
  if ("days" in patch) next.days = patch.days === null ? null : intIn(patch.days, 1, 365);
  if ("packagePerDay" in patch) next.packagePerDay = patch.packagePerDay === null ? null : cents(patch.packagePerDay);
  return { ...state, trips: state.trips.map((t) => (t.id === id ? next : t)) };
}

export const setActiveTrip = (state, id) => (getTrip(state, id) ? { ...state, activeTripId: id } : state);

// Package cost of a trip in cents for one person, or null if not set (no days, or price empty or 0).
export function packageCost(trip) {
  return trip && trip.packagePerDay && trip.days ? trip.packagePerDay * trip.days : null;
}

// Break-even for one trip and person (default active person).
// value = menu prices of drinks + gratuity. diff = value - packageCost (positive = package paid off).
export function breakEven(state, tripId, personId = state.activePersonId) {
  const trip = getTrip(state, tripId);
  const drinks = trip ? drinksForTrip(state, tripId, personId) : [];
  const t = totals(drinks, state.settings.gratuityPct);
  const cost = packageCost(trip);
  const days = new Set(drinks.map((d) => d.dayKey)).size;
  return {
    packageCost: cost,
    value: t.value,
    drinks: t.total,
    daysWithDrinks: days,
    diff: cost === null ? null : t.value - cost,
    pct: cost ? Math.round((t.value / cost) * 100) : null,
    reached: cost === null ? null : t.value >= cost
  };
}

// ---------- formatting (pure, locale-independent) ----------

export function fmtMoney(c, signed = false) {
  if (c == null) return "";
  const s = "$" + (Math.abs(c) / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  if (c < 0) return "-" + s;
  return signed && c > 0 ? "+" + s : s;
}

// "12.50", "$1,200", "" -> cents | null (empty) | NaN (invalid)
export function parseMoney(v) {
  v = String(v == null ? "" : v).replace(/[$,\s]/g, "");
  if (v === "") return null;
  if (!/^\d+(\.\d{0,2})?$/.test(v)) return NaN;
  return Math.round(parseFloat(v) * 100);
}

export function fmtHM(t) {
  const d = new Date(t);
  return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
}

export const drinkLabel = (d) => d.name || CATEGORY_LABELS[d.category] || "Drink";

// ---------- export / import ----------

export function exportText(state) {
  const g = state.settings.gratuityPct;
  const L = ["Port & Pour export"];
  for (const trip of tripsNewestFirst(state)) {
    const drinks = drinksForTrip(state, trip.id, null);
    const be = breakEven(state, trip.id, null);
    L.push("", "=== " + trip.name + " (from " + trip.start + ") ===");
    if (be.packageCost !== null) L.push("Package: " + fmtMoney(be.packageCost) + ", value of drinks: " + fmtMoney(be.value) + " (incl. " + g + "% gratuity)");
    else L.push("Value of drinks: " + fmtMoney(be.value) + " (incl. " + g + "% gratuity)");
    const keys = [...new Set(drinks.map((d) => d.dayKey))].sort();
    for (const key of keys) {
      const day = drinks.filter((d) => d.dayKey === key);
      const t = totals(day, g);
      L.push(key + ": " + t.alc + " alcoholic, " + t.non + " non-alcoholic, " + fmtMoney(t.value));
      for (const d of day) {
        L.push("  " + fmtHM(d.t) + " " + (d.kind === "alc" ? "Alcoholic" : "Non-alcoholic") + " - " + drinkLabel(d) +
          " " + fmtMoney(d.price) + (d.note ? " - " + d.note : ""));
      }
    }
  }
  return L.join("\n");
}

// Full backup. Leaves out installId (the anonymous stats id): import keeps this phone's own id.
export function exportJSON(state) {
  const { installId, ...rest } = state;
  return JSON.stringify(rest);
}

// Converts the old PWA data (localStorage "drinkCounter.v1") into a fresh v2 state.
// input: JSON string or parsed object. Casino, staff and ideas are ignored, as are old day notes.
// Throws Error if it does not look like the old format.
export function importLegacy(input, now, uuid = defaultUuid) {
  let raw = input;
  if (typeof input === "string") {
    try { raw = JSON.parse(input); } catch { throw new Error("That text is not valid backup data."); }
  }
  if (!isObj(raw) || !isObj(raw.days)) throw new Error("That text is not old Cruise Notebook data.");

  const state = createState(now, uuid);
  const settings = state.settings;
  if (intIn(raw.limit, 1, 99) !== null) settings.dailyLimit = raw.limit;
  state.draft = str(raw.draft, LIMITS.note);

  const trips = (Array.isArray(raw.cruises) ? raw.cruises : [])
    .filter((c) => isObj(c) && isDayKey(c.start)).slice(0, LIMITS.trips)
    .map((c) => newTrip({ name: str(c.name, LIMITS.name) || "Cruise", start: c.start }, uuid));

  const dayKeys = Object.keys(raw.days).filter(isDayKey).sort();
  if (!trips.length || dayKeys.some((k) => !trips.some((t) => t.start <= k))) {
    // Days before the first cruise (or no cruises at all): put them on a trip starting on the first day.
    trips.push(newTrip({ name: trips.length ? "Earlier drinks" : "My cruise", start: dayKeys[0] || dayKey(now) }, uuid));
  }
  const tripFor = (key) => {
    let best = null;
    for (const t of trips) if (t.start <= key && (!best || t.start >= best.start)) best = t;
    return best || trips[0];
  };

  const person = state.people[0];
  const drinks = [];
  outer: for (const key of dayKeys) {
    const day = raw.days[key];
    if (!isObj(day)) continue;
    for (const kind of ["alc", "non"]) {
      for (const x of Array.isArray(day[kind]) ? day[kind] : []) {
        if (drinks.length >= LIMITS.drinks) break outer;
        const t = typeof x === "number" ? x : isObj(x) ? x.t : undefined;
        if (!isTime(t)) continue;
        const category = kind === "alc" ? settings.quickAlcCategory : settings.quickNonCategory;
        drinks.push({
          id: uuid(), t, kind, name: "", category, price: settings.categoryPrices[category],
          note: isObj(x) ? str(x.n, LIMITS.note) : "", recipeId: null,
          personId: person.id, tripId: tripFor(key).id, dayKey: key
        });
      }
    }
  }
  drinks.sort((a, b) => a.t - b.t);
  state.trips = trips;
  state.drinks = drinks;
  state.activeTripId = newestTrip(state).id;
  return state;
}

// Parses pasted text: a Port & Pour JSON backup (v2) or old Cruise Notebook data.
// Returns { state, source: "v2" | "legacy" }. Throws Error with a user-readable message.
export function parseImport(text, now, uuid = defaultUuid) {
  let raw;
  try { raw = JSON.parse(String(text).trim()); } catch { throw new Error("That text is not valid backup data."); }
  if (isObj(raw) && raw.schema === SCHEMA_VERSION) return { state: normalizeState(raw, now, uuid), source: "v2" };
  return { state: importLegacy(raw, now, uuid), source: "legacy" };
}

// Replaces data with an imported state but keeps this phone's identity and consent flags.
export function replaceWithImport(current, imported) {
  return {
    ...imported,
    installId: current.installId,
    settings: {
      ...imported.settings,
      statsOptOut: current.settings.statsOptOut,
      ageConfirmed: current.settings.ageConfirmed,
      isSupporter: current.settings.isSupporter
    }
  };
}

// ---------- favorites (recipe ids) ----------

export const isFavorite = (state, recipeId) => Array.isArray(state.favorites) && state.favorites.includes(recipeId);

// Adds the recipe id if missing, removes it if present. Invalid ids and a full list leave state unchanged.
export function toggleFavorite(state, recipeId) {
  const favs = Array.isArray(state.favorites) ? state.favorites : [];
  if (favs.includes(recipeId)) return { ...state, favorites: favs.filter((x) => x !== recipeId) };
  if (!isId(recipeId) || favs.length >= LIMITS.favorites) return state;
  return { ...state, favorites: [...favs, recipeId] };
}
