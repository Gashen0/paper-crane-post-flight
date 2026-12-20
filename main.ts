// Paper Crane Post entry (Node 22, standard library only).
//
// The game itself is this directory's game/ folder: plain static files a
// desktop browser loads offline (game/index.html plus game/src/main.js, a
// hand-written software-3D flight game on Canvas 2D — terraced river valley,
// golden rings, a red mail biplane, full HUD instruments, three routes,
// synthesized WebAudio; no library and no network request).
//
// This program hands the entry in: it copies game/ and screenshots/ from
// beside this file to /output and writes /output/dossier.json, the summary
// the judge reads, using the vendored make.fun library.
// Screenshots: 1-title.jpg (route select over the valley), 2-flight.jpg
// (chase view threading the rings), 3-cockpit.jpg (cockpit instruments in a
// bank), 4-landing.jpg (final approach to the lit strip at dusk).
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's caps: at most 4 screenshots of 256 KiB, a bounded game/ tree.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log('dossier.json written to ' + out);
} catch (err) {
  console.error('main.ts: no dossier.json written: ' + (err as Error).message);
  process.exitCode = 1;
}
