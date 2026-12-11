import { test } from "node:test";
import assert from "node:assert/strict";
import * as M from "../www/js/model.js";

// Deterministic ids for tests.
const ids = () => { let n = 0; return () => "id-" + (++n); };
const at = (y, mo, d, h, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
const NOW = at(2026, 12, 10, 14);
const fresh = () => M.createState(NOW, ids());

test("dayKey: 6 AM boundary", () => {
  assert.equal(M.dayKey(at(2026, 12, 10, 5, 59)), "2026-12-09");
  assert.equal(M.dayKey(at(2026, 12, 10, 6, 0)), "2026-12-10");
  assert.equal(M.dayKey(at(2026, 12, 10, 23, 59)), "2026-12-10");
  assert.equal(M.dayKey(at(2027, 1, 1, 0, 30)), "2026-12-31");
  assert.equal(M.dayKey(at(2026, 3, 1, 2)), "2026-02-28");
  assert.equal(M.dayKey(new Date(at(2026, 12, 10, 4)), 3), "2026-12-10"); // custom reset hour, Date input
});

test("addDays crosses months and years", () => {
  assert.equal(M.addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(M.addDays("2026-03-01", -1), "2026-02-28");
});

test("createState has schema v2, one person, one active trip, uuid ids", () => {
  const s = fresh();
  assert.equal(s.schema, 2);
  assert.equal(s.people.length, 1);
  assert.equal(s.trips.length, 1);
  assert.equal(s.activeTripId, s.trips[0].id);
  assert.equal(s.activePersonId, s.people[0].id);
  assert.equal(s.trips[0].start, "2026-12-10");
  assert.equal(s.settings.isSupporter, false);
  assert.deepEqual(s.drinks, []);
  const real = M.createState(NOW);
  assert.match(real.installId, /^[0-9a-f-]{36}$/);
});

test("addDrink fills defaults and does not mutate input", () => {
  const s0 = fresh();
  const { state, drink } = M.addDrink(s0, { kind: "alc", note: "  pool bar " }, NOW, () => "d1");
  assert.equal(s0.drinks.length, 0);
  assert.equal(state.drinks.length, 1);
  assert.deepEqual(drink, {
    id: "d1", t: NOW, kind: "alc", name: "", category: "cocktail", price: 1400, note: "pool bar",
    recipeId: null, personId: s0.activePersonId, tripId: s0.activeTripId, dayKey: "2026-12-10"
  });
  const non = M.addDrink(state, { kind: "non" }, NOW, () => "d2").drink;
  assert.equal(non.category, "soda");
  assert.equal(non.price, 400);
  const custom = M.addDrink(state, { kind: "alc", category: "beer", price: 750, name: "Lager" }, NOW, () => "d3").drink;
  assert.equal(custom.price, 750);
  assert.equal(custom.name, "Lager");
});

test("addDrink just before 6 AM lands on the previous day", () => {
  const { drink } = M.addDrink(fresh(), { kind: "alc" }, at(2026, 12, 11, 5, 30), () => "x");
  assert.equal(drink.dayKey, "2026-12-10");
});

test("recipeToDrinkInput maps recipe to drink input", () => {
  const s = fresh();
  const input = M.recipeToDrinkInput({ id: "virgin-mojito", name: "Virgin Mojito", category: "cocktail", alcoholic: false }, s.settings);
  assert.deepEqual(input, { kind: "non", name: "Virgin Mojito", category: "cocktail", price: 1400, recipeId: "virgin-mojito" });
  const { drink } = M.addDrink(s, input, NOW, () => "r1");
  assert.equal(drink.recipeId, "virgin-mojito");
  assert.equal(drink.kind, "non");
});

test("undoLast removes the latest drink of that kind today only", () => {
  let s = fresh();
  const u = ids();
  s = M.addDrink(s, { kind: "alc", note: "yesterday" }, at(2026, 12, 10, 3), u).state; // previous drink-day
  s = M.addDrink(s, { kind: "alc", note: "first" }, at(2026, 12, 10, 10), u).state;
  s = M.addDrink(s, { kind: "non" }, at(2026, 12, 10, 11), u).state;
  s = M.addDrink(s, { kind: "alc", note: "second" }, at(2026, 12, 10, 12), u).state;

  let r = M.undoLast(s, "alc", NOW);
  assert.equal(r.removed.note, "second");
  r = M.undoLast(r.state, "alc", NOW);
  assert.equal(r.removed.note, "first");
  r = M.undoLast(r.state, "alc", NOW);
  assert.equal(r.removed, null, "does not reach into the previous day");
  assert.equal(r.state.drinks.length, 2);
  assert.equal(s.drinks.length, 4, "original state untouched");
});

test("editDrink moving a drink to another day recomputes dayKey", () => {
  let { state, drink } = M.addDrink(fresh(), { kind: "alc" }, NOW, () => "d1");
  state = M.editDrink(state, drink.id, { t: at(2026, 12, 12, 2), kind: "non", name: "Iced tea", category: "other", price: 300, note: "x" });
  const d = M.findDrink(state, "d1");
  assert.equal(d.dayKey, "2026-12-11");
  assert.equal(d.kind, "non");
  assert.equal(d.price, 300);
  assert.equal(M.drinksForDay(state, "2026-12-10").length, 0);
  assert.equal(M.drinksForDay(state, "2026-12-11").length, 1);
  assert.throws(() => M.editDrink(state, "nope", {}), /not found/);
  assert.throws(() => M.editDrink(state, "d1", { t: NaN }), /time/);
  assert.throws(() => M.editDrink(state, "d1", { price: -1 }), /price/);
});

test("deleteDrink", () => {
  const { state } = M.addDrink(fresh(), { kind: "alc" }, NOW, () => "d1");
  assert.equal(M.deleteDrink(state, "d1").drinks.length, 0);
  assert.equal(M.deleteDrink(state, "zzz").drinks.length, 1);
});

test("totals, dayList and value with gratuity", () => {
  let s = M.updateSettings(fresh(), { gratuityPct: 20 });
  const u = ids();
  s = M.addDrink(s, { kind: "alc", price: 1000 }, at(2026, 12, 10, 12), u).state;
  s = M.addDrink(s, { kind: "alc", price: 1000 }, at(2026, 12, 10, 13), u).state;
  s = M.addDrink(s, { kind: "non", price: 500 }, at(2026, 12, 11, 12), u).state;
  const t = M.totals(M.drinksForDay(s, "2026-12-10"), 20);
  assert.deepEqual(t, { alc: 2, non: 0, total: 2, value: 2400 });
  const days = M.dayList(s);
  assert.deepEqual(days.map((d) => d.key), ["2026-12-11", "2026-12-10"]);
  assert.equal(days[0].totals.value, 600);
});

test("breakEven against package cost", () => {
  let s = M.updateSettings(fresh(), { gratuityPct: 18 });
  const trip = M.activeTrip(s);
  assert.equal(M.breakEven(s, trip.id).packageCost, null);
  s = M.updateTrip(s, trip.id, { days: 2, packagePerDay: 5000 }); // $100 package
  const u = ids();
  for (let i = 0; i < 6; i++) s = M.addDrink(s, { kind: "alc", price: 1400 }, at(2026, 12, 10, 12, i), u).state;
  let be = M.breakEven(s, trip.id);
  assert.equal(be.packageCost, 10000);
  assert.equal(be.value, 9912); // 8400 * 1.18
  assert.equal(be.diff, -88);
  assert.equal(be.reached, false);
  assert.equal(be.pct, 99);
  assert.equal(be.daysWithDrinks, 1);
  s = M.addDrink(s, { kind: "non", price: 100 }, at(2026, 12, 10, 13), u).state;
  be = M.breakEven(s, trip.id);
  assert.equal(be.value, 10030);
  assert.equal(be.reached, true);
  assert.equal(M.packageCost({ packagePerDay: 5000, days: null }), null);
});

test("startTrip makes it active and new drinks go to it", () => {
  let s = fresh();
  const first = s.activeTripId;
  const r = M.startTrip(s, { name: "Alaska", start: "2027-06-01", days: 7, packagePerDay: 8900 }, () => "t2");
  s = r.state;
  assert.equal(s.activeTripId, "t2");
  assert.equal(M.tripsNewestFirst(s)[0].id, "t2");
  const { drink } = M.addDrink(s, { kind: "alc" }, NOW, () => "d");
  assert.equal(drink.tripId, "t2");
  assert.equal(M.setActiveTrip(s, first).activeTripId, first);
  assert.equal(M.setActiveTrip(s, "missing").activeTripId, "t2");
  assert.throws(() => M.startTrip(s, { name: "x", start: "2027-13-40" }), /date/);
  assert.equal(M.updateTrip(s, "t2", { name: "  ", days: null }).trips.find((t) => t.id === "t2").name, "Alaska");
});

test("limitStatus", () => {
  assert.equal(M.limitStatus(5, null).level, "none");
  assert.equal(M.limitStatus(2, 6).level, "none");
  assert.deepEqual(M.limitStatus(4, 6), { level: "near", left: 2 });
  assert.deepEqual(M.limitStatus(6, 6), { level: "reached", left: 0 });
  assert.deepEqual(M.limitStatus(8, 6), { level: "reached", left: 0 });
});

test("updateSettings validates", () => {
  let s = M.updateSettings(fresh(), { dailyLimit: 8, gratuityPct: 20, categoryPrices: { beer: 1000 } });
  assert.equal(s.settings.dailyLimit, 8);
  assert.equal(s.settings.categoryPrices.beer, 1000);
  assert.equal(s.settings.categoryPrices.wine, 1200);
  s = M.updateSettings(s, { dailyLimit: -3, gratuityPct: 500, quickAlcCategory: "lol", categoryPrices: { beer: "free" } });
  assert.equal(s.settings.dailyLimit, null);
  assert.equal(s.settings.gratuityPct, 18);
  assert.equal(s.settings.quickAlcCategory, "cocktail");
  assert.equal(s.settings.categoryPrices.beer, 900);
  assert.equal(M.DEFAULT_SETTINGS.categoryPrices.beer, 900, "defaults not mutated");
});

test("money helpers", () => {
  assert.equal(M.parseMoney("$1,234.5"), 123450);
  assert.equal(M.parseMoney(""), null);
  assert.ok(Number.isNaN(M.parseMoney("12.345")));
  assert.equal(M.fmtMoney(123450), "$1,234.50");
  assert.equal(M.fmtMoney(-500), "-$5.00");
  assert.equal(M.fmtMoney(500, true), "+$5.00");
});

test("exportText and exportJSON round trip", () => {
  let s = fresh();
  s = M.addDrink(s, { kind: "alc", name: "Mojito", note: "deck 11" }, NOW, () => "d1").state;
  const text = M.exportText(s);
  assert.match(text, /Port & Pour export/);
  assert.match(text, /=== My trip \(from 2026-12-10\) ===/);
  assert.match(text, /2026-12-10: 1 alcoholic, 0 non-alcoholic/);
  assert.match(text, /14:00 Alcoholic - Mojito \$14\.00 - deck 11/);
  const json = M.exportJSON(s);
  assert.equal("installId" in JSON.parse(json), false, "backup leaves out the stats install id");
  assert.ok(!json.includes(s.installId));
  const back = M.parseImport(json, NOW, () => "new-install");
  assert.equal(back.source, "v2");
  assert.deepEqual({ ...back.state, installId: s.installId }, s);
  // importing it keeps this phone's own id
  const cur = M.createState(NOW, () => "phone-" + Math.random());
  assert.equal(M.replaceWithImport(cur, back.state).installId, cur.installId);
});

test("mocktail category: default price, non-alcoholic, old saved settings get its default", () => {
  assert.ok(M.CATEGORIES.includes("mocktail"));
  assert.equal(M.CATEGORY_LABELS.mocktail, "Mocktail");
  assert.equal(M.DEFAULT_CATEGORY_PRICES.mocktail, 800);
  assert.equal(M.defaultKindFor("mocktail"), "non");
  // state saved before mocktail existed: categoryPrices has no mocktail key
  const old = JSON.parse(JSON.stringify(fresh()));
  delete old.settings.categoryPrices.mocktail;
  old.settings.categoryPrices.cocktail = 1500;
  const s = M.normalizeState(old, NOW);
  assert.equal(s.settings.categoryPrices.mocktail, 800);
  assert.equal(s.settings.categoryPrices.cocktail, 1500);
  const input = M.recipeToDrinkInput({ id: "virgin-mojito", name: "Virgin Mojito", category: "mocktail", alcoholic: false }, s.settings);
  const { drink } = M.addDrink(s, input, NOW, () => "m1");
  assert.equal(drink.kind, "non");
  assert.equal(drink.category, "mocktail");
  assert.equal(drink.price, 800);
});

test("package cost 0 or empty means no package (no percentage)", () => {
  assert.equal(M.packageCost({ packagePerDay: 0, days: 7 }), null);
  assert.equal(M.packageCost({ packagePerDay: null, days: 7 }), null);
  assert.equal(M.packageCost({ packagePerDay: 1000, days: null }), null);
  assert.equal(M.packageCost({ packagePerDay: 1000, days: 7 }), 7000);
  let s = fresh();
  s = M.updateTrip(s, s.activeTripId, { days: 7, packagePerDay: 0 });
  s = M.addDrink(s, { kind: "alc" }, NOW, () => "d1").state;
  const be = M.breakEven(s, s.activeTripId);
  assert.equal(be.packageCost, null);
  assert.equal(be.pct, null);
  assert.equal(be.diff, null);
});

const LEGACY = {
  days: {
    "2026-12-01": { alc: [{ id: "a", t: at(2026, 12, 1, 12), n: "pina" }, at(2026, 12, 1, 13)], non: [{ id: "b", t: at(2026, 12, 1, 14), n: "" }], note: "old day note" },
    "2026-12-05": { alc: [{ id: "c", t: at(2026, 12, 6, 2), n: "late" }], non: [] },
    "2026-11-20": { alc: [{ id: "e", t: at(2026, 11, 20, 12) }], non: [] }
  },
  limit: 7,
  draft: "half typed",
  cruises: [{ id: "c1", name: "Caribbean", start: "2026-12-01", lossLimit: 50000 }, { id: "c2", name: "Second", start: "2026-12-05" }],
  casino: [{ id: "x", game: "slots", inn: 2000 }],
  staff: [{ name: "Someone" }],
  ideas: [{ text: "idea" }]
};

test("importLegacy converts days, cruises and limit", () => {
  const s = M.importLegacy(JSON.stringify(LEGACY), NOW, ids());
  assert.equal(s.schema, 2);
  assert.equal(s.settings.dailyLimit, 7);
  assert.equal(s.draft, "half typed");
  assert.equal(s.drinks.length, 5);
  assert.deepEqual(s.trips.map((t) => t.name).sort(), ["Caribbean", "Earlier drinks", "Second"]);
  const byName = Object.fromEntries(s.trips.map((t) => [t.name, t.id]));
  const late = s.drinks.find((d) => d.note === "late");
  assert.equal(late.dayKey, "2026-12-05", "keeps the legacy day");
  assert.equal(late.tripId, byName.Second);
  assert.equal(s.drinks.find((d) => d.note === "pina").tripId, byName.Caribbean);
  assert.equal(s.drinks.find((d) => d.dayKey === "2026-11-20").tripId, byName["Earlier drinks"]);
  assert.equal(s.activeTripId, byName.Second);
  assert.equal(s.drinks.filter((d) => d.kind === "alc").length, 4);
  for (const d of s.drinks) {
    assert.equal(d.personId, s.people[0].id);
    assert.ok(M.CATEGORIES.includes(d.category));
  }
  assert.ok(!("casino" in s) && !("staff" in s) && !("ideas" in s));
});

test("importLegacy with no cruises creates one trip", () => {
  const s = M.importLegacy({ days: { "2026-12-01": { alc: [at(2026, 12, 1, 12)], non: [] } } }, NOW, ids());
  assert.equal(s.trips.length, 1);
  assert.equal(s.trips[0].start, "2026-12-01");
  assert.equal(s.drinks[0].tripId, s.trips[0].id);
});

test("importLegacy rejects or cleans malformed input", () => {
  for (const bad of ["", "not json", "null", "[]", "42", '{"foo":1}', '{"days":[]}', '{"days":"x"}']) {
    assert.throws(() => M.importLegacy(bad, NOW, ids()), Error, bad);
  }
  const s = M.importLegacy({
    days: {
      "not-a-date": { alc: [at(2026, 12, 1, 12)] },
      "2026-02-31": { alc: [at(2026, 12, 1, 12)] },
      "2026-12-01": {
        alc: [null, "str", { t: "123" }, { t: -5 }, { t: Infinity }, { t: at(2026, 12, 1, 12), n: { evil: true } }, { t: at(2026, 12, 1, 13), n: "x".repeat(5000) }],
        non: "nope"
      },
      "2026-12-02": null,
      "__proto__": { alc: [at(2026, 12, 1, 12)] }
    },
    limit: "lots",
    cruises: [null, { name: "<img src=x onerror=alert(1)>", start: "bad" }, { name: 5, start: "2026-12-01" }]
  }, NOW, ids());
  assert.equal(s.drinks.length, 2);
  assert.equal(s.drinks[0].note, "");
  assert.equal(s.drinks[1].note.length, M.LIMITS.note);
  assert.equal(s.settings.dailyLimit, null);
  assert.equal(s.trips.length, 1);
  assert.equal(s.trips[0].name, "Cruise");
});

test("parseImport detects format and rejects junk", () => {
  assert.equal(M.parseImport(JSON.stringify(LEGACY), NOW).source, "legacy");
  assert.throws(() => M.parseImport("{{{", NOW), /not valid/);
  assert.throws(() => M.parseImport("[1,2]", NOW), /not old/);
  assert.equal(M.parseImport('{"schema":2}', NOW).state.drinks.length, 0, "empty v2 becomes a valid empty state");
});

test("normalizeState drops bad drinks and repairs references", () => {
  const good = fresh();
  const raw = JSON.parse(JSON.stringify(good));
  raw.drinks = [
    { id: "ok", t: NOW, kind: "alc", name: "A", category: "beer", price: 800, note: "", personId: "ghost", tripId: "ghost", dayKey: "bad" },
    { id: "ok", t: NOW, kind: "alc" }, // duplicate id
    { id: "k", t: NOW, kind: "beer" }, // bad kind
    { id: "p", t: NOW, kind: "non", category: "mystery", price: "9" },
    "junk"
  ];
  raw.settings = { gratuityPct: "x", isSupporter: true };
  raw.activeTripId = "ghost";
  const s = M.normalizeState(raw, NOW);
  assert.equal(s.drinks.length, 2);
  const a = s.drinks.find((d) => d.id === "ok");
  assert.equal(a.personId, s.people[0].id);
  assert.equal(a.tripId, s.trips[0].id);
  assert.equal(a.dayKey, "2026-12-10");
  const p = s.drinks.find((d) => d.id === "p");
  assert.equal(p.category, "other");
  assert.equal(p.price, 500);
  assert.equal(s.settings.gratuityPct, 18);
  assert.equal(s.settings.isSupporter, true);
  assert.equal(s.activeTripId, s.trips[0].id);
  assert.throws(() => M.normalizeState({ schema: 1 }, NOW));
});

test("replaceWithImport keeps installId and consent flags", () => {
  const cur = M.updateSettings(fresh(), { ageConfirmed: true, statsOptOut: true });
  const imported = M.importLegacy(LEGACY, NOW, () => "other-" + Math.random());
  const s = M.replaceWithImport(cur, imported);
  assert.equal(s.installId, cur.installId);
  assert.equal(s.settings.ageConfirmed, true);
  assert.equal(s.settings.statsOptOut, true);
  assert.equal(s.settings.dailyLimit, 7);
  assert.equal(s.drinks.length, 5);
});
