# Spin or Stay (oTree) — linear utility / Herstein–Milnor Axiom 3

## What's in here
- `spin_or_stay/` — the oTree app: pages (Welcome, Ranking, Ready, Game, Thanks), trial design, data export, results report
- `_static/spin/` — game script, analysis code, results charts
- `settings.py` — session config and the class room (`econ_class`)

## Deploy on Heroku (dashboard + GitHub)
1. Upload everything in this folder to a GitHub repository.
2. Heroku: create a new app → **Deploy** → GitHub → connect the repository.
3. **Settings → Config Vars**:
   - `OTREE_ADMIN_PASSWORD` = your password
   - `OTREE_PRODUCTION` = `1`
   - `OTREE_AUTH_LEVEL` = `STUDY`
4. **Resources → Add-ons**: Heroku Postgres (Essential 0).
5. **Deploy → Deploy Branch**.
6. **Resources**: `web` dyno on (Basic).

## Running the experiment
- Admin: open the app → log in (`admin` + your password).
- **Rooms → Advanced Economic Theory class → create a session** (e.g. 40 participants).
- Students open: `https://YOUR-APP.herokuapp.com/room/econ_class`
- Results: **Sessions → your session → Report** (button "Show demo data" for a preview).
- Raw data: **Data → spin_or_stay (custom_export)** → CSV, one row per choice.

## Test locally
```
pip install otree
otree devserver
```
