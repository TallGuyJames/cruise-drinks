# Drink Counter

A phone web app for counting drinks on a cruise drink package.
Works on Android (no root) and iPhone. No app store needed. Works offline after the first load.

## What it does
- A **note box above the buttons**. Type a note, tap a +1 button, and the note is saved with that drink, then the box clears.
- Two big buttons: **Alcoholic +1** and **Non-alcoholic +1**, each with **Undo −1**.
  Undo removes the most recent drink of that type. If the note box is empty, that drink's note is put back in the box.
- **Today's drinks**: each drink with its time and note.
- **Edit any drink**: tap it (today or on Previous days) to change its type, date/time or note, or delete it.
  Changing the time to a different day moves the drink to that day.
- The day resets at **6:00 AM** (phone's clock).
- **Previous days →** opens a separate page with every past day's drinks, times, and notes.
- Optional daily alcoholic limit with a warning when you get close.
- "Copy all data as text" for a backup (includes every drink's note).

## Install on your phone (after it is hosted on GitHub Pages)
**iPhone:** open the link in **Safari** (not Chrome) → Share button → **Add to Home Screen** → Add.
**Android:** open the link in **Chrome** → ⋮ menu → **Add to Home screen** / **Install app** → Install.
Open it once from the home screen while you still have internet, so it saves itself for offline use.

## Warnings
- Data lives only on that phone. Uninstalling the app or clearing browser data deletes it.
  On iPhone, the home-screen app and Safari keep separate data, so always open it from the home-screen icon.
- The 6 AM reset uses the phone's clock. If the ship changes time zones and your phone does not follow ship time
  (or follows it when the ship's package does not), the reset will happen at a different moment than the ship's.
- This is a personal tally, not the ship's record. The ship's system is what you are billed and limited by.

## Updating
After changing any file, bump `VERSION` in `sw.js` so installed phones fetch the new version.
