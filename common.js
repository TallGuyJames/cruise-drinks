// Shared storage and formatting for index.html and history.html.
(function () {
  "use strict";
  var KEY = "drinkCounter.v1";
  var RESET_HOUR = 6;

  // Each drink is stored as { t: timestamp, n: "note" }.
  // Older versions stored a bare timestamp, so convert those on load.
  function normalize(d) {
    Object.keys(d.days).forEach(function (k) {
      var day = d.days[k];
      ["alc", "non"].forEach(function (kind) {
        day[kind] = (day[kind] || []).map(function (x) {
          return typeof x === "number" ? { t: x, n: "" } : { t: x.t, n: x.n || "" };
        });
      });
    });
    return d;
  }

  function load() {
    try {
      var d = JSON.parse(localStorage.getItem(KEY));
      if (d && d.days) return normalize(d);
    } catch (e) {}
    return { days: {}, limit: null, draft: "" };
  }

  function save(data) {
    try { localStorage.setItem(KEY, JSON.stringify(data)); return true; }
    catch (e) { alert("Could not save. Storage may be full or blocked."); return false; }
  }

  // A "drink day" runs from 6:00 AM to 5:59 AM the next morning, by this phone's clock.
  function dayKey(now) {
    var d = new Date(now.getTime());
    if (d.getHours() < RESET_HOUR) d.setDate(d.getDate() - 1);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function fmtDay(k) {
    var p = k.split("-");
    return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  }

  function fmtTime(t) {
    return new Date(t).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }

  // All drinks for one day, newest first, labelled by kind.
  function entries(day) {
    return day.alc.map(function (x) { return { t: x.t, n: x.n, kind: "alc" }; })
      .concat(day.non.map(function (x) { return { t: x.t, n: x.n, kind: "non" }; }))
      .sort(function (a, b) { return b.t - a.t; });
  }

  // Builds one <li> for the drink log.
  function entryItem(e) {
    var li = document.createElement("li");
    var head = document.createElement("div");
    var tag = document.createElement("span");
    tag.className = "tag " + e.kind;
    tag.textContent = e.kind === "alc" ? "Alcoholic" : "Non-alcoholic";
    head.textContent = fmtTime(e.t) + " ";
    head.appendChild(tag);
    li.appendChild(head);
    if (e.n) {
      var n = document.createElement("div");
      n.className = "entry-note";
      n.textContent = e.n;
      li.appendChild(n);
    }
    return li;
  }

  window.DC = { load: load, save: save, dayKey: dayKey, fmtDay: fmtDay, fmtTime: fmtTime, entries: entries, entryItem: entryItem };

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(function () {});
  }
})();
