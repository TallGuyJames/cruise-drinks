# Port & Pour: developer contract

Plain ES modules, no framework, no bundler. Capacitor `webDir` is `www/`. The app runs in a plain browser too.

## Run
- Tests: `npm test` (runs `node --test "test/*.test.js"`, Node 24+).
- Serve locally: `npx serve www` or `cd www && python -m http.server 5173`, then open `http://localhost:5173/index.html`.
  Pages are ES modules: open them over http, not `file://`.
- In a browser, storage is `localStorage`; in the app it is Capacitor Preferences.

## Files and owners
| Path | Purpose | Owner |
|---|---|---|
| `www/js/model.js` | Pure data functions (schema below) | foundation; changes need tests |
| `www/js/store.js` | load/save state | foundation |
| `www/js/ui.js` | `boot()`, `el()`, formatting, drink row, edit windows, `copyText` | foundation |
| `www/index.html`, `www/js/today.js` | Today / tracker | foundation |
| `www/history.html`, `www/js/history.js` | History by trip | foundation |
| `www/settings.html`, `www/js/settings.js` | Trips, prices, limit, privacy, backup/import | foundation |
| `www/library.html`, `www/js/library.js` | Drinks library (placeholder) | library agent |
| `www/js/recipes.js`, `www/data/recipes.json` | Recipe data access | library agent |
| `www/js/stats.js` | Anonymous usage stats (stub) | stats agent |
| `www/js/gate.js` | First-run 18+ and stats disclosure | gate agent |
| `www/privacy.html` | Privacy policy: the one canonical copy, shipped in the app (linked from the gate and Settings) and hosted publicly for Play. No scripts (`script-src 'none'`). | shared |
| `www/style.css` | Shared styles; add new rules at the end in a commented block per feature | shared |
| `capacitor.config.json`, `android/` | Native shell | android agent |
| `test/*.test.js` | `node:test` tests | whoever changes the code under test |

If you need a change in a file you do not own, keep it small and say so in your report.

## Conventions
- **No `innerHTML` (or `insertAdjacentHTML`, `outerHTML`) with any data.** Build DOM with `el()` from `ui.js` or `textContent`.
- **No inline scripts or styles.** Every page has this CSP meta tag (copy it to new pages):
  `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' https://*.posthog.com; object-src 'none'; base-uri 'none'; form-action 'self'`.
  No `style="..."` attributes and no `<style>` blocks; setting `element.style.x` from JS is fine.
- Every page loads one module (`<script type="module" src="js/<page>.js">`) whose first line of work is `const app = await boot();` (this runs `ensureFirstRun`).
- Change data only through `model.js` functions, then `await app.commit(nextState)`. Never mutate `app.state` in place.
  `commit` resolves `false` if saving failed: `app.state` is then rolled back, so re-render and do **not** `track()` the change.
- `track(event, props)`: event is snake_case; props values are numbers, booleans or fixed enum strings (kind, category, source). **Never** notes, names of people, trip names, drink names or any other text the user typed.
- No BAC estimates, no health or "safe to drive" claims, no cruise line brand names.
- Nav: the same 4 links in every page (`Today, History, Library, Settings`), current one has `class="on" aria-current="page"`.

## Data schema (v2)
One JSON object, stored under key `portandpour.state`. Money is integer **cents**. Times are epoch **ms**. Ids are UUID strings (`crypto.randomUUID()`; tests inject ids).

```js
{
  schema: 2,
  installId: "uuid",                 // random per install, used for anonymous stats
  people:  [{ id, name }],           // one default person "Me"
  trips:   [{ id, name, start: "YYYY-MM-DD", days: int|null, packagePerDay: cents|null }],
  drinks:  [{                         // flat, sorted by t ascending
    id, t, kind: "alc"|"non",
    name: string,                    // "" = show the category label
    category: "cocktail"|"beer"|"wine"|"spirit"|"mocktail"|"soda"|"coffee"|"water"|"other",
    price: cents,                    // menu price BEFORE gratuity
    note: string, recipeId: string|null,
    personId, tripId,
    dayKey: "YYYY-MM-DD"             // drink-day, stored so a time-zone change does not move old drinks
  }],
  favorites: ["recipeId", ...],
  settings: {
    dailyLimit: int|null, resetHour: 6, gratuityPct: 18,
    categoryPrices: { cocktail: 1400, beer: 900, wine: 1200, spirit: 1200, mocktail: 800, soda: 400, coffee: 500, water: 0, other: 500 },
                                     // a key missing from saved data (e.g. mocktail, added later) gets its default
    quickAlcCategory: "cocktail", quickNonCategory: "soda",   // what the +1 buttons log
    statsOptOut: false, ageConfirmed: false, isSupporter: false
  },
  activePersonId, activeTripId,       // new drinks get these
  draft: string                      // unsent note box text
}
```
Package cost is per person: `packagePerDay * days`; a package price of 0 or empty means "no package" (no percentage shown). Break-even value = sum of `price` x (1 + gratuityPct/100), rounded.
A drink-day runs from `resetHour` local time to `resetHour` the next day.

## model.js exports
Constants: `SCHEMA_VERSION`, `CATEGORIES`, `CATEGORY_LABELS`, `DEFAULT_CATEGORY_PRICES`, `DEFAULT_SETTINGS`, `LIMITS` (max lengths/counts).
`uuid` params default to `crypto.randomUUID`. `now` is epoch ms. Functions that change data return a new state.

| Function | Returns |
|---|---|
| `dayKey(t: ms\|Date, resetHour = 6)` | `"YYYY-MM-DD"` |
| `addDays(key, n)` | day key |
| `isDayKey(k)` | boolean (real calendar date) |
| `defaultKindFor(category)` | `"alc"\|"non"` |
| `createState(now, uuid?)` | new state (one person, one trip "My trip" starting today) |
| `normalizeState(raw, now, uuid?)` | cleaned v2 state; throws if `raw.schema !== 2` |
| `normalizeSettings(raw)` / `updateSettings(state, patch)` | settings / state (invalid values ignored; `categoryPrices` patch merges) |
| `setDraft(state, text)` | state |
| `addDrink(state, {kind?, name?, category?, price?, note?, recipeId?}, now, uuid?)` | `{state, drink}`; defaults: kind `alc`, category = quick category for kind, price = category price |
| `recipeToDrinkInput(recipe, settings)` | input for `addDrink` |
| `findDrink(state, id)` | drink\|null |
| `editDrink(state, id, {kind?, t?, name?, category?, price?, note?})` | state; new `t` recomputes `dayKey`; throws on unknown id, bad t or bad price |
| `deleteDrink(state, id)` | state |
| `undoLast(state, kind, now)` | `{state, removed\|null}`; latest drink of that kind today, active person |
| `drinksForDay(state, key, personId = active)` / `drinksForTrip(state, tripId, personId = active)` | drinks (pass `null` for everyone) |
| `valueOf(drinks, gratuityPct)` | cents |
| `totals(drinks, gratuityPct)` | `{alc, non, total, value}` |
| `dayList(state, personId = active)` | `[{key, drinks, totals}]` newest first |
| `limitStatus(alcCount, limit)` | `{level: "none"\|"near"\|"reached", left}` ("near" = 1 or 2 left) |
| `getTrip(state, id)`, `activeTrip(state)`, `tripsNewestFirst(state)` | trip(s) |
| `startTrip(state, {name, start, days?, packagePerDay?}, uuid?)` | `{state, trip}`; becomes active |
| `updateTrip(state, id, patch)` / `setActiveTrip(state, id)` | state |
| `packageCost(trip)` | cents\|null (null when days or price is missing or 0) |
| `breakEven(state, tripId, personId = active)` | `{packageCost, value, drinks, daysWithDrinks, diff, pct, reached}` (null fields when no package) |
| `fmtMoney(cents, signed?)`, `parseMoney(str)` (cents\|null\|NaN), `fmtHM(t)`, `drinkLabel(drink)` | strings/numbers |
| `exportText(state)` / `exportJSON(state)` | string; `exportJSON` leaves out `installId` |
| `importLegacy(jsonOrObject, now, uuid?)` | new v2 state from old `drinkCounter.v1` data; throws Error with a user-readable message |
| `parseImport(text, now, uuid?)` | `{state, source: "v2"\|"legacy"}`; throws on junk |
| `isFavorite(state, recipeId)` | boolean |
| `toggleFavorite(state, recipeId)` | state; adds or removes; invalid id or full list (`LIMITS.favorites`) leaves state unchanged |
| `replaceWithImport(current, imported)` | imported state keeping current `installId`, `statsOptOut`, `ageConfirmed`, `isSupporter` |

## Other module APIs
- `store.js`: `load(): Promise<state>` (creates and saves on first run; in a browser also migrates `localStorage["drinkCounter.v1"]`; keeps unreadable data under `portandpour.state.corrupt.<ms>`), `save(state): Promise<void>` (throws on failure), `STORAGE_KEY`.
- `ui.js`: `boot(): Promise<app>` where `app = { state, commit(next): Promise<boolean>, reload(): Promise<state> }` (built by `createApp(state, {save, load, configure, onSaveError})`, testable); `keepTimeIfUnchanged(originalT, enteredT)`; `el(tag, props, ...children)`, `$(id)`, `fmtDay(key)`, `fmtTime(t)`, `fmtMoney`, `parseMoney`, `toLocalInput(t)`, `fromLocalInput(v)`, `drinkItem(drink, onTap)`, `form(opts)` (generic dialog, see comment in file), `openDrinkEditor(app, id, onDone)`, `openTripEditor(app, tripOrNull, onDone)`, `copyText(text)`.
- `stats.js`: `configure(state)` (called by `boot` and `commit`), `track(eventName, props = {})` (no-op when `statsOptOut`), `flush(): Promise<void>` (called when the page is hidden; must never throw). Event times are rounded down to the hour before queuing and no `sent_at` is sent. Opting out sends nothing more (no opt-out event). While `POSTHOG_KEY` is empty it queues and sends nothing.
  Events used so far: `app_open {trips, drinks}`, `drink_logged {kind, category, fromRecipe}`, `drink_undone {kind}`, `drink_edited {kind, category}`, `drink_deleted`, `trip_started {hasPackage, days}`, `trip_edited {hasPackage}`, `price_changed {category}`, `export_text`, `export_json`, `import_done {source, drinks, trips}`, `recipe_viewed {recipeId}`, `recipe_favorited {recipeId}`, `library_search` (no props, never the query).
- `gate.js`: `ensureFirstRun(state): Promise<state>`. Return the same object if nothing changed; return a new state (e.g. `updateSettings(state, {ageConfirmed: true, statsOptOut})`) and `boot` saves it. Links to `privacy.html`.
- `recipes.js`: `loadRecipes(): Promise<Recipe[]>` (cached), `search(query = "", filters): Promise<Recipe[]>` = `filterRecipes(await loadRecipes(), query, filters)`, `getById(id): Promise<Recipe|null>`.
  Pure, no fetch: `filterRecipes(list, query, {category?, alcoholic?, tag?, ids?})` (every query word must match name, a tag (hyphenated tags also without hyphens) or an ingredient item; case- and accent-insensitive; quote marks in the query ignored; sorted by name), `queryWords(q)`, `ingredientLine(ingredient)`, `fmtAmount(n)`.

## Recipe JSON schema (`www/data/recipes.json`: an array)
```js
{
  id: "kebab-case-unique",          // stable forever: stored in drinks.recipeId and favorites
  name: "Mojito",
  category: one of CATEGORIES,      // decides the default price
  alcoholic: true|false,            // decides kind alc/non when logged
  ingredients: [{ amount: number, unit: "oz"|"ml"|"dash"|"tsp"|""..., item: "white rum" }],
  steps: ["..."],
  glass: "highball",
  garnish: "mint sprig",            // "" if none
  tags: ["rum", "classic"]
}
```
Generic names only: no brand names (spirits, cruise lines or bars). If a drink is renamed for that reason, keep its id and add the old name as a tag (e.g. `painkiller` is "Tropical Rum Cream" with tag `pain-killer`) so search still finds it.
Non-alcoholic mixed drinks use category `mocktail`; `cocktail` is for alcoholic ones only (a test checks this).

## Known gaps / notes
- Capacitor Android injects its bridge with `addDocumentStartJavaScript` on current WebViews (not affected by CSP). On very old WebViews without that feature it falls back to an inline `<script>`, which this CSP would block.
