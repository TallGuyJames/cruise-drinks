// History page: previous days grouped by trip, newest first. Tap a drink to edit it.
import * as M from "./model.js";
import { boot, $, el, fmtDay, fmtMoney, drinkItem, openDrinkEditor } from "./ui.js";

const app = await boot();

function render() {
  const s = app.state;
  const today = M.dayKey(Date.now(), s.settings.resetHour);
  const g = s.settings.gratuityPct;
  const out = [];

  for (const trip of M.tripsNewestFirst(s)) {
    const drinks = M.drinksForTrip(s, trip.id).filter((d) => d.dayKey !== today);
    if (!drinks.length) continue;
    const be = M.breakEven(s, trip.id);
    out.push(el("h3", { className: "cruise-head", text: trip.name }),
      el("p", { className: "small", text: be.packageCost === null
        ? "Value " + fmtMoney(be.value)
        : "Value " + fmtMoney(be.value) + " of " + fmtMoney(be.packageCost) + " package (" + fmtMoney(be.diff, true) + ")" }));
    const keys = [...new Set(drinks.map((d) => d.dayKey))].sort().reverse();
    for (const key of keys) {
      const day = drinks.filter((d) => d.dayKey === key);
      const t = M.totals(day, g);
      out.push(el("section", { className: "card" },
        el("div", { className: "day-head" }, el("h2", { text: fmtDay(key) }),
          el("div", { className: "totals" },
            el("span", { className: "alc", text: String(t.alc) }), " alc · ",
            el("span", { className: "non", text: String(t.non) }), " non · " + fmtMoney(t.value))),
        el("ul", {}, day.map((d) => drinkItem(d, (x) => openDrinkEditor(app, x.id, render))))));
    }
  }
  if (!out.length) out.push(el("section", { className: "card small", text: "No previous days yet. Days move here at the daily reset." }));
  else out.unshift(el("p", { className: "small", text: "Tap a drink to edit or delete it." }));
  $("days").replaceChildren(...out);
}

render();
