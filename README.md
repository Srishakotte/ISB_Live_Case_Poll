# Case Poll

Live class poll for case discussions. The professor asks a question, students vote from their phones, and the results show up as a live bar chart on the projector.

## Pages

| URL | Who | What |
|-----|-----|------|
| `/` | Students (phone) | Tap an option to vote. Can change their vote while voting is open. |
| `/screen` | Projector | Big live bar chart, plus a QR code students scan to join. |
| `/admin` | Professor | Write questions (launch now or save to a list), reveal/hide results, close/reopen voting, reset. Needs the admin key. |

## Features so far

- Multiple choice with 2 to 6 options, plus quick presets: Yes/No, Yes/No/Not sure, A/B/C/D, agree scale
- Question list: prepare questions before class, launch them one by one, relaunch for a fresh vote
- Launch on the fly from the same form
- Results mode per question: **hidden until reveal** (default, avoids students copying the majority) or **live**
- Professor can peek at hidden results on their own screen only
- Students see class results on their phone once they're revealed
- Updates are batched (every 250 ms) so a burst of votes doesn't flood every screen

## Run locally

```bash
npm install
npm start          # http://localhost:3000
npm test           # core logic tests
```

Admin key defaults to `prof123`. Set your own with `ADMIN_KEY=something npm start`.

## Deploy (get a live link)

Render (free):
1. Push this folder to a GitHub repo.
2. render.com → New → Web Service → pick the repo.
3. Build command `npm install`, start command `npm start`.
4. Add environment variable `ADMIN_KEY`.
5. You get a link like `https://case-poll.onrender.com`. Open `/admin` on your laptop, `/screen` on the projector, and students scan the QR.

Note: the free plan sleeps after inactivity, so open the link a minute before class. Railway works the same way.

## How the code is laid out

```
src/pollStore.js   all poll rules (create, vote, close, reset) + change events
server.js          HTTP routes, admin key check, live stream (Server-Sent Events)
public/            vote.html, screen.html, admin.html + shared.js / common.css
test/              pollStore unit tests + an HTTP end-to-end test
```

Every change goes through `pollStore`, which notifies the server, which pushes the new state to every open page. To add a feature: add a function in `pollStore.js` with a test, expose a route in `server.js`, then add the button/UI. Run `npm test` before shipping.

## Current limits (on purpose, to keep the core simple)

- One active poll at a time. Launching a new one replaces the old one.
- Votes and the question list are in memory, so a server restart clears them. History and CSV export come in Step 4.
- One vote per phone browser (stored in localStorage). Good for class, not a secure election.
