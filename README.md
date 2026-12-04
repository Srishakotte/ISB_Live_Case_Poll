# Case Poll

Live class poll for case discussions. The professor asks a question, students vote from their phones, and the results show up as a live bar chart on the projector.

**Live:** https://isb-live-case-poll.onrender.com

## Pages

A nav bar at the top of every page switches between them.

| URL | Who | What |
|-----|-----|------|
| `/` | Students (phone) | Tap an option to vote. Can change their vote while voting is open. |
| `/screen` | Projector | Big live bar chart, plus a QR code students scan to join. |
| `/admin` | Professor | Write questions (launch now or save to a list), reveal/hide results, close/reopen voting, reset. Needs the admin key. |

## Features

**Professor**
- Multiple choice with 2 to 6 options, plus quick presets: Yes/No, Yes/No/Not sure, A/B/C/D, agree scale
- Question list: prepare questions before class, launch them one by one, relaunch for a fresh vote
- Launch on the fly from the same form
- Results mode per question: **hidden until reveal** (default, avoids students copying the majority) or **live**
- Peek at hidden results on the professor's own screen only
- Close/reopen voting, reset votes
- Login with admin key, with a "Show key" option and clear errors ("Wrong key" vs "Cannot reach the server")

**Students**
- Join by QR code or short link, no login, anonymous
- One vote per phone, can change it while voting is open
- See class results on their phone once they're revealed

**Projector**
- Live bar chart with counts and %, leading option highlighted
- In hidden mode shows only "X votes in" until the professor reveals
- QR code + short link; "Hide QR + menu" for a clean view

**Under the hood**
- Live updates with Server-Sent Events (no page reloads); reconnects automatically
- Updates are batched every 250 ms so a burst of votes doesn't flood every screen
- QR code generated on our own server (`qrcode` package) from the address the page was opened on, so it's always correct locally and when deployed

## Run locally

```bash
npm install
cp .env.example .env    # then set ADMIN_KEY in .env
npm start               # http://localhost:3000
npm test                # 17 tests
```

On Windows PowerShell, create `.env` with:
```powershell
Set-Content -Path .env -Value "ADMIN_KEY=your-key"
```

On startup the terminal prints where the key came from: `ADMIN_KEY env var` or `default (prof123)`.
Open pages through the server (`localhost:3000/...`), not VS Code Live Server or by double-clicking the HTML files.

## Deploy (Render)

1. render.com → New → Web Service → pick this repo.
2. Language **Node**, build `npm install`, start `npm start`, region Singapore, Free plan.
3. Environment → add `ADMIN_KEY` (Render doesn't read `.env`).
4. Every push to `main` redeploys automatically. If a deploy breaks, use **Rollback** on Render's Events page.

The free plan sleeps after ~15 minutes idle; open the link a minute before class.

## API

Public:

| Method | URL | Used by | Purpose |
|---|---|---|---|
| GET | `/api/poll` | tests, debugging | Current poll (counts are `null` while hidden) |
| POST | `/api/vote` | vote page, tapping an option | `{ pollId, optionId, voterId }` → `{ ok: true }` |
| GET | `/api/stream` | vote + projector pages | Live updates (Server-Sent Events) |
| GET | `/api/qr` | projector page | QR image + join link |

Professor (header `x-admin-key`, or `?key=` for the stream):

| Method | URL | Button |
|---|---|---|
| GET | `/api/admin/check` | Login **Enter** |
| GET | `/api/admin/stream` | Opens after login |
| GET | `/api/admin/state` | (debugging) |
| POST | `/api/admin/poll` | **Launch now** |
| POST | `/api/admin/questions` | **Save to question list** |
| DELETE | `/api/admin/questions/:id` | **✕** on a saved question |
| POST | `/api/admin/questions/:id/launch` | **Launch / Relaunch** |
| POST | `/api/admin/reveal` / `hide` | **Reveal / Hide results** |
| POST | `/api/admin/close` / `open` | **Close / Reopen voting** |
| POST | `/api/admin/reset` | **Reset votes** |

## How the code is laid out

```
src/pollStore.js   the brain: all poll rules (create, vote, close, reveal, reset, question list) + change events
server.js          the doorway: routes, admin key check, live stream, batching, QR
public/            frontend: vote.html, screen.html, admin.html + shared.js (helpers, nav) + common.css
test/              pollStore unit tests + an HTTP end-to-end test
```

Backend = `server.js` + `src/`. Frontend = `public/`.

## Adding a feature

1. Add the logic to `src/pollStore.js`, with a test in `test/`.
2. Add a route in `server.js`.
3. Add the button/UI in the right page in `public/`.
4. `npm test` must pass, then commit and push. Always `git pull` before starting.

## Current limits (on purpose, to keep the core simple)

- One active poll at a time. Launching a new one replaces the old one.
- Votes and the question list are in memory, so a server restart clears them.
- One vote per phone browser (stored in localStorage). Good for class, not a secure election.

## Planned

- Short-text answers
- Poll history, ask again with before/after comparison, CSV export
- Optional "ask for name" per poll (names shown to the professor only)
