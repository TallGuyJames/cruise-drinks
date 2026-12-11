// Settings page: trips, daily limit, quick-button categories, prices, privacy, backup and import.
import * as M from "./model.js";
import { boot, $, el, fmtDay, fmtMoney, parseMoney, openTripEditor, copyText } from "./ui.js";
import { track } from "./stats.js";

const app = await boot();
const catOptions = () => M.CATEGORIES.map((c) => el("option", { value: c, text: M.CATEGORY_LABELS[c] }));
$("quickAlc").replaceChildren(...catOptions());
$("quickNon").replaceChildren(...catOptions());

// One input per category price, built once.
const priceInputs = {};
$("prices").replaceChildren(...M.CATEGORIES.map((c) => {
  const input = el("input", { type: "text", id: "price_" + c, inputMode: "decimal", className: "inp",
    onchange: () => savePrice(c, input) });
  priceInputs[c] = input;
  return el("div", { className: "price-row" }, el("label", { htmlFor: input.id, text: M.CATEGORY_LABELS[c] }), input);
}));

function render() {
  const s = app.state;
  const trip = M.activeTrip(s);
  $("activeTrip").replaceChildren(...M.tripsNewestFirst(s).map((t) =>
    el("option", { value: t.id, text: t.name + " (from " + fmtDay(t.start) + ")" })));
  $("activeTrip").value = trip.id;
  const cost = M.packageCost(trip);
  $("tripInfo").textContent = (trip.days ? trip.days + " days" : "Length not set") + " · " +
    (cost === null ? "no package cost set" : "package " + fmtMoney(trip.packagePerDay) + "/day = " + fmtMoney(cost));

  $("limit").value = s.settings.dailyLimit ?? "";
  $("quickAlc").value = s.settings.quickAlcCategory;
  $("quickNon").value = s.settings.quickNonCategory;
  $("gratuity").value = s.settings.gratuityPct;
  for (const c of M.CATEGORIES) priceInputs[c].value = (s.settings.categoryPrices[c] / 100).toFixed(2);
  $("statsOn").checked = !s.settings.statsOptOut;
}

// Resolves true if the change was saved. Always re-renders from the state actually in effect.
async function setSettings(patch) {
  const ok = await app.commit(M.updateSettings(app.state, patch));
  render();
  return ok;
}

async function savePrice(c, input) {
  const v = parseMoney(input.value);
  if (v === null || Number.isNaN(v)) { alert("Please enter a price like 12.50."); render(); return; }
  if (await setSettings({ categoryPrices: { [c]: v } })) track("price_changed", { category: c });
}

$("activeTrip").addEventListener("change", async (e) => { await app.commit(M.setActiveTrip(app.state, e.target.value)); render(); });
$("editTrip").addEventListener("click", () => openTripEditor(app, M.activeTrip(app.state), render));
$("newTrip").addEventListener("click", () => openTripEditor(app, null, render));

$("limit").addEventListener("change", () => {
  const v = parseInt($("limit").value, 10);
  setSettings({ dailyLimit: Number.isInteger(v) && v > 0 ? Math.min(v, 99) : null });
});
$("quickAlc").addEventListener("change", (e) => setSettings({ quickAlcCategory: e.target.value }));
$("quickNon").addEventListener("change", (e) => setSettings({ quickNonCategory: e.target.value }));
$("gratuity").addEventListener("change", () => {
  const v = parseFloat($("gratuity").value);
  if (Number.isFinite(v) && v >= 0 && v <= 100) setSettings({ gratuityPct: v });
  else { alert("Please enter a percentage from 0 to 100."); render(); }
});
// Turning stats off deletes unsent events and sends nothing more (no "opted out" event).
$("statsOn").addEventListener("change", (e) => setSettings({ statsOptOut: !e.target.checked }));

$("copyText").addEventListener("click", () => { copyText(M.exportText(app.state)); track("export_text", {}); });
$("copyJson").addEventListener("click", () => { copyText(M.exportJSON(app.state)); track("export_json", {}); });

const MAX_IMPORT_CHARS = 5 * 1024 * 1024; // about 5 MB; far above any real backup

$("importBtn").addEventListener("click", async () => {
  const text = $("importBox").value;
  if (!text.trim()) { alert("Paste the backup text into the box first."); return; }
  if (text.length > MAX_IMPORT_CHARS) { alert("That text is too large to be a backup (over 5 MB). Check that you pasted the right thing."); return; }
  let result;
  try { result = M.parseImport(text, Date.now()); }
  catch (e) { alert(e.message); return; }
  const n = result.state.drinks.length;
  if (!confirm("Import " + n + " drink" + (n === 1 ? "" : "s") + " and " + result.state.trips.length +
    " trip(s)? This replaces all data on this phone.")) return;
  if (!(await app.commit(M.replaceWithImport(app.state, result.state)))) { render(); return; }
  $("importBox").value = "";
  track("import_done", { source: result.source, drinks: n, trips: result.state.trips.length });
  render();
  alert("Imported.");
});

render();
