# Chess Blunder Tracker

**Live app: <https://ckrishnan.github.io/chess-trainer/>**

A phone-first web app (PWA) that reads your recent chess.com games, finds the moments where you were
winning and one move flipped the game, and turns them into a trainer.

Built for a family pool of chess.com accounts:

| Account | Games in the shipped cache | Single-move blunders | Winning endgames lost |
| --- | --- | --- | --- |
| [Wildcats98](https://www.chess.com/member/wildcats98) | 500 | 93 | 7 |
| [thanos_is_a_fatty](https://www.chess.com/member/thanos_is_a_fatty) | 279 | 60 | 2 |
| [PowerBoyK](https://www.chess.com/member/powerboyk) | 96 | 38 | 0 |

## What it does

1. **Scans your last 500 blitz and rapid games** on chess.com and flags every position where you were up
   **+1.5 or more** and your single move dropped you to **−1.5 or worse**.
2. **Flags endgames you threw away** — positions with no queens, at least one pawn and at most one piece
   (rook, bishop or knight) per side, where you were winning, but you lost the game.
3. **Flags opening errors** — inside the **first 8 moves** you were up at least **+1.5**, and one move handed the
   advantage straight back (down to 0.0 or worse). The card shows the opening name, the line that led there and the
   move you played vs the best move, which makes it easy to see which opening lines need prep. Analysis from older
   versions is re-run on the next scan to pick these up (cached engine evaluations are reused).
4. **Filter by colour** — All / White / Black, everywhere.
5. **Blunder trainer** — the position before your mistake. Play a move and the engine tells you whether you kept the
   win; a wrong move costs one of **three attempts** and shows the damage: the position after your move with the
   opponent's best answer marked by a red arrow ("Black answers Qxe6"), then **Try again** hands the puzzle back. Once
   you solve it your piece **stays on the square you chose** and the continuation plays on from there; if you run out
   of tries, the best line from the puzzle position is shown instead. Either way you step through it move by move
   with **◀ / ▶**, with the current move highlighted and the eval bar following. Missed positions come back later in
   the session.
   An **evaluation bar** sits next to the board: before your move it shows the stored analysis (the same number as
   the prompt), and once you move it shows the fresh evaluation of the position you left behind.
   **Evaluations always read from White's point of view** — `+` means White is better, `−` means Black is better —
   so a 2.5 advantage for Black is shown as `−2.5` in the bar, the prompt and the lists alike.
   **Tap a piece to see its legal moves** as dots — a ring means that square holds a piece you can capture — then tap
   the destination (or drag the piece).
   **You can draw arrows** while you think. On a computer, hold the right mouse button and drag from square to
   square — a translucent arrow follows the cursor, like on lichess — and right-click a square to clear them. On a
   phone, press *Draw arrows* and tap the start then the end square (tap an arrow again to remove it, *Clear arrows*
   wipes them). Your arrows are amber, the engine's best move is cyan, and everything clears when the position
   changes.
6. **Opening trainer** — the opening error position is played out against the engine with exactly the same UX as
   the endgame trainer below.
7. **Endgame trainer** — play the winning endgame against the engine at a chosen strength,
   **800–2000 Elo in 100 Elo steps**, with hints, take-backs, restart and a **live evaluation bar** (re-searched at
   20 000 nodes whenever it is your turn). The opening drill shares the same component, so it behaves identically.
8. **Every game links back to chess.com** so you can open the original game.

## How it works

Everything runs on the device. There is no server, no account and no API key.

```
chess.com public API  →  parse PGN (chess.js)  →  Stockfish WASM (worker)  →  IndexedDB cache  →  trainer UI
```

| Stage | Detail |
| --- | --- |
| Fetch | Newest monthly archives first, until 500 blitz/rapid games are collected. Months are cached locally. |
| Screen | Every position where it is **your** turn is searched at **5,000 nodes**. Cached per `fen|nodes`. |
| Verify | Only positions where you were +1.5 go deeper: the position before and after your move at **50,000 nodes**. A blunder is kept when the before position is ≥ +1.5 for you **and** the after position is ≤ −1.5. |
| Endgame rule | No queens, ≥ 1 pawn on the board, ≤ 1 non-pawn piece per side. The first position in such an endgame where you were ≥ +1.5 is stored if the game was a loss. |
| Opening rule | Inside the first 8 full moves (`OPENING_MOVES`), a move that started at ≥ +1.5 for you and left you at ≤ 0.0. Verified before/after at verification depth like a blunder; the first such move in a game is kept, with its opening name and SAN line. |
| Cache | IndexedDB, keyed by game URL and `fen|nodes`, tagged with the engine, the settings and the analysis version. New games, games affected by a settings change, and games analysed before opening errors existed (version bump) are re-analysed; cached positions are reused. |
| Progress | A cancelled scan resumes where it stopped — results are written game by game. |

**Measured speed** (single-threaded Stockfish 19 Lite WASM, laptop):

| Work | Cost |
| --- | --- |
| 5,000-node screening search | ~18 ms per position |
| 50,000-node verification search | ~128 ms |
| Engine start-up | ~0.4 s |
| 200 games cold scan | ~2 min (about 5 min per 500 games) |
| "Scan for new games" once analysed | ~2 s |

On a phone expect roughly 2–3× the laptop time, so a cold 500-game scan is about 10–15 minutes. That is why the
app can ship a pre-analysed cache (see below).

## Install on an Android phone

The app is a PWA, so there is no store and no APK:

1. Open <https://ckrishnan.github.io/chess-trainer/> in Chrome on the phone.
2. Chrome menu → **Add to Home screen** / **Install app**.
3. In the app: **Load the pre-analysed family cache** → pick your username → start drilling.

Updates roll out automatically: the service worker (`autoUpdate`) picks up a new build the next time the app is
opened. Keep the tab in the app switcher or just reopen it from the home screen.

### Deploying to GitHub Pages

`.github/workflows/deploy.yml` builds, tests and publishes `dist/` on every push to `main`.
In the repository settings set **Pages → Source → GitHub Actions**. `vite.config.ts` uses `base: './'`, so the app
works from any repository sub-path without further configuration.

## Running locally (Fedora laptop)

```bash
./start_dev.sh           # one go: installs if needed, then serves http://localhost:5173
./start_dev.sh --host     # same, plus reachable from a phone on the same Wi-Fi

npm install
npm run dev          # http://localhost:5173
npm test             # vitest: analysis core, cache import/export
npm run lint         # oxlint
npm run build        # type-check + production build into dist/
npm run preview      # serve dist/ on http://localhost:4173
```

The service worker and manifest are only generated for `build` + `preview`, so use `npm run preview` to test the
installable behaviour.

## Sharing one analysis across devices

The cache JSON is the sync format, and importing always **merges** (drill progress is never lost).

* **Laptop → phone:** open the app on the laptop in desktop Chrome, scan every username you care about, then
  **Settings → Export cache** and send the file to the phone (Drive, USB, email). On the phone:
  **Settings → Import cache**.
* **Shipped cache:** the same file can be published with the app as `public/seed/family-cache.json` and pulled in
  with **Load the pre-analysed family cache** (home screen or Settings). It is fetched on demand and is not part of
  the offline precache.
* **Phone → laptop:** export on the phone (Android share sheet) and import on the laptop.

### Refreshing the shipped cache

```bash
# 1. In desktop Chrome (npm run preview), scan each username, then Settings -> Export cache
# 2. Strip the PGNs and replace the published seed
npm run seed -- ~/Downloads/chess-blunder-cache-2027-01-01.json
npm run build
```

## Settings

| Setting | Default | Notes |
| --- | --- | --- |
| Winning threshold | +1.5 | Position before your move, from your point of view. |
| Flip threshold | −1.5 | Position after your move, from your point of view. |
| Screen depth | 5,000 nodes | Lower is faster but can miss winning positions. |
| Verify depth | 50,000 nodes | Quality gate for the reported blunders and the best move shown. |
| Games to check | 500 | 200 / 500 / 1000. |
| Engine strength (endgame drill) | 1400 | 800–2000 in steps of 100. |

Changing a setting re-runs analysis on the next scan, but every position evaluation already in the cache is reused,
so it is usually fast.

Stockfish's own `UCI_Elo` floor is 1320, so levels below that are produced with a Skill Level plus a node cap
(`src/analysis/strength.ts`) — retune if 800–1300 feels too strong or too weak.

## Privacy and security

* Data comes from the public chess.com read-only API; no credentials are used or stored.
* Games, blunders and settings stay in the browser (IndexedDB + `localStorage`). Nothing is sent anywhere.
* Only blitz and rapid games are fetched and stored; bullet is ignored on purpose.
* The engine is a locally served WASM build, so analysis works offline once the app is installed.

## Project layout

```
public/engine/     Stockfish 19 Lite single-threaded WASM (1.8 MB) + GPLv3 licence text
public/seed/       Pre-analysed family cache served with the app
public/icons/      PWA icons (192, 512, maskable 512)
src/analysis/      chesscom.ts  pgn.ts  material.ts  uci.ts  engine.ts  strength.ts
                   scan.ts (blunder/endgame rules)  scanner.ts (fetch + cache orchestration)
                   cache.ts (IndexedDB, export/import)  types.ts
src/state/         store.ts (tiny store + prefs)  actions.ts (scan, drill progress, import/export)
src/components/    Board.tsx  ScanPanel  BlundersPanel  BlunderDrill  OpeningsPanel  OpeningErrorDrill
                   EndgamesPanel  EndgameDrill  PositionDrill (shared vs-engine drill)  GameMeta  SettingsPanel
src/test/          vitest suites for the rules, UCI parsing, PGN and cache merge
scripts/           make-seed.mjs
```

## Open source

| Component | Licence |
| --- | --- |
| [Stockfish](https://stockfishchess.org/) via [stockfish.js](https://github.com/nmrugg/stockfish.js) 19 | GPL-3.0 (see `public/engine/COPYING-stockfish.txt`) |
| [chess.js](https://github.com/jhlywa/chess.js) | BSD-2-Clause |
| [react-chessboard](https://github.com/Clariity/react-chessboard) | MIT |
| [React](https://react.dev/), [Vite](https://vite.dev/), [vite-plugin-pwa](https://vite-pwa-org.netlify.app/) | MIT |

## Known limits

* Only standard chess games with a PGN are analysed; bullet games are excluded by design.
* A stalemate or draw from a winning position is not counted as a blunder (the move must hand the advantage to the
  opponent). Lower the flip threshold to 0 to include draws.
* The endgame trainer auto-promotes to a queen.
* Only the first throwaway advantage inside a game's opening is kept as an opening error.
* The seed cache has no PGNs, so re-analysing a seed game with different settings (or to pick up opening errors) needs a fresh scan.
