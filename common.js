// Shared storage, formatting and the edit window for index.html and history.html.
(function () {
  "use strict";
  var KEY = "drinkCounter.v1";
  var RESET_HOUR = 6;

  function newId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  // Each drink is stored as { id, t: timestamp, n: "note" }.
  // Older versions stored a bare timestamp or no id, so fix those on load.
  function normalize(d) {
    Object.keys(d.days).forEach(function (k) {
      var day = d.days[k];
      ["alc", "non"].forEach(function (kind) {
        day[kind] = (day[kind] || []).map(function (x) {
          if (typeof x === "number") return { id: newId(), t: x, n: "" };
          return { id: x.id || newId(), t: x.t, n: x.n || "" };
        }).sort(function (a, b) { return a.t - b.t; });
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
    return day.alc.map(function (x) { return { id: x.id, t: x.t, n: x.n, kind: "alc" }; })
      .concat(day.non.map(function (x) { return { id: x.id, t: x.t, n: x.n, kind: "non" }; }))
      .sort(function (a, b) { return b.t - a.t; });
  }

  function newDrink(note) {
    return { id: newId(), t: Date.now(), n: note || "" };
  }

  // Builds one tappable <li> for the drink log. Tapping it calls onTap(entry).
  function entryItem(e, onTap) {
    var li = document.createElement("li");
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "entry";
    btn.setAttribute("aria-label", "Edit this drink");
    var main = document.createElement("div");
    var head = document.createElement("div");
    var tag = document.createElement("span");
    tag.className = "tag " + e.kind;
    tag.textContent = e.kind === "alc" ? "Alcoholic" : "Non-alcoholic";
    head.textContent = fmtTime(e.t) + " ";
    head.appendChild(tag);
    main.appendChild(head);
    if (e.n) {
      var n = document.createElement("div");
      n.className = "entry-note";
      n.textContent = e.n;
      main.appendChild(n);
    }
    var hint = document.createElement("span");
    hint.className = "edit-hint";
    hint.textContent = "Edit";
    btn.appendChild(main);
    btn.appendChild(hint);
    btn.addEventListener("click", function () { onTap(e); });
    li.appendChild(btn);
    return li;
  }

  // ---------- Edit window ----------

  function find(data, id) {
    var keys = Object.keys(data.days);
    for (var i = 0; i < keys.length; i++) {
      var day = data.days[keys[i]];
      var kinds = ["alc", "non"];
      for (var j = 0; j < 2; j++) {
        var arr = day[kinds[j]];
        for (var x = 0; x < arr.length; x++) {
          if (arr[x].id === id) return { key: keys[i], kind: kinds[j], idx: x, item: arr[x] };
        }
      }
    }
    return null;
  }

  function pad(n) { return String(n).padStart(2, "0"); }
  function toLocalInput(t) {
    var d = new Date(t);
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes());
  }
  function fromLocalInput(v) {
    var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(v || "");
    if (!m) return NaN;
    return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime();
  }

  // Removes a day from storage if it has no drinks and no old-style note,
  // unless it is today (today always exists on the main screen).
  function pruneDay(data, key) {
    var d = data.days[key];
    if (d && !d.alc.length && !d.non.length && !d.note && key !== dayKey(new Date())) delete data.days[key];
  }

  var dlg = null;
  function buildDialog() {
    dlg = document.createElement("dialog");
    dlg.className = "editor";
    dlg.innerHTML =
      '<form method="dialog" id="edForm">' +
      '<h2>Edit drink</h2>' +
      '<fieldset class="kind-pick"><legend>Type</legend>' +
      '<label class="pick alc"><input type="radio" name="edKind" value="alc"> Alcoholic</label>' +
      '<label class="pick non"><input type="radio" name="edKind" value="non"> Non-alcoholic</label>' +
      '</fieldset>' +
      '<label for="edTime">Date and time</label>' +
      '<input type="datetime-local" id="edTime" required>' +
      '<label for="edNote">Note</label>' +
      '<textarea id="edNote" rows="3"></textarea>' +
      '<div class="ed-actions">' +
      '<button type="button" class="btn2 danger" id="edDelete">Delete</button>' +
      '<span style="flex:1"></span>' +
      '<button type="button" class="btn2" id="edCancel">Cancel</button>' +
      '<button type="submit" class="btn2 primary" id="edSave">Save</button>' +
      '</div>' +
      '</form>';
    document.body.appendChild(dlg);
    dlg.querySelector("#edCancel").addEventListener("click", function () { dlg.close(); });
  }

  // Opens the edit window for the drink with this id.
  // Calls onDone() after a save or delete so the page can redraw.
  function openEditor(data, id, onDone) {
    if (!dlg) buildDialog();
    var found = find(data, id);
    if (!found) { alert("That drink could not be found. Reopen the app and try again."); return; }

    var form = dlg.querySelector("#edForm");
    dlg.querySelector('input[name="edKind"][value="' + found.kind + '"]').checked = true;
    dlg.querySelector("#edTime").value = toLocalInput(found.item.t);
    dlg.querySelector("#edNote").value = found.item.n || "";

    form.onsubmit = function (ev) {
      ev.preventDefault();
      var t = fromLocalInput(dlg.querySelector("#edTime").value);
      if (isNaN(t)) { alert("Please enter a date and time."); return; }
      if (t > Date.now() + 60000 && !confirm("That time is in the future. Save it anyway?")) return;
      var kind = dlg.querySelector('input[name="edKind"]:checked').value;
      var note = dlg.querySelector("#edNote").value.trim();

      // Take it out of where it was, then put it in the right day and type.
      var cur = find(data, id);
      data.days[cur.key][cur.kind].splice(cur.idx, 1);
      var newKey = dayKey(new Date(t));
      if (!data.days[newKey]) data.days[newKey] = { alc: [], non: [], note: "" };
      var arr = data.days[newKey][kind];
      arr.push({ id: id, t: t, n: note });
      arr.sort(function (a, b) { return a.t - b.t; });
      pruneDay(data, cur.key);

      save(data);
      dlg.close();
      onDone();
    };

    dlg.querySelector("#edDelete").onclick = function () {
      if (!confirm("Delete this drink? This cannot be undone.")) return;
      var cur = find(data, id);
      data.days[cur.key][cur.kind].splice(cur.idx, 1);
      pruneDay(data, cur.key);
      save(data);
      dlg.close();
      onDone();
    };

    dlg.showModal();
  }

  window.DC = {
    load: load, save: save, dayKey: dayKey, fmtDay: fmtDay, fmtTime: fmtTime,
    entries: entries, entryItem: entryItem, newDrink: newDrink, openEditor: openEditor
  };

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(function () {});
  }
})();
