# Starward Frontier

[![Make.fun](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/c/best-space-exploration-game-20261204-1200)
[![Rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/iqbalbeladaz/space-exploration-game/rank.svg)](https://make.fun/c/best-space-exploration-game-20261204-1200)
[![Reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/iqbalbeladaz/space-exploration-game/reward.svg)](https://make.fun/c/best-space-exploration-game-20261204-1200)

**Starward Frontier** is a complete, original space exploration game built for the [Make the best space exploration game](https://make.fun/c/best-space-exploration-game-20261204-1200) bounty on [make.fun](https://make.fun/). Pilot the survey ship **SS Wayfarer** across the Ember Reach — a hand-built star system with a burning star, seven planets, two stations, three anomalies and two asteroid belts — and complete the **Grand Survey**: survey all 7 worlds, chart all 3 anomalies, and bring the findings home.

> **v1.1.0 — rebuilt 4 Dec 2026** in the session after the bounty opened: a docked-station highlight on the minimap, a sale chime and a scan-complete chime, Down-arrow braking, and the station `docked` flag now actually maintained.

## How to play

Open `game/index.html` in a desktop browser (or run `node serve.ts` and open http://localhost:8080). No network, no account, no build step — the game is plain static files.

- **WASD / arrow keys** — thrust and steer (inertia flight)
- **Click anywhere** — autopilot to that point in the system
- **E** — scan a nearby planet or anomaly, mine a nearby asteroid
- **Space** — brake
- **M** — mute the synthesised sound effects

## The game

- **7 planets worth reaching** — Cindral, Verdania, Thalassa, Kargath, Nimbus, Frostmere and Vesper, each with its own look, surface detail and survey reward.
- **3 anomalies** — the Derelict Ark, the Monolith and the Wormhole Remnant, each hiding a bigger payout and a stranger story.
- **Resources that matter** — Fuel (burned by thrust, refilled at stations), Hull (asteroid hits, solar flares and atmospheric grazes), Ore (mined from the belts, sold at stations) and Credits (surveys, charts and trade).
- **A discovery log** — every survey, chart, sale and disaster is written to the ship's log with a mission timestamp, beside a live objective tracker and a system minimap.
- **Win and lose** — complete the Grand Survey (10/10 targets) for the victory screen with full mission stats; lose the hull or run dry far from help and the Reach keeps its secrets.
- **Hazards** — asteroid collisions, Ember's solar-flare zone, planetary gravity and fuel management keep every crossing honest.

## Screenshots

![Title](screenshots/1-start.jpg)
![Exploring the Reach](screenshots/2-play.jpg)
![Mining the belt](screenshots/3-survey.jpg)
![Grand Survey complete](screenshots/4-end.jpg)

## Layout

- `main.ts` — the hand-in program (Node 22, standard library only): copies `game/` and `screenshots/` to the output and writes `dossier.json` via `vendor/makefun-game.ts`.
- `game/` — the playable game: `index.html` plus ES modules under `game/src/` (world simulation, canvas renderer, input, sound, screenshot scenes). No libraries, no network requests.
- `screenshots/` — four real renders of the game's own code (`?shot=start|play|survey|end&seed=1`, see `shots.json`).
- `serve.ts` — a tiny static server for local play-testing.
- `vendor/makefun-game.ts` — the make.fun library from the bounty kit, unchanged.

## License

MIT — see [LICENSE](LICENSE).
