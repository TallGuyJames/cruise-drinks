// First-run gate: legal drinking age confirmation and the anonymous usage-stats choice.
// Shown before anything else while settings.ageConfirmed is false. On confirm it resolves with
// updateSettings(state, { ageConfirmed: true, statsOptOut }) and ui.js boot() saves that state.
// If the person says they are under the legal drinking age, a blocking message is shown and the
// promise never resolves (the app does not continue). Nothing is saved, so the question is asked
// again next time the app starts.
import { updateSettings } from "./model.js";
import { el } from "./ui.js";

// The privacy policy ships in the app as www/privacy.html (works offline). The same file is hosted at
// the public URL entered in Play Console.
export const PRIVACY_URL = "privacy.html";

const CSS_HREF = "css/gate.css";

// Adds css/gate.css once and waits (briefly) for it so the screen never shows unstyled.
function loadCss() {
  if (document.querySelector('link[data-gate-css]')) return Promise.resolve();
  return new Promise((resolve) => {
    const link = el("link", { rel: "stylesheet", href: CSS_HREF, attrs: { "data-gate-css": "" } });
    link.addEventListener("load", resolve);
    link.addEventListener("error", resolve);
    setTimeout(resolve, 1500);
    document.head.append(link);
  });
}

// Makes everything except the gate unreachable (keyboard, screen readers, clicks).
function isolate(gate) {
  const others = [...document.body.children].filter((n) => n !== gate);
  for (const n of others) n.inert = true;
  document.documentElement.classList.add("gate-open");
  return () => {
    for (const n of others) n.inert = false;
    document.documentElement.classList.remove("gate-open");
  };
}

function statsDisclosure() {
  return el("section", { className: "gate-block", attrs: { "aria-labelledby": "gateStatsTitle" } },
    el("h2", { id: "gateStatsTitle", text: "Anonymous usage statistics" }),
    el("p", { text: "To learn which features help, the app can send anonymous usage counts when you are online. " +
      "While you are offline they wait on your phone and are sent later." }),
    el("p", { className: "gate-sub", text: "Sent:" }),
    el("ul", { className: "gate-list" },
      el("li", { text: "Which features you use, for example that a drink was logged or a trip was started" }),
      el("li", { text: "Fixed details like drink type (alcoholic or not) and category (beer, wine, ...), and counts such as number of trips" }),
      el("li", { text: "The hour it happened (not the minute), the platform (Android or web) and a random ID made for this install" })),
    el("p", { className: "gate-sub", text: "Never sent:" }),
    el("ul", { className: "gate-list" },
      el("li", { text: "Your notes, drink or trip names, people's names, prices or anything else you type" }),
      el("li", { text: "Your name, email, contacts, location or advertising ID. There are no accounts and no ads." })),
    el("p", {}, "Your drinks log is stored on your phone. There is no account and no copy of it on our servers. " +
      "If Android backup is turned on, the log is included in your own Google backup. ",
      el("a", { href: PRIVACY_URL, text: "Read the privacy policy" }), "."));
}

function blockedScreen(gate) {
  const title = el("h1", { id: "gateTitle", tabIndex: -1, text: "Sorry, you can't use Port & Pour" });
  gate.replaceChildren(el("div", { className: "gate-card" },
    title,
    el("p", { text: "This app is only for people who are of legal drinking age where they are." }),
    el("p", { className: "small", text: "Nothing was saved. You can close the app now." })));
  title.focus();
}

// Returns Promise<state>: the same object if nothing changed, otherwise a new state to save.
export async function ensureFirstRun(state) {
  if (state.settings.ageConfirmed) return state;
  await loadCss();

  return new Promise((resolve) => {
    const gate = el("div", { className: "gate", attrs: { role: "dialog", "aria-modal": "true", "aria-labelledby": "gateTitle" } });
    const restore = isolate(gate);
    const title = el("h1", { id: "gateTitle", tabIndex: -1, text: "Welcome to Port & Pour" });
    const err = el("p", { className: "gate-error", id: "gateErr", attrs: { role: "alert" } });
    const yes = el("input", { type: "radio", name: "gateStats", id: "gateStatsYes", value: "on" });
    const no = el("input", { type: "radio", name: "gateStats", id: "gateStatsNo", value: "off" });
    const choice = el("fieldset", { className: "gate-choice", attrs: { "aria-describedby": "gateErr" } },
      el("legend", { text: "Share anonymous usage statistics?" }),
      el("label", { className: "gate-pick", htmlFor: yes.id }, yes, " Yes, share anonymous statistics"),
      el("label", { className: "gate-pick", htmlFor: no.id }, no, " No, don't share"),
      el("p", { className: "small", text: "You can change this any time in Settings." }));

    const confirm = el("button", { type: "submit", className: "btn2 primary gate-btn", text: "I am of legal drinking age" });
    const decline = el("button", { type: "button", className: "btn2 gate-btn", text: "I am not",
      onclick: () => blockedScreen(gate) });

    const formEl = el("form", { className: "gate-card", noValidate: true },
      title,
      el("section", { className: "gate-block", attrs: { "aria-labelledby": "gateAgeTitle" } },
        el("h2", { id: "gateAgeTitle", text: "Legal drinking age" }),
        el("p", { text: "Port & Pour is a drink tracker for adults. Please confirm you are of legal drinking age " +
          "where you are: at least 18, or older where local law sets a higher age." })),
      statsDisclosure(),
      choice,
      err,
      el("div", { className: "gate-actions" }, confirm, decline));

    formEl.addEventListener("submit", (ev) => {
      ev.preventDefault();
      if (!yes.checked && !no.checked) {
        err.textContent = "Please choose whether to share anonymous usage statistics.";
        choice.classList.add("invalid");
        yes.focus();
        return;
      }
      restore();
      gate.remove();
      resolve(updateSettings(state, { ageConfirmed: true, statsOptOut: no.checked }));
    });
    for (const r of [yes, no]) r.addEventListener("change", () => { err.textContent = ""; choice.classList.remove("invalid"); });

    gate.append(formEl);
    document.body.append(gate);
    title.focus();
  });
}
