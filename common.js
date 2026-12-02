// Cruise Notebook: shared storage, formatting, cruises and edit windows for every page.
(function () {
  "use strict";
  // Storage key kept from the "Drink Counter" days so existing data is not lost. Do not change it.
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
    d.cruises = d.cruises || [];
    d.casino = d.casino || [];
    d.staff = d.staff || [];
    d.ideas = d.ideas || [];
    if (!d.cruises.length) {
      // First run of this version: one cruise starting on the earliest recorded day (or today).
      var keys = Object.keys(d.days).sort();
      d.cruises.push({ id: newId(), name: "My cruise", start: keys[0] || dayKey(new Date()), lossLimit: null });
    }
    return d;
  }

  function load() {
    try {
      var d = JSON.parse(localStorage.getItem(KEY));
      if (d && d.days) {
        var hadCruises = !!(d.cruises && d.cruises.length);
        normalize(d);
        if (!hadCruises) save(d); // keep the auto-created first cruise so its id stays the same
        return d;
      }
    } catch (e) {}
    return normalize({ days: {}, limit: null, draft: "" });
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


  // ---------- Cruises ----------

  // The current cruise is the one with the latest start date.
  function currentCruise(data) {
    return data.cruises.slice().sort(function (a, b) { return a.start < b.start ? -1 : a.start > b.start ? 1 : 0; }).pop();
  }
  // The cruise a drink-day belongs to: the latest cruise that started on or before it.
  function cruiseForDay(data, key) {
    var best = null;
    data.cruises.forEach(function (c) { if (c.start <= key && (!best || c.start >= best.start)) best = c; });
    return best;
  }
  function cruiseById(data, id) {
    for (var i = 0; i < data.cruises.length; i++) if (data.cruises[i].id === id) return data.cruises[i];
    return null;
  }
  function cruisesNewestFirst(data) {
    return data.cruises.slice().sort(function (a, b) { return a.start < b.start ? 1 : a.start > b.start ? -1 : 0; });
  }

  // ---------- Money (stored as whole cents) ----------

  function parseMoney(v) {
    v = String(v == null ? "" : v).replace(/[$,\s]/g, "");
    if (v === "") return null;
    if (!/^\d+(\.\d{0,2})?$/.test(v)) return NaN;
    return Math.round(parseFloat(v) * 100);
  }
  function fmtMoney(c, signed) {
    var s = "$" + (Math.abs(c) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (c < 0) return "−" + s;
    return signed && c > 0 ? "+" + s : s;
  }
  function moneyInput(c) { return c == null ? "" : (c / 100).toFixed(2); }

  function casinoTotals(data, cruiseId) {
    var t = { inn: 0, out: 0, net: 0, open: 0, count: 0 };
    data.casino.forEach(function (s) {
      if (s.cruiseId !== cruiseId) return;
      t.count++;
      t.inn += s.inn;
      if (s.out == null) t.open++; else t.out += s.out;
    });
    t.net = t.out - t.inn; // a session still being played counts as losing its full buy-in
    return t;
  }

  // ---------- Generic form window ----------
  // opts: { title, fields: [{ name, label, type: text|textarea|money|select|datetime|date, value, options, placeholder, hint }],
  //         onSave(values) -> true to close, onDelete() (optional), deleteLabel }
  function form(opts) {
    var d = document.createElement("dialog");
    d.className = "editor";
    var f = document.createElement("form");
    var h = document.createElement("h2");
    h.textContent = opts.title;
    f.appendChild(h);
    var inputs = {};
    opts.fields.forEach(function (fd, i) {
      var id = "f" + i + "_" + fd.name;
      var lab = document.createElement("label");
      lab.htmlFor = id;
      lab.textContent = fd.label;
      f.appendChild(lab);
      var el;
      if (fd.type === "textarea") { el = document.createElement("textarea"); el.rows = 3; }
      else if (fd.type === "select") {
        el = document.createElement("select");
        fd.options.forEach(function (o) {
          var op = document.createElement("option");
          op.value = o.value; op.textContent = o.label; el.appendChild(op);
        });
      } else {
        el = document.createElement("input");
        el.type = fd.type === "datetime" ? "datetime-local" : fd.type === "date" ? "date" : "text";
        if (fd.type === "money") el.inputMode = "decimal";
      }
      el.id = id;
      if (fd.placeholder) el.placeholder = fd.placeholder;
      el.value = fd.type === "datetime" ? toLocalInput(fd.value) : fd.type === "money" ? moneyInput(fd.value) : (fd.value == null ? "" : fd.value);
      f.appendChild(el);
      if (fd.hint) { var hn = document.createElement("div"); hn.className = "small"; hn.textContent = fd.hint; f.appendChild(hn); }
      inputs[fd.name] = { el: el, fd: fd };
    });
    var act = document.createElement("div");
    act.className = "ed-actions";
    if (opts.onDelete) {
      var del = document.createElement("button");
      del.type = "button"; del.className = "btn2 danger"; del.textContent = opts.deleteLabel || "Delete";
      del.onclick = function () {
        if (!confirm("Delete this? This cannot be undone.")) return;
        opts.onDelete(); d.close();
      };
      act.appendChild(del);
    }
    var sp = document.createElement("span"); sp.style.flex = "1"; act.appendChild(sp);
    var cancel = document.createElement("button");
    cancel.type = "button"; cancel.className = "btn2"; cancel.textContent = "Cancel";
    cancel.onclick = function () { d.close(); };
    var ok = document.createElement("button");
    ok.type = "submit"; ok.className = "btn2 primary"; ok.textContent = "Save";
    act.appendChild(cancel); act.appendChild(ok);
    f.appendChild(act);
    f.onsubmit = function (ev) {
      ev.preventDefault();
      var vals = {};
      for (var k in inputs) {
        var x = inputs[k], v = x.el.value;
        if (x.fd.type === "money") v = parseMoney(v);
        else if (x.fd.type === "datetime") v = fromLocalInput(v);
        else if (typeof v === "string") v = v.trim();
        vals[k] = v;
      }
      if (opts.onSave(vals) !== false) d.close();
    };
    d.appendChild(f);
    d.addEventListener("close", function () { d.remove(); });
    document.body.appendChild(d);
    d.showModal();
  }

  // ---------- Backup text ----------

  function exportText(data) {
    var L = ["Cruise Notebook export"];
    cruisesNewestFirst(data).forEach(function (c) {
      L.push("", "=== " + c.name + " (started " + c.start + ") ===");
      var t = casinoTotals(data, c.id);
      if (t.count) {
        L.push("Casino: in " + fmtMoney(t.inn) + ", out " + fmtMoney(t.out) + ", result " + fmtMoney(t.net, true));
        data.casino.filter(function (s) { return s.cruiseId === c.id; }).sort(function (a, b) { return a.t - b.t; }).forEach(function (s) {
          L.push("  " + new Date(s.t).toLocaleString() + " " + s.game + ": in " + fmtMoney(s.inn) + ", out " +
            (s.out == null ? "still playing" : fmtMoney(s.out)) + (s.n ? " - " + s.n : ""));
        });
      }
      data.staff.filter(function (s) { return s.cruiseId === c.id; }).forEach(function (s) {
        L.push("Staff: " + [s.name, s.role, s.where].filter(Boolean).join(", ") + (s.n ? " - " + s.n : ""));
      });
    });
    if (data.ideas.length) {
      L.push("", "=== Next cruise ideas ===");
      data.ideas.forEach(function (i) { L.push((i.done ? "[x] " : "[ ] ") + i.text); });
    }
    L.push("", "=== Drinks ===");
    Object.keys(data.days).sort().forEach(function (k) {
      var d = data.days[k];
      L.push(fmtDay(k) + " (" + k + "): " + d.alc.length + " alcoholic, " + d.non.length + " non-alcoholic");
      entries(d).reverse().forEach(function (e) {
        L.push("  " + fmtTime(e.t) + " " + (e.kind === "alc" ? "Alcoholic" : "Non-alcoholic") + (e.n ? " - " + e.n : ""));
      });
      if (d.note) L.push("  Day note: " + d.note);
    });
    return L.join("\n");
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { alert("Copied. Paste it into Notes or a message to keep a backup."); },
        function () { prompt("Copy this text:", text); });
    } else { prompt("Copy this text:", text); }
  }

  function esc(s) { var d = document.createElement("div"); d.textContent = s == null ? "" : s; return d.innerHTML; }

  window.DC = {
    load: load, save: save, dayKey: dayKey, fmtDay: fmtDay, fmtTime: fmtTime,
    entries: entries, entryItem: entryItem, newDrink: newDrink, openEditor: openEditor,
    newId: newId, currentCruise: currentCruise, cruiseForDay: cruiseForDay, cruiseById: cruiseById,
    cruisesNewestFirst: cruisesNewestFirst, parseMoney: parseMoney, fmtMoney: fmtMoney, casinoTotals: casinoTotals,
    form: form, exportText: exportText, copyText: copyText, esc: esc
  };

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(function () {});
  }
})();
