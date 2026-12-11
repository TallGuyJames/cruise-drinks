// Today / tracker page.
import * as M from "./model.js";
import { boot, $, el, fmtDay, fmtMoney, drinkItem, openDrinkEditor } from "./ui.js";
import { track } from "./stats.js";

const app = await boot();
let currentKey = null;

const todayKey = () => M.dayKey(Date.now(), app.state.settings.resetHour);

function render() {
  const s = app.state;
  currentKey = todayKey();
  const drinks = M.drinksForDay(s, currentKey);
  const t = M.totals(drinks, s.settings.gratuityPct);

  $("dayLabel").textContent = fmtDay(currentKey);
  $("resetLabel").textContent = "Resets " + s.settings.resetHour + ":00 AM";
  $("alcCount").textContent = t.alc;
  $("nonCount").textContent = t.non;
  $("alcMinus").disabled = t.alc === 0;
  $("nonMinus").disabled = t.non === 0;
  $("todayValue").textContent = drinks.length ? "· " + fmtMoney(t.value) : "";
  if (document.activeElement !== $("note")) $("note").value = s.draft;

  const trip = M.activeTrip(s);
  $("tripName").textContent = trip.name;
  const be = M.breakEven(s, trip.id);
  $("breakEven").replaceChildren(be.packageCost === null
    ? el("span", { text: "Drinks so far: " + fmtMoney(be.value) + ". Add your package cost in Settings to see break-even." })
    : el("span", {},
      "Value " + fmtMoney(be.value) + " of " + fmtMoney(be.packageCost) + " package (" + be.pct + "%) · ",
      el("span", { className: be.reached ? "pos" : "neg", text: be.reached ? fmtMoney(be.diff, true) + " ahead" : fmtMoney(-be.diff) + " to go" })));

  const lim = M.limitStatus(t.alc, s.settings.dailyLimit);
  const w = $("warn");
  w.className = "warn" + (lim.level === "none" ? "" : " show");
  w.textContent = lim.level === "reached" ? "Limit reached: " + t.alc + " of " + s.settings.dailyLimit + " alcoholic drinks."
    : lim.level === "near" ? lim.left + " alcoholic drink" + (lim.left === 1 ? "" : "s") + " left before your limit of " + s.settings.dailyLimit + "."
    : "";

  const items = [...drinks].reverse().map((d) => drinkItem(d, (x) => openDrinkEditor(app, x.id, render)));
  $("log").replaceChildren(...(items.length ? items : [el("li", { className: "small", text: "No drinks yet today." })]));
}

async function add(kind) {
  const note = $("note").value.trim();
  const { state, drink } = M.addDrink(M.setDraft(app.state, ""), { kind, note }, Date.now());
  $("note").value = "";
  $("note").blur();
  if (!(await app.commit(state))) { $("note").value = note; render(); return; } // not saved: keep the note
  track("drink_logged", { kind, category: drink.category, fromRecipe: false });
  render();
  if (navigator.vibrate) navigator.vibrate(30);
}

// Removes the latest drink of that kind today. If the note box is empty, its note goes back in the box.
async function undo(kind) {
  let { state, removed } = M.undoLast(app.state, kind, Date.now());
  if (!removed) return;
  const restoreNote = removed.note && !$("note").value.trim();
  if (restoreNote) state = M.setDraft(state, removed.note);
  if (!(await app.commit(state))) { render(); return; }
  if (restoreNote) $("note").value = removed.note;
  track("drink_undone", { kind });
  render();
}

$("alcPlus").addEventListener("click", () => add("alc"));
$("nonPlus").addEventListener("click", () => add("non"));
$("alcMinus").addEventListener("click", () => undo("alc"));
$("nonMinus").addEventListener("click", () => undo("non"));

// Keep an unsent note if the app is closed before a button is tapped.
let noteTimer = null;
const saveDraft = () => app.commit(M.setDraft(app.state, $("note").value));
$("note").addEventListener("input", () => { clearTimeout(noteTimer); noteTimer = setTimeout(saveDraft, 300); });
$("note").addEventListener("blur", () => { clearTimeout(noteTimer); saveDraft(); });

// Roll over to a new day at the reset hour: check every 30 s and when the app comes back on screen.
setInterval(() => { if (todayKey() !== currentKey) render(); }, 30000);
document.addEventListener("visibilitychange", async () => { if (!document.hidden) { await app.reload(); render(); } });

render();
