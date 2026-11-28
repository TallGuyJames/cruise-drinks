# Drink Counter

A phone web app for counting drinks on a cruise drink package.
Works on Android (no root) and iPhone. No app store needed. Works offline after the first load.

## What it does
- Two big buttons: **Alcoholic +1** and **Non-alcoholic +1**, each with **Undo −1**.
- The day resets at **6:00 AM** (phone's clock). Old days are kept under "Previous days".
- A notes box per day that saves automatically.
- A timestamped log of today's taps.
- Optional daily alcoholic limit with a warning when you get close.
- "Copy all data as text" for a backup.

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
