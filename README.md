# paper-crane-post-flight

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/gashen0/paper-crane-post-flight/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/gashen0/paper-crane-post-flight/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**Paper Crane Post** — an original offline flight game. The valley mail must
get through: fly the little red biplane over a terraced river valley at
golden hour, thread every golden ring on the route, then put her down on the
lit grass strip by the village.

- **Hand-written software 3D** on Canvas 2D: shaded heightfield terrain with
  terraced paddies, a winding river, pine slopes and snow-dusted peaks, a
  village with a five-tier pagoda and lit windows, hot-air balloons, drifting
  clouds, windsock and runway edge lights. No libraries, no network, no
  external assets.
- **Three routes** — Sunset Valley (10 rings), Dawn Ridge (12, crosswind) and
  Dusk Peaks (14, gusts, strip lights) — each with its own sky, sun and wind.
- **Real instruments:** compass tape with heading, speed and altitude tapes,
  artificial horizon, throttle, climb rate, wind, a live minimap with the
  course line, off-screen target arrow and ring distance readout.
- **Flight feel:** banking turns, throttle/energy management (climbs bleed
  speed, dives gain it), stall warning and nose-drop, boost with speed lines,
  wingtip vapour trails, gusts, chase / cockpit / far cameras, mouse or
  keyboard steering, synthesized engine, wind and chime audio.
- **Scoring:** ring points, dead-centre bonuses, combo multiplier, landing
  and time bonuses, star-rated results and a persistent best score.

## Controls

`←`/`→` (or `A`/`D`) bank and turn · `↑`/`↓` (or `W`/`S`) climb and dive ·
`Shift`/`Ctrl` throttle · `Space` boost · `C` camera · `P` pause · `M` mute ·
`R` restart. Or hold the mouse and drag to steer.

## Run it

```sh
node serve.ts
# then open http://localhost:8080 — or just open game/index.html in a desktop browser
```

Source layout: `game/index.html` (stage, HUD, screens, styles),
`game/src/main.js` (world, flight model, software-3D renderer, HUD, audio),
`main.ts` (hands `game/` and `screenshots/` in with a dossier).
