// Shared page helpers: boot, DOM building, drink rows, edit windows, clipboard.
// Never put user text into innerHTML: use el() / textContent.
import * as M from "./model.js";
import * as store from "./store.js";
import { configure, track, flush } from "./stats.js";
import { ensureFirstRun } from "./gate.js";

// el("div", { className: "x", text: "hi", onclick: fn, attrs: { "aria-label": "..." } }, child, ...)
export function el(tag, props = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null) continue;
    if (k === "text") n.textContent = v;
    else if (k === "attrs") for (const [a, av] of Object.entries(v)) n.setAttribute(a, av);
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n[k] = v;
  }
  for (const c of children.flat()) if (c != null && c !== false) n.append(c);
  return n;
}

export const $ = (id) => document.getElementById(id);

// Loads state, runs the first-run gate, configures stats. Every page calls this first.
export async function boot() {
  // Browser / home-screen version only: cache the app for offline use. The Android app ships its files.
  if ("serviceWorker" in navigator && !window.Capacitor?.isNativePlatform?.()) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
  let state = await store.load();
  const gated = await ensureFirstRun(state);
  if (gated !== state) { state = gated; await store.save(state); }
  configure(state);
  if (!sessionStorage.getItem("pp.opened")) {
    sessionStorage.setItem("pp.opened", "1");
    track("app_open", { trips: state.trips.length, drinks: state.drinks.length });
  }
  document.addEventListener("visibilitychange", () => { if (document.hidden) flush(); });
  return createApp(state, {
    save: store.save, load: store.load, configure,
    onSaveError: () => alert("Could not save. Storage may be full or blocked. Your last change was not kept.")
  });
}

// app = { state, commit(nextState), reload() }. Dependencies are injected so tests can run it.
// commit makes nextState current at once (so a quick second tap builds on it), saves it, and resolves
// true. If saving fails it calls onSaveError, rolls app.state back to the last saved state (unless a
// newer commit has replaced it since) and resolves false: callers then re-render and must not track().
export function createApp(state, { save, load, configure = () => {}, onSaveError = () => {} }) {
  let saved = state;               // last state known to be in storage
  let saving = Promise.resolve();  // saves run one at a time, in commit order
  const app = {
    state,
    async commit(next) {
      app.state = next;
      configure(next);
      const run = saving.then(() => save(next));
      saving = run.catch(() => {});
      try { await run; saved = next; return true; }
      catch (e) {
        if (app.state === next) { app.state = saved; configure(saved); }
        onSaveError(e);
        return false;
      }
    },
    async reload() { app.state = saved = await load(); configure(app.state); return app.state; }
  };
  return app;
}

// ---------- formatting for display (locale-aware) ----------

export function fmtDay(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}
export const fmtTime = (t) => new Date(t).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
export const { fmtMoney, parseMoney } = M;
const moneyInput = (c) => (c == null ? "" : (c / 100).toFixed(2));

const pad = (n) => String(n).padStart(2, "0");
export function toLocalInput(t) {
  const d = new Date(t);
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes());
}
export function fromLocalInput(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(v || "");
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime() : NaN;
}
// The time field has minute precision. If the user left it as it was, keep the original time
// (with its seconds) instead of the truncated one.
export const keepTimeIfUnchanged = (original, entered) =>
  entered === fromLocalInput(toLocalInput(original)) ? original : entered;

// ---------- drink rows ----------

export function drinkItem(d, onTap) {
  const head = el("div", {}, fmtTime(d.t) + " ",
    el("span", { className: "tag " + d.kind, text: d.kind === "alc" ? "Alcoholic" : "Non-alcoholic" }),
    " " + M.drinkLabel(d) + " · " + fmtMoney(d.price));
  return el("li", {}, el("button", {
    type: "button", className: "entry", onclick: () => onTap(d) // name = visible text, ending in "Edit"
  }, el("div", {}, head, d.note ? el("div", { className: "entry-note", text: d.note }) : null),
  el("span", { className: "edit-hint", text: "Edit" })));
}

// ---------- generic form window ----------
// opts: { title, fields: [{ name, label, type: text|textarea|money|number|select|datetime|date|radio,
//         value, options: [{value,label,className}], placeholder, hint }],
//         onSave(values) -> false to keep open (may be async), onDelete() -> false to keep open (optional), deleteLabel }
export function form(opts) {
  const d = el("dialog", { className: "editor" });
  const f = el("form", {}, el("h2", { text: opts.title }));
  const inputs = {};
  opts.fields.forEach((fd, i) => {
    const id = "f" + i + "_" + fd.name;
    let input;
    if (fd.type === "radio") {
      input = el("fieldset", { className: "kind-pick" }, el("legend", { text: fd.label }),
        fd.options.map((o) => el("label", { className: "pick " + (o.className || "") },
          el("input", { type: "radio", name: id, value: o.value, checked: o.value === fd.value }), " " + o.label)));
      f.append(input);
    } else {
      f.append(el("label", { htmlFor: id, text: fd.label }));
      if (fd.type === "textarea") input = el("textarea", { rows: 3 });
      else if (fd.type === "select") input = el("select", {}, fd.options.map((o) => el("option", { value: o.value, text: o.label })));
      else {
        input = el("input", { type: { datetime: "datetime-local", date: "date", number: "number" }[fd.type] || "text" });
        if (fd.type === "money") input.inputMode = "decimal";
        if (fd.type === "number") input.inputMode = "numeric";
      }
      input.id = id;
      if (fd.placeholder) input.placeholder = fd.placeholder;
      input.value = fd.type === "datetime" ? toLocalInput(fd.value) : fd.type === "money" ? moneyInput(fd.value) : (fd.value ?? "");
      f.append(input);
    }
    if (fd.hint) f.append(el("div", { className: "small", text: fd.hint }));
    inputs[fd.name] = { input, fd, id };
  });
  const actions = el("div", { className: "ed-actions" });
  if (opts.onDelete) {
    actions.append(el("button", {
      type: "button", className: "btn2 danger", text: opts.deleteLabel || "Delete",
      onclick: async () => {
        if (!confirm("Delete this? This cannot be undone.")) return;
        if ((await opts.onDelete()) !== false) d.close();
      }
    }));
  }
  actions.append(el("span", { className: "spacer" }),
    el("button", { type: "button", className: "btn2", text: "Cancel", onclick: () => d.close() }),
    el("button", { type: "submit", className: "btn2 primary", text: "Save" }));
  f.append(actions);
  f.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const vals = {};
    for (const [k, { input, fd, id }] of Object.entries(inputs)) {
      let v = fd.type === "radio" ? (f.querySelector('input[name="' + id + '"]:checked') || {}).value : input.value;
      if (fd.type === "money") v = parseMoney(v);
      else if (fd.type === "datetime") v = fromLocalInput(v);
      else if (fd.type === "number") v = v.trim() === "" ? null : Number(v);
      else if (typeof v === "string") v = v.trim();
      vals[k] = v;
    }
    if ((await opts.onSave(vals)) !== false) d.close();
  });
  d.append(f);
  d.addEventListener("close", () => d.remove());
  document.body.append(d);
  d.showModal();
}

const categoryOptions = () => M.CATEGORIES.map((c) => ({ value: c, label: M.CATEGORY_LABELS[c] }));

// Edit window for one drink: type, name, category, price, time, note, delete. Calls onDone() after a change.
export function openDrinkEditor(app, id, onDone) {
  const d = M.findDrink(app.state, id);
  if (!d) { alert("That drink could not be found. Reopen the app and try again."); return; }
  form({
    title: "Edit drink",
    fields: [
      { name: "kind", label: "Type", type: "radio", value: d.kind, options: [
        { value: "alc", label: "Alcoholic", className: "alc" }, { value: "non", label: "Non-alcoholic", className: "non" }] },
      { name: "name", label: "Drink name (optional)", type: "text", value: d.name, placeholder: "e.g. Margarita" },
      { name: "category", label: "Category", type: "select", value: d.category, options: categoryOptions() },
      { name: "price", label: "Menu price, before gratuity", type: "money", value: d.price },
      { name: "t", label: "Date and time", type: "datetime", value: d.t },
      { name: "note", label: "Note", type: "textarea", value: d.note }
    ],
    async onSave(v) {
      if (isNaN(v.t)) { alert("Please enter a date and time."); return false; }
      v.t = keepTimeIfUnchanged(d.t, v.t);
      if (v.t !== d.t && v.t > Date.now()) { alert("That time is in the future. Please enter a time that has already passed."); return false; }
      if (v.price === null || isNaN(v.price)) { alert("Please enter a price, e.g. 12.50 (0 is fine)."); return false; }
      if (!M.findDrink(app.state, id)) { alert("That drink could not be found. Reopen the app and try again."); return false; }
      if (!(await app.commit(M.editDrink(app.state, id, v)))) return false;
      track("drink_edited", { kind: v.kind, category: v.category });
      onDone();
    },
    async onDelete() {
      const ok = await app.commit(M.deleteDrink(app.state, id));
      if (ok) track("drink_deleted", {});
      onDone();
      return ok;
    }
  });
}

// Window to create or edit a trip. trip = null creates a new one (and makes it active).
export function openTripEditor(app, trip, onDone) {
  const isNew = !trip;
  form({
    title: isNew ? "Start new trip" : "Edit trip",
    fields: [
      { name: "name", label: "Trip name", type: "text", value: trip ? trip.name : "", placeholder: "e.g. Caribbean, Dec 2026" },
      { name: "start", label: "First day", type: "date", value: trip ? trip.start : M.dayKey(Date.now(), app.state.settings.resetHour) },
      { name: "days", label: "Number of days (optional)", type: "number", value: trip ? trip.days : "" },
      { name: "packagePerDay", label: "Drink package cost per day, per person (optional)", type: "money",
        value: trip ? trip.packagePerDay : null, hint: "Include any service charge. Used for the break-even total." }
    ],
    async onSave(v) {
      if (!v.name) { alert("Please enter a name."); return false; }
      if (!M.isDayKey(v.start)) { alert("Please pick a date."); return false; }
      if (v.days !== null && !(Number.isInteger(v.days) && v.days >= 1 && v.days <= 365)) { alert("Days must be a whole number from 1 to 365."); return false; }
      if (Number.isNaN(v.packagePerDay)) { alert("Please enter a price like 89.00, or leave it blank."); return false; }
      if (isNew) {
        if (!(await app.commit(M.startTrip(app.state, v).state))) return false;
        track("trip_started", { hasPackage: !!v.packagePerDay, days: v.days || 0 });
      } else {
        if (!(await app.commit(M.updateTrip(app.state, trip.id, v)))) return false;
        track("trip_edited", { hasPackage: !!v.packagePerDay });
      }
      onDone();
    }
  });
}

export function copyText(text) {
  const fallback = () => prompt("Copy this text:", text);
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(() => alert("Copied. Paste it into Notes or a message to keep a backup."), fallback);
  } else fallback();
}
