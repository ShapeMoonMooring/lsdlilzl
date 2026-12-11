# Ladder Log

A phone-first web app for an 8-week ladder strength cycle: the plan is pre-written, you log weight, reps and RPE per set, and a rest timer starts each time you tick a set.

- **Workout** – today's session set by set, with warm-up and stop signals.
- **Plan** – all 32 sessions; tap one to open it.
- **Timer** – rest presets by load (light set, heavy set, between rounds, max test).
- **Results** – per-lift summary, next-cycle weights after the week-8 test, and a "Copy results" button that produces a text log to paste into a chat for analysis.
- **Settings** – language, working weights, rest durations, backup and restore.

Everything is stored in the browser on the phone (`localStorage`); there is no server or account.

## Run it

It is plain HTML, CSS and JavaScript with no build step.

```
python3 -m http.server 8000
```

Then open `http://localhost:8000`.

## Put it on your phone

1. In the repository on GitHub: **Settings → Pages → Deploy from a branch → `main`, folder `/ (root)`**.
2. Open the address GitHub shows there on your phone.
3. Use the browser's **Add to Home Screen** to get an app icon; it then also works offline.

## Languages

English and Russian are built in. The app follows the phone's language on first open and can be switched in Settings.

To add another language, copy the `en` block in `i18n.js`, translate the values, and add its name to `LANG_NAMES`. Missing keys fall back to English.
