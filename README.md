# Port & Pour

Store title: **Port & Pour: Cruise Drinks**. Package id `com.singletongrouptravel.portandpour`.

A free, offline drink tracker for cruises and resort stays. No ads, no account; all data stays on the phone.

- **Today**: Alcoholic +1 / Non-alcoholic +1 with a note box, undo, today's drinks (tap to edit or delete),
  daily alcoholic limit warning, and break-even: value of drinks (your prices + gratuity) vs your drink package cost.
- **History**: previous days grouped by trip.
- **Library**: drink recipes that double as a logging picker (in progress).
- **Settings**: trips (name, first day, days, package cost per day), default prices per category, gratuity %,
  daily limit, privacy, copy data as text, full backup and restore (also imports data from the old Cruise Notebook web app).

The day resets at 6:00 AM by the phone's clock. This is a personal tally, not the ship's or resort's record.

## Develop
- Web app lives in `www/` (plain HTML + ES modules, no build step).
- `npm install`, then `npm test` to run the model tests.
- Serve `www` over http to try it in a browser: `npx serve www` (or `cd www && python -m http.server 5173`).
- Native app: Capacitor (`capacitor.config.json`, `webDir: www`).

See [docs/CONTRACT.md](docs/CONTRACT.md) for the data schema, module APIs and conventions.
