# Cruise Notebook

A phone web app for cruises: count drinks on a drink package, track casino sessions, and keep notes.
Works on Android (no root) and iPhone. No app store needed. Works offline after the first load.

## Drinks tab
- A **note box above the buttons**. Type a note, tap a +1 button, and the note is saved with that drink, then the box clears.
- Two big buttons: **Alcoholic +1** and **Non-alcoholic +1**, each with **Undo −1**.
  Undo removes the most recent drink of that type. If the note box is empty, that drink's note is put back in the box.
- **Today's drinks**: each drink with its time and note.
- **Edit any drink**: tap it (today or on Previous days) to change its type, date/time or note, or delete it.
  Changing the time to a different day moves the drink to that day.
- The day resets at **6:00 AM** (phone's clock).
- **Previous days →** opens a page with every past day's drinks, grouped by cruise.
- **Settings & backup**: daily alcoholic limit, cruise name and start date, **Start new cruise**, and "Copy all data as text".

## Casino tab
- Add a session: game, amount in, amount out (leave blank while still playing), note.
- Shows the **result for the current cruise** (in, out, won/lost).
- Tap a session to edit or delete it, including adding the cash-out later.
- **Loss limit per cruise**: warning at 80% and when reached. A session still being played counts as losing its full buy-in.
- Past cruises' totals and sessions are kept below.

## Notes tab
- **Next cruise ideas**: a checklist kept across all cruises.
- **Staff we enjoyed**: name, role, where on the ship, note. Kept across all cruises, grouped by the cruise you met them on.

## Install on your phone
**iPhone:** open the link in **Safari** → Share button → **Add to Home Screen** → Add.
**Android:** open the link in **Chrome** → ⋮ menu → **Install app** / **Add to Home screen** → Install.
Then open it **once from the home-screen icon while you have internet**, so it saves itself for offline use.
Test it in Airplane Mode before you sail.

## Warnings
- Data lives only on that phone. Uninstalling the app or clearing browser data deletes it.
  On iPhone, the home-screen app and Safari keep separate data, so always open it from the home-screen icon.
  Use "Copy all data as text" now and then to keep a backup in your Notes app.
- The 6 AM reset uses the phone's clock. If the phone's time differs from ship time, the reset happens at a different moment than the ship's.
- This is a personal tally, not the ship's record. The ship's system is what you are billed and limited by.
- Do not rename this repository: the web address would change and installed home-screen icons would stop working.

## Updating
After changing any file, bump `VERSION` in `sw.js` so installed phones fetch the new version.
The storage key `drinkCounter.v1` in `common.js` must not change, or existing data will not load.
