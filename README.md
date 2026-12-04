# Spin or Stay (oTree): adaptive test of linear utility (Herstein–Milnor)

Prizes: 📺 65" 4K TV (top), 🎧 AirPods Pro (middle), ✖️ nothing.
Each player answers 100 two-wheel questions (~12–15 minutes).

## Design (adaptive)
1. **Find the switch point**: two interleaved staircases on the plain question
   (AirPods for sure vs k% TV, k = 10…90%), then 2 confirm questions.
2. **Test every mixture**: 27 mixed versions (α = 10…90% of the plain wheel kept,
   mixed with nothing / AirPods / TV), each asked just below and just above the
   player's switch point = 54 questions.
3. **Zoom in**: where a choice flips, the next chance in the same direction is asked
   (max 2 per version, max 15 in total).
4. **Repeats** (noise baseline) and **4 sanity checks** fill the rest to 100.
Stages 2–4 are shuffled together.

## What's in here
- `spin_or_stay/__init__.py`: the adaptive engine, pages, data export, results data and demo players
- `spin_or_stay/*.html`: pages and the results report
- `_static/spin/game.js`: the wheel game; `_static/spin/results.js`: results charts
- `settings.py`: session config and the class room (`econ_class`)

## Update the Heroku app
1. Upload all files to the GitHub repository (replace the old ones; delete
   `_static/spin/analysis.js` and `_static/spin/results_core.js` if they are still there).
2. Heroku → **Deploy → Deploy Branch**.
3. Create a **new** session (old sessions keep the old design).

## Running the experiment
- Admin: log in (`admin` + your password).
- **Rooms → Advanced Economic Theory class → create a session** (e.g. 12 participants).
- Students open: `https://YOUR-APP.herokuapp.com/room/econ_class`
- Results: **Sessions → your session → Report** ("Show demo data" for a preview).
- Raw data: **Data → spin_or_stay (custom export)**, one row per choice.
