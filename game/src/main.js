// Paper Crane Post — an original offline flight game.
// You fly a little red mail biplane over a terraced river valley at golden
// hour: thread every golden ring on the route, mind your speed, the wind and
// the mountains, then put her down on the grass strip by the village.
//
// Rendering is a hand-written software 3D pipeline on Canvas 2D: a shaded
// heightfield valley (terraced paddies, a winding river, pine slopes, a
// village with a pagoda, hot-air balloons), 3D rings and a runway, with the
// biplane drawn as a detailed vector sprite in chase view. No libraries, no
// network, no external assets; sound is synthesized with WebAudio.
//
// Controls: Left/Right (or A/D) bank and turn, Up/Down (or W/S) climb/dive,
// Shift/Ctrl throttle, Space boost, C camera, P pause, M mute, R restart.
// Screenshot scenes for the entry dossier: ?shot=title|flight|rings|landing.

const canvas = document.getElementById('view');
const ctx = canvas.getContext('2d');
let W = 1280, H = 720, DPR = 1;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
}
window.addEventListener('resize', resize); resize();

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;
function angLerp(a, b, t) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU;
  return a + d * t;
}
// Deterministic hash noise so the valley is the same every flight.
function hash2(x, z) {
  let n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
}
function smoothNoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  return lerp(lerp(hash2(xi, zi), hash2(xi + 1, zi), u),
              lerp(hash2(xi, zi + 1), hash2(xi + 1, zi + 1), u), v);
}

// ---------- routes ----------
const ROUTES = [
  {
    name: 'SUNSET VALLEY', title: 'Sunset Valley', rings: 10, wind: 4, par: 150,
    desc: 'Golden hour over the terraced paddies. A gentle first mail run down the river to the village strip.',
    sky: ['#2e1a5e', '#7a2e6d', '#e2603f', '#ffb347'], fog: [250, 140, 90],
    sun: '#ffd98a', sunDir: [-0.55, 0.34], ambient: 1.0, ringAlt: [90, 170],
  },
  {
    name: 'DAWN RIDGE', title: 'Dawn Ridge', rings: 12, wind: 9, par: 175,
    desc: 'First light, higher rings and a crosswind off the ridge. The balloons are already up — mind them.',
    sky: ['#1d2f66', '#4a5fa5', '#e88ca0', '#ffd9a0'], fog: [190, 160, 190],
    sun: '#ffe9c0', sunDir: [0.62, 0.26], ambient: 0.94, ringAlt: [130, 240],
  },
  {
    name: 'DUSK PEAKS', title: 'Dusk Peaks', rings: 14, wind: 14, par: 205,
    desc: 'Last post before dark. Tight rings between the peaks, gusty air, and the strip lights to guide you home.',
    sky: ['#12082e', '#3a1c5e', '#93355e', '#f07f4a'], fog: [120, 80, 120],
    sun: '#ffb37a', sunDir: [-0.3, 0.16], ambient: 0.82, ringAlt: [110, 280],
  },
];

// The river (and the valley floor) snakes north: x = riverX(z).
const riverX = z => Math.sin(z * 0.0016) * 420 + Math.sin(z * 0.00043 + 1.7) * 260;

// Terrain height in metres. Valley floor near the river, terraced slopes,
// then pine mountains with rocky, snow-dusted tops.
function terrainH(x, z) {
  const d = Math.abs(x - riverX(z));
  const hills = smoothNoise(x * 0.0016, z * 0.0016) * 130 + smoothNoise(x * 0.006, z * 0.006) * 26;
  let h;
  if (d < 150) h = 4 + hills * 0.05;                                   // flood plain / paddies
  else if (d < 620) {                                                  // terraced slopes
    const t = (d - 150) / 470;
    h = 10 + t * t * 210 + hills * 0.35;
    h = Math.round(h / 14) * 14;                                       // terrace steps
  } else {                                                             // mountains
    const t = (d - 620) / 900;
    h = 220 + t * t * 620 + hills * 1.15 + smoothNoise(x * 0.0007 + 9, z * 0.0007) * 260;
  }
  // Flatten the village bench and the runway strip (south end of the valley).
  const dv = Math.hypot(x - village.x, z - village.z);
  if (dv < 340) h = lerp(16, h, clamp((dv - 150) / 190, 0, 1));
  const dr = Math.abs(x - runway.x);
  const dzr = z < runway.z0 ? runway.z0 - z : z > runway.z1 ? z - runway.z1 : 0;
  if (dr < 170 && dzr < 780) // airfield clearing + a gentle approach corridor
    h = lerp(runway.y, h, clamp(Math.max((dr - 46) / 124, (dzr - 90) / 640), 0, 1));
  return h;
}
const village = { x: 0, z: 0 };
const runway = { x: 0, z0: 0, z1: 0, y: 14 };
village.x = riverX(-1250) + 210; village.z = -1250;
runway.x = riverX(-1750) + 120; runway.z0 = -2050; runway.z1 = -1480;

// Rings follow the river north, then curve back south to the strip.
function buildCourse(route) {
  const rings = [];
  const n = route.rings;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const z = lerp(-900, 2600, Math.sin(t * Math.PI * 0.86)) - t * t * 900;
    const sway = Math.sin(t * Math.PI * 2.6 + 0.6) * 330;
    const x = riverX(z) + sway;
    const alt = lerp(route.ringAlt[0], route.ringAlt[1], 0.5 + 0.5 * Math.sin(t * Math.PI * 3.1));
    rings.push({ x, y: Math.max(terrainH(x, z) + 55, alt), z, r: 34, passed: false, missed: false });
  }
  // Ring facing: toward the next ring (or the runway for the last one).
  for (let i = 0; i < n; i++) {
    const a = rings[i], b = rings[i + 1] || { x: runway.x, z: (runway.z0 + runway.z1) / 2 };
    a.heading = Math.atan2(b.x - a.x, b.z - a.z);
  }
  return rings;
}

// Scenery: pines, houses, balloons, clouds — placed once, deterministically.
const trees = [], houses = [], balloons = [], clouds = [];
(function scatter() {
  for (let i = 0; i < 900; i++) {
    const z = -2600 + hash2(i, 1) * 6200;
    const side = hash2(i, 2) > 0.5 ? 1 : -1;
    const d = 240 + hash2(i, 3) * 1150;
    const x = riverX(z) + side * d;
    const h = terrainH(x, z);
    if (h < 320) trees.push({ x, y: h, z, s: 0.8 + hash2(i, 4) * 0.9, tone: hash2(i, 5) });
  }
  for (let i = 0; i < 46; i++) {
    const a = hash2(i, 11) * TAU, r = 40 + hash2(i, 12) * 230;
    const x = village.x + Math.cos(a) * r, z = village.z + Math.sin(a) * r * 0.8;
    houses.push({ x, y: terrainH(x, z), z, s: 0.8 + hash2(i, 13) * 0.7, rot: hash2(i, 14) * TAU, warm: hash2(i, 15) });
  }
  const balloonCols = [['#e94f37', '#ffd166'], ['#3a86ff', '#ffffff'], ['#8338ec', '#ffbe0b'], ['#06d6a0', '#ffffff'], ['#ff5d8f', '#ffe5ec']];
  for (let i = 0; i < 9; i++) {
    const z = -1500 + i * 560 + hash2(i, 21) * 300;
    balloons.push({
      x: riverX(z) + (hash2(i, 22) - 0.5) * 900, y: 300 + hash2(i, 23) * 190, z,
      cols: balloonCols[i % balloonCols.length], phase: hash2(i, 24) * TAU,
    });
  }
  for (let i = 0; i < 60; i++) {
    const z = -3000 + hash2(i, 31) * 7000;
    clouds.push({
      x: riverX(z) + (hash2(i, 32) - 0.5) * 3200, y: 520 + hash2(i, 33) * 320, z,
      s: 90 + hash2(i, 34) * 190, tone: hash2(i, 35),
    });
  }
})();

// ---------- game state ----------
const S = {
  mode: 'title',            // title | flying | paused | results
  routeIdx: 0, route: ROUTES[0], rings: [], ringIdx: 0,
  pos: { x: 0, y: 160, z: -1500 }, heading: 0, pitch: 0, roll: 0,
  speed: 52, throttle: 0.72, vy: 0, camMode: 0, // 0 chase, 1 cockpit-ish, 2 far
  time: 0, score: 0, combo: 0, bestCombo: 0, ringsHit: 0, centreHits: 0,
  banner: '', bannerSub: '', bannerT: 0, coach: '', coachT: 0,
  gust: 0, gustT: 0, landed: false, crashed: false, shake: 0,
  particles: [], trail: [], muted: false, shot: null, shotT: 0,
  best: Number(localStorage.getItem('crane-post-best') || 0),
};
function resetFlight(routeIdx) {
  S.routeIdx = routeIdx; S.route = ROUTES[routeIdx];
  S.rings = buildCourse(S.route); S.ringIdx = 0;
  const r0 = S.rings[0];
  S.pos = { x: r0.x - Math.sin(r0.heading) * 620, y: r0.y + 26, z: r0.z - Math.cos(r0.heading) * 620 };
  S.heading = r0.heading; S.pitch = 0; S.roll = 0;
  S.speed = 54; S.throttle = 0.74; S.vy = 0;
  S.time = 0; S.score = 0; S.combo = 0; S.bestCombo = 0;
  S.ringsHit = 0; S.centreHits = 0; S.landed = false; S.crashed = false;
  S.particles = []; S.trail = []; S.shake = 0; S.gust = 0; S.gustT = 6;
  showBanner(S.route.title.toUpperCase(), S.rings.length + ' RINGS · THEN LAND ON THE STRIP');
  coach('Bank with <b>← →</b>, climb &amp; dive with <b>↑ ↓</b> — fly through the glowing ring!', 7);
  document.getElementById('routeName').textContent = S.route.name;
}
function showBanner(text, sub) {
  S.banner = text; S.bannerSub = sub || ''; S.bannerT = 2.6;
  const el = document.getElementById('banner');
  el.innerHTML = text + (sub ? '<small>' + sub + '</small>' : '');
  el.style.opacity = 1;
}
function coach(html, secs) {
  S.coach = html; S.coachT = secs;
  const el = document.getElementById('coach');
  el.innerHTML = html; el.style.display = html ? 'block' : 'none';
}

// ---------- audio (synthesized, no assets) ----------
let AC = null, engineOsc = null, engineGain = null, windGain = null;
function initAudio() {
  if (AC) { if (AC.state === 'suspended') AC.resume(); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    engineOsc = AC.createOscillator(); engineOsc.type = 'sawtooth'; engineOsc.frequency.value = 82;
    const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
    engineGain = AC.createGain(); engineGain.gain.value = 0;
    engineOsc.connect(lp).connect(engineGain).connect(AC.destination); engineOsc.start();
    const buf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    const noise = AC.createBufferSource(); noise.buffer = buf; noise.loop = true;
    const bp = AC.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.6;
    windGain = AC.createGain(); windGain.gain.value = 0;
    noise.connect(bp).connect(windGain).connect(AC.destination); noise.start();
  } catch (e) { AC = null; }
}
function blip(freq, dur, type, vol, when) {
  if (!AC || S.muted) return;
  const t = AC.currentTime + (when || 0);
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(vol || 0.16, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(AC.destination); o.start(t); o.stop(t + dur + 0.02);
}
const sfx = {
  ring(combo) { [880, 1174, 1568].forEach((f, i) => blip(f * (1 + combo * 0.03), 0.34, 'sine', 0.15, i * 0.07)); },
  centre() { [1318, 1760, 2349].forEach((f, i) => blip(f, 0.4, 'triangle', 0.16, i * 0.06)); },
  miss() { blip(220, 0.35, 'triangle', 0.12); blip(185, 0.45, 'triangle', 0.12, 0.12); },
  click() { blip(660, 0.08, 'triangle', 0.1); },
  crash() { blip(70, 0.7, 'sawtooth', 0.22); blip(48, 0.9, 'square', 0.14, 0.05); },
  land() { [523, 659, 784, 1046].forEach((f, i) => blip(f, 0.5, 'triangle', 0.15, i * 0.11)); },
  stall() { blip(1180, 0.12, 'square', 0.05); },
};
function updateAudio() {
  if (!AC) return;
  const on = S.mode === 'flying' && !S.muted;
  engineGain.gain.value = on ? 0.028 + S.throttle * 0.05 : 0;
  engineOsc.frequency.value = 62 + S.throttle * 74 + S.speed * 0.22;
  windGain.gain.value = on ? clamp((S.speed - 30) / 900, 0, 0.09) : 0;
}

// ---------- input ----------
const keys = {};
window.addEventListener('keydown', e => {
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
  keys[e.code] = true; initAudio();
  if (e.code === 'KeyM') { S.muted = !S.muted; coach(S.muted ? 'Sound off' : 'Sound on', 1.6); }
  if (e.code === 'KeyC' && S.mode === 'flying') { S.camMode = (S.camMode + 1) % 3; coach(['Chase camera', 'Cockpit camera', 'Far camera'][S.camMode], 1.6); }
  if ((e.code === 'KeyP' || e.code === 'Escape')) togglePause();
  if (e.code === 'KeyR' && (S.mode === 'flying' || S.mode === 'results')) startFlight(S.routeIdx);
  if (e.code === 'Enter' && S.mode === 'title') startFlight(S.routeIdx);
});
window.addEventListener('keyup', e => { keys[e.code] = false; });
// Mouse steering: hold and drag to bank / pitch.
let mouse = null;
canvas.addEventListener('pointerdown', e => { mouse = { x: e.clientX, y: e.clientY }; initAudio(); });
window.addEventListener('pointerup', () => { mouse = null; });
window.addEventListener('pointermove', e => { if (mouse) { mouse.dx = e.clientX - mouse.x; mouse.dy = e.clientY - mouse.y; } });

function togglePause() {
  if (S.mode === 'flying') { S.mode = 'paused'; document.getElementById('pause').style.display = 'flex'; }
  else if (S.mode === 'paused') { S.mode = 'flying'; document.getElementById('pause').style.display = 'none'; }
}
function startFlight(routeIdx) {
  initAudio(); sfx.click();
  resetFlight(routeIdx);
  S.mode = 'flying';
  document.getElementById('title').style.display = 'none';
  document.getElementById('results').style.display = 'none';
  document.getElementById('pause').style.display = 'none';
  document.getElementById('hud').style.display = 'block';
}
function toTitle() {
  S.mode = 'title';
  document.getElementById('title').style.display = 'flex';
  document.getElementById('results').style.display = 'none';
  document.getElementById('pause').style.display = 'none';
  document.getElementById('hud').style.display = 'none';
  resetFlight(S.routeIdx); // scenic backdrop behind the title
}

// ---------- flight model ----------
function update(dt) {
  if (S.mode !== 'flying') return;
  S.time += dt;
  const left = keys.ArrowLeft || keys.KeyA, right = keys.ArrowRight || keys.KeyD;
  const up = keys.ArrowUp || keys.KeyW, down = keys.ArrowDown || keys.KeyS;
  let rollIn = (right ? 1 : 0) - (left ? 1 : 0);
  let pitchIn = (up ? 1 : 0) - (down ? 1 : 0);
  if (mouse && mouse.dx !== undefined) {
    rollIn = clamp(mouse.dx / 130, -1, 1);
    pitchIn = clamp(-mouse.dy / 130, -1, 1);
  }
  if (keys.ShiftLeft || keys.ShiftRight) S.throttle = clamp(S.throttle + dt * 0.55, 0, 1);
  if (keys.ControlLeft || keys.ControlRight) S.throttle = clamp(S.throttle - dt * 0.55, 0, 1);
  const boost = keys.Space ? 1 : 0;

  // Gusts on the windier routes.
  S.gustT -= dt;
  if (S.gustT <= 0) {
    S.gustT = 5 + Math.random() * 6;
    S.gust = (Math.random() - 0.5) * S.route.wind * 0.16;
    if (Math.abs(S.gust) > 1.1) coach('💨 Gust off the ridge — correct with <b>← →</b>', 2.4);
  }
  S.gust *= Math.pow(0.55, dt);

  const targetRoll = rollIn * 1.05 + S.gust * 0.12;
  S.roll = lerp(S.roll, targetRoll, 1 - Math.pow(0.0018, dt));
  S.heading += Math.sin(S.roll) * 0.62 * dt * clamp(52 / Math.max(S.speed, 20), 0.6, 1.5);
  // Pitch is a stick: taps set a climb/dive angle that roughly holds, so a
  // gentle final approach is a tap, not a wrestling match.
  if (mouse && mouse.dx !== undefined) S.pitch = lerp(S.pitch, pitchIn * 0.42, 1 - Math.pow(0.004, dt));
  else {
    S.pitch += pitchIn * 0.6 * dt;
    S.pitch = lerp(S.pitch, 0, dt * 0.1);
  }
  S.pitch = clamp(S.pitch, -0.52, 0.52);

  // Speed: throttle sets the cruise, climbing bleeds it, diving gains it.
  const cruise = 26 + S.throttle * 52 + boost * 17;
  S.speed += ((cruise - S.speed) * 0.35 - Math.sin(S.pitch) * 21) * dt;
  S.speed = clamp(S.speed, 8, 112);
  const stalled = S.speed < 30;
  if (stalled) {
    S.pitch = lerp(S.pitch, -0.34, dt * 1.6);
    if (Math.floor(S.time * 2) !== Math.floor((S.time - dt) * 2)) sfx.stall();
  }
  document.getElementById('warn').style.display = stalled ? 'block' : 'none';

  if (S.crashed) { S.speed = Math.max(0, S.speed - 30 * dt); return; }
  const prev = { ...S.pos };
  const vx = Math.sin(S.heading) * Math.cos(S.pitch);
  const vz = Math.cos(S.heading) * Math.cos(S.pitch);
  S.vy = Math.sin(S.pitch) * S.speed - (stalled ? 9 : 0);
  S.pos.x += vx * S.speed * dt + S.gust * dt * 2.2;
  S.pos.z += vz * S.speed * dt;
  S.pos.y += S.vy * dt;
  S.pos.y = Math.min(S.pos.y, 950);
  S.shake = Math.max(0, S.shake - dt * 2.2) + (stalled ? dt * 0.5 : 0) + Math.abs(S.gust) * dt * 0.12;

  // Wingtip vapour trail when pulling hard.
  if (Math.abs(S.roll) > 0.55 || boost) {
    S.trail.push({ x: S.pos.x, y: S.pos.y - 1, z: S.pos.z, life: 1.1 });
    if (S.trail.length > 90) S.trail.shift();
  }
  for (const p of S.trail) p.life -= dt;
  S.trail = S.trail.filter(p => p.life > 0);
  for (const p of S.particles) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vy -= 26 * dt; }
  S.particles = S.particles.filter(p => p.life > 0);

  checkRing(prev);
  checkGround(dt);
  if (S.bannerT > 0) { S.bannerT -= dt; if (S.bannerT <= 0) document.getElementById('banner').style.opacity = 0; }
  if (S.coachT > 0) { S.coachT -= dt; if (S.coachT <= 0) coach('', 0); }
  updateAudio();
}

function burst(x, y, z, colour, n) {
  for (let i = 0; i < (n || 42); i++) {
    const a = Math.random() * TAU, b = Math.random() * TAU, sp = 7 + Math.random() * 17;
    S.particles.push({
      x, y, z, life: 0.8 + Math.random() * 0.7, colour,
      vx: Math.cos(a) * Math.cos(b) * sp, vy: Math.sin(b) * sp + 5, vz: Math.sin(a) * Math.cos(b) * sp,
    });
  }
}

function checkRing(prev) {
  const ring = S.rings[S.ringIdx];
  if (!ring) return;
  // Signed distance of the plane from the ring's plane, before and after.
  const nx = Math.sin(ring.heading), nz = Math.cos(ring.heading);
  const dPrev = (prev.x - ring.x) * nx + (prev.z - ring.z) * nz;
  const dNow = (S.pos.x - ring.x) * nx + (S.pos.z - ring.z) * nz;
  if (dPrev < 0 && dNow >= 0) {
    const t = dPrev / (dPrev - dNow);
    const cx = lerp(prev.x, S.pos.x, t), cy = lerp(prev.y, S.pos.y, t), cz = lerp(prev.z, S.pos.z, t);
    const off = Math.hypot(cx - ring.x, cy - ring.y, cz - ring.z);
    if (off <= ring.r) {
      ring.passed = true; S.ringsHit++;
      const centre = off <= ring.r * 0.38;
      S.combo++; S.bestCombo = Math.max(S.bestCombo, S.combo);
      const pts = (centre ? 300 : 150) + (S.combo - 1) * 40;
      S.score += pts;
      if (centre) { S.centreHits++; sfx.centre(); showBanner('DEAD CENTRE! +' + pts, 'COMBO ×' + S.combo); }
      else { sfx.ring(S.combo); showBanner('RING ' + S.ringsHit + ' / ' + S.rings.length + '  +' + pts, S.combo > 1 ? 'COMBO ×' + S.combo : ''); }
      burst(ring.x, ring.y, ring.z, centre ? '#ffd166' : '#ffb347', centre ? 64 : 40);
      S.ringIdx++;
      if (S.ringIdx >= S.rings.length)
        coach('All rings threaded! Line up on the <b>lit strip</b> by the village and land gently.', 8);
      else if (S.ringsHit === 3) coach('Nice flying! <b>Space</b> boosts — centre hits pay double.', 4);
    } else if (off <= ring.r * 2.6) {
      ring.missed = true; S.combo = 0; sfx.miss();
      showBanner('MISSED THE RING', 'LOOP BACK — IT STAYS LIT');
      coach('You slipped past ring ' + (S.ringIdx + 1) + ' — bank round and take it again.', 4);
    }
  }
}

function checkGround(dt) {
  const ground = terrainH(S.pos.x, S.pos.z);
  if (S.landed) { // roll-out: stay glued to the strip, bleeding speed
    S.pos.y = ground + 2.2;
    S.speed = Math.max(0, S.speed - 24 * (dt || 0.016));
    S.pitch = lerp(S.pitch, 0, 0.2); S.roll = lerp(S.roll, 0, 0.2);
    return;
  }
  const onStrip = Math.abs(S.pos.x - runway.x) < 30 && S.pos.z > runway.z0 && S.pos.z < runway.z1;
  if (S.pos.y > ground + 2.2) return;
  if (onStrip && S.vy > -9 && Math.abs(S.roll) < 0.5 && S.speed < 78) {
    S.pos.y = ground + 2.2;
    if (!S.landed) {
      S.landed = true;
      const gentle = S.vy > -4.5 && S.speed < 58;
      const bonus = gentle ? 500 : 250;
      S.score += bonus;
      sfx.land(); burst(S.pos.x, S.pos.y + 3, S.pos.z, '#ffe9c4', 50);
      showBanner(gentle ? 'FEATHER LANDING! +' + bonus : 'DOWN SAFE  +' + bonus, 'THE MAIL IS DELIVERED');
      setTimeout(() => finish(true), 1600);
    }
    S.speed = Math.max(0, S.speed - 26 * 0.016);
    S.pitch = lerp(S.pitch, 0, 0.2); S.roll = lerp(S.roll, 0, 0.2);
  } else if (!S.crashed) {
    S.crashed = true; S.shake = 1.6; S.pos.y = ground + 2.2; sfx.crash();
    burst(S.pos.x, S.pos.y + 2, S.pos.z, '#ff7b3d', 70);
    showBanner('CRUNCH!', S.ringsHit >= S.rings.length ? 'SO CLOSE — THE STRIP WAS RIGHT THERE' : 'THE VALLEY KEEPS THE MAIL TODAY');
    setTimeout(() => finish(false), 1700);
  }
}

function finish(delivered) {
  if (S.mode !== 'flying') return;
  S.mode = 'results';
  const timeBonus = delivered ? Math.max(0, Math.round((S.route.par - S.time) * 6)) : 0;
  const allRings = S.ringsHit === S.rings.length;
  if (delivered && allRings) S.score += 400;
  S.score += timeBonus;
  if (S.score > S.best) { S.best = S.score; localStorage.setItem('crane-post-best', String(S.best)); }
  const stars = !delivered ? (S.ringsHit >= S.rings.length * 0.6 ? 1 : 0)
    : allRings && S.centreHits >= 3 ? 3 : allRings ? 2 : 1;
  document.getElementById('resTitle').textContent =
    delivered ? (allRings ? '✉ DELIVERED IN STYLE!' : '✉ DELIVERED!') : '💥 DOWN IN THE PADDIES';
  document.getElementById('stars').innerHTML =
    [1, 2, 3].map(i => '<span class="' + (i <= stars ? '' : 'off') + '">★</span>').join('');
  const mm = Math.floor(S.time / 60), ss = String(Math.floor(S.time % 60)).padStart(2, '0');
  document.getElementById('resRows').innerHTML = [
    ['Route', S.route.title], ['Rings threaded', S.ringsHit + ' / ' + S.rings.length],
    ['Dead-centre hits', S.centreHits], ['Best combo', '×' + Math.max(S.bestCombo, 1)],
    ['Flight time', mm + ':' + ss + ' (par ' + Math.floor(S.route.par / 60) + ':' + String(S.route.par % 60).padStart(2, '0') + ')'],
    ['Time bonus', '+' + timeBonus], ['SCORE', S.score.toLocaleString()], ['Best score', S.best.toLocaleString()],
  ].map(r => '<div><span>' + r[0] + '</span><b>' + r[1] + '</b></div>').join('');
  document.getElementById('nextBtn').textContent =
    S.routeIdx < ROUTES.length - 1 ? 'NEXT ROUTE ▶' : '↻ FLY IT AGAIN';
  document.getElementById('results').style.display = 'flex';
  updateAudio();
}

// ---------- software 3D renderer ----------
let cam = { x: 0, y: 0, z: 0, heading: 0, pitch: 0 };
let camF = [0, 0, 1], camR = [1, 0, 0], camU = [0, 1, 0], focal = 700;
function setupCamera(t) {
  const dist = [46, 4, 95][S.camMode], lift = [13, 3.4, 30][S.camMode];
  const ch = S.heading, cp = S.pitch * 0.55 - 0.055;
  cam = {
    x: S.pos.x - Math.sin(ch) * dist, y: S.pos.y + lift - Math.sin(S.pitch) * dist * 0.4,
    z: S.pos.z - Math.cos(ch) * dist, heading: ch, pitch: cp,
  };
  if (S.mode === 'title') { // slow scenic orbit for the title backdrop
    const a = t * 0.045 + 2.2;
    cam = { x: village.x + Math.sin(a) * 780, y: 330, z: village.z + Math.cos(a) * 780, heading: a + Math.PI, pitch: -0.16 };
    S.pos = { x: village.x + Math.sin(a + 0.9) * 430, y: 235 + Math.sin(t * 0.5) * 14, z: village.z + Math.cos(a + 0.9) * 430 };
    S.heading = a + 0.9 + Math.PI / 2 + Math.PI; S.roll = Math.sin(t * 0.5) * 0.22; S.pitch = Math.cos(t * 0.5) * 0.05;
  }
  const sh = Math.sin(cam.heading), chh = Math.cos(cam.heading);
  const sp = Math.sin(cam.pitch), cpp = Math.cos(cam.pitch);
  camF = [sh * cpp, sp, chh * cpp];
  camR = [chh, 0, -sh];
  camU = [camF[1] * camR[2] - camF[2] * camR[1], camF[2] * camR[0] - camF[0] * camR[2], camF[0] * camR[1] - camF[1] * camR[0]];
  focal = H * 0.92;
}
// Project a world point; returns [sx, sy, depth] or null when behind.
function project(x, y, z) {
  const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
  const cz = dx * camF[0] + dy * camF[1] + dz * camF[2];
  if (cz < 4) return null;
  let sx = W / 2 + (dx * camR[0] + dy * camR[1] + dz * camR[2]) / cz * focal;
  let sy = H / 2 - (dx * camU[0] + dy * camU[1] + dz * camU[2]) / cz * focal;
  if (S.mode !== 'title' && S.camMode !== 1) { // bank the world a little with the plane
    const a = -S.roll * 0.42, cos = Math.cos(a), sin = Math.sin(a);
    const ox = sx - W / 2, oy = sy - H / 2;
    sx = W / 2 + ox * cos - oy * sin; sy = H / 2 + ox * sin + oy * cos;
  }
  return [sx, sy, cz];
}
function fogMix(rgb, depth) {
  const t = clamp((depth - 500) / 2100, 0, 0.88);
  const f = S.route.fog;
  return 'rgb(' + Math.round(lerp(rgb[0], f[0], t)) + ',' + Math.round(lerp(rgb[1], f[1], t)) + ',' + Math.round(lerp(rgb[2], f[2], t)) + ')';
}
function terrainColour(x, z, h, slope) {
  const dRiver = Math.abs(x - riverX(z));
  const vary = 0.9 + hash2(Math.floor(x / 60), Math.floor(z / 60)) * 0.2;
  let c;
  if (dRiver < 58 && h < 26) c = [86, 130, 190];                                   // river, sky-lit
  else if (h < 30) {                                                               // paddy checkerboard
    const cell = (Math.floor(x / 90) + Math.floor(z / 90)) % 3;
    c = cell === 0 ? [122, 184, 84] : cell === 1 ? [168, 204, 92] : [214, 190, 96];
  } else if (h < 235) {                                                             // terraced bands
    const band = Math.floor(h / 14) % 3;
    c = band === 0 ? [96, 168, 82] : band === 1 ? [140, 196, 92] : [196, 198, 104];
  } else if (h < 430) c = [62, 118, 74];                                            // pine slopes
  else if (h < 600) c = [116, 98, 92];                                              // rock
  else c = [238, 232, 240];                                                         // snow
  const shade = clamp(1 - slope * 0.55, 0.55, 1.12) * vary * S.route.ambient;
  // Warm sunset wash on everything.
  return [clamp(c[0] * shade * 1.08, 0, 255), clamp(c[1] * shade * 0.94, 0, 255), clamp(c[2] * shade * 0.88, 0, 255)];
}
function drawSky(t) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  const sky = S.route.sky;
  g.addColorStop(0, sky[0]); g.addColorStop(0.42, sky[1]); g.addColorStop(0.68, sky[2]); g.addColorStop(0.86, sky[3]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // Stars fading in up top on the dusk route.
  if (S.routeIdx === 2 || S.mode === 'title') {
    ctx.fillStyle = 'rgba(255,244,214,.8)';
    for (let i = 0; i < 90; i++) {
      const sx = hash2(i, 41) * W, sy = hash2(i, 42) * H * 0.34;
      ctx.globalAlpha = 0.25 + 0.55 * Math.abs(Math.sin(t * 1.3 + i));
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.globalAlpha = 1;
  }
  // Sun with a warm halo, placed by the route's sun direction.
  const sd = S.route.sunDir;
  const sunWorld = [cam.x + Math.sin(cam.heading + sd[0] * 2.4) * 6000, cam.y + sd[1] * 2600, cam.z + Math.cos(cam.heading + sd[0] * 2.4) * 6000];
  const sp = project(sunWorld[0], sunWorld[1], sunWorld[2]);
  if (sp) {
    const halo = ctx.createRadialGradient(sp[0], sp[1], 10, sp[0], sp[1], H * 0.55);
    halo.addColorStop(0, 'rgba(255,214,140,.85)'); halo.addColorStop(0.25, 'rgba(255,150,80,.35)'); halo.addColorStop(1, 'rgba(255,120,60,0)');
    ctx.fillStyle = halo; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = S.route.sun;
    ctx.beginPath(); ctx.arc(sp[0], sp[1], H * 0.052, 0, TAU); ctx.fill();
  }
}
function drawTerrain() {
  const step = 62, range = 27;
  const gx = Math.round(cam.x / step), gz = Math.round(cam.z / step);
  const quads = [];
  for (let i = -range; i < range; i++) for (let j = -range; j < range; j++) {
    const x0 = (gx + i) * step, z0 = (gz + j) * step;
    const cx = x0 + step / 2, cz = z0 + step / 2;
    const dx = cx - cam.x, dz = cz - cam.z;
    const depth = dx * camF[0] + dz * camF[2];
    if (depth < -step || depth > 2600) continue;
    quads.push([depth, x0, z0]);
  }
  quads.sort((a, b) => b[0] - a[0]);
  for (const [depth, x0, z0] of quads) {
    const x1 = x0 + step, z1 = z0 + step;
    const h00 = terrainH(x0, z0), h10 = terrainH(x1, z0), h11 = terrainH(x1, z1), h01 = terrainH(x0, z1);
    const p00 = project(x0, h00, z0), p10 = project(x1, h10, z0), p11 = project(x1, h11, z1), p01 = project(x0, h01, z1);
    if (!p00 || !p10 || !p11 || !p01) continue;
    if (Math.max(p00[0], p10[0], p11[0], p01[0]) < -80 || Math.min(p00[0], p10[0], p11[0], p01[0]) > W + 80) continue;
    if (Math.min(p00[1], p10[1], p11[1], p01[1]) > H + 80) continue;
    const hAvg = (h00 + h10 + h11 + h01) / 4;
    const slope = clamp(((h10 + h11) - (h00 + h01)) / (2 * step), -1, 1);
    ctx.fillStyle = fogMix(terrainColour(x0 + step / 2, z0 + step / 2, hAvg, slope), depth);
    ctx.beginPath();
    ctx.moveTo(p00[0], p00[1]); ctx.lineTo(p10[0], p10[1]); ctx.lineTo(p11[0], p11[1]); ctx.lineTo(p01[0], p01[1]);
    ctx.closePath(); ctx.fill();
  }
}
function poly(points, fill) {
  ctx.fillStyle = fill; ctx.beginPath();
  points.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
  ctx.closePath(); ctx.fill();
}
function drawRunway(t) {
  const hw = 26, y = runway.y + 1.2;
  const corners = [
    project(runway.x - hw, y, runway.z0), project(runway.x + hw, y, runway.z0),
    project(runway.x + hw, y, runway.z1), project(runway.x - hw, y, runway.z1),
  ];
  if (corners.some(p => !p)) return;
  poly(corners, '#4c4a55');
  // Centreline dashes and threshold bars.
  ctx.strokeStyle = 'rgba(255,244,214,.9)'; ctx.lineCap = 'round';
  for (let z = runway.z0 + 40; z < runway.z1 - 30; z += 62) {
    const a = project(runway.x, y + 0.4, z), b = project(runway.x, y + 0.4, z + 30);
    if (!a || !b) continue;
    ctx.lineWidth = clamp(320 / a[2], 1, 7);
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  }
  // Edge lights, brighter once every ring is done.
  const lit = S.ringIdx >= S.rings.length || S.mode === 'title';
  for (let z = runway.z0; z <= runway.z1; z += 71) for (const side of [-1, 1]) {
    const p = project(runway.x + side * (hw + 4), y + 2.4, z);
    if (!p) continue;
    const r = clamp(240 / p[2], 1.2, 5);
    ctx.fillStyle = lit ? (Math.sin(t * 5 + z * 0.05) > 0 ? '#ffd166' : '#ff9e4f') : 'rgba(255,209,102,.55)';
    ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, TAU); ctx.fill();
  }
  // Windsock.
  const base = project(runway.x + hw + 26, y, runway.z1 - 60);
  const top = project(runway.x + hw + 26, y + 17, runway.z1 - 60);
  if (base && top) {
    ctx.strokeStyle = '#e8e2d4'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(base[0], base[1]); ctx.lineTo(top[0], top[1]); ctx.stroke();
    const dir = 1 + S.route.wind * 0.12, flap = Math.sin(t * 6) * 3;
    poly([[top[0], top[1]], [top[0] + dir * 22, top[1] + 4 + flap], [top[0], top[1] + 9]], '#ff7b3d');
  }
}

function drawClouds(t) {
  const items = [];
  for (const c of clouds) {
    const p = project(c.x + Math.sin(t * 0.02 + c.tone * 9) * 60, c.y, c.z);
    if (p && p[2] < 4200) items.push([p[2], p, c]);
  }
  items.sort((a, b) => b[0] - a[0]);
  for (const [, p, c] of items) {
    const s = c.s / p[2] * focal;
    if (s < 6) continue;
    const warm = c.tone > 0.5;
    ctx.fillStyle = warm ? 'rgba(255,183,150,.82)' : 'rgba(255,226,214,.78)';
    for (const [ox, oy, r] of [[-0.55, 0.08, 0.55], [0, -0.12, 0.8], [0.55, 0.06, 0.6], [0.15, 0.14, 0.62]]) {
      ctx.beginPath();
      ctx.ellipse(p[0] + ox * s, p[1] + oy * s * 0.5, r * s, r * s * 0.42, 0, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(150,80,120,.35)';
    ctx.beginPath(); ctx.ellipse(p[0], p[1] + s * 0.2, s * 0.85, s * 0.2, 0, 0, TAU); ctx.fill();
  }
}
function drawScenery(t) {
  const items = [];
  for (const tr of trees) {
    const d = Math.hypot(tr.x - cam.x, tr.z - cam.z);
    if (d < 1500) items.push([d, 'tree', tr]);
  }
  for (const h of houses) {
    const d = Math.hypot(h.x - cam.x, h.z - cam.z);
    if (d < 2200) items.push([d, 'house', h]);
  }
  for (const b of balloons) {
    const d = Math.hypot(b.x - cam.x, b.z - cam.z);
    if (d < 3200) items.push([d, 'balloon', b]);
  }
  items.push([Math.hypot(village.x - cam.x, village.z - cam.z), 'pagoda', village]);
  items.sort((a, b) => b[0] - a[0]);
  for (const [d, kind, o] of items) {
    if (kind === 'tree') {
      const base = project(o.x, o.y, o.z), top = project(o.x, o.y + 17 * o.s, o.z);
      if (!base || !top) continue;
      const wdt = clamp(9 * o.s / base[2] * focal, 1, 46);
      const tone = o.tone;
      ctx.fillStyle = fogMix([38 + tone * 30, 92 + tone * 42, 52], d);
      poly([[base[0] - wdt, base[1]], [base[0] + wdt, base[1]], [top[0], top[1]]], ctx.fillStyle);
      const midY = lerp(base[1], top[1], 0.45);
      poly([[base[0] - wdt * 0.72, midY], [base[0] + wdt * 0.72, midY], [top[0], top[1] - (base[1] - top[1]) * 0.12]], ctx.fillStyle);
    } else if (kind === 'house') {
      const s = o.s, hw = 11 * s, hh = 8 * s;
      const bl = project(o.x - hw, o.y, o.z), br = project(o.x + hw, o.y, o.z);
      const tl = project(o.x - hw, o.y + hh, o.z), tr2 = project(o.x + hw, o.y + hh, o.z);
      const peak = project(o.x, o.y + hh + 6.5 * s, o.z);
      if (!bl || !br || !tl || !tr2 || !peak) continue;
      poly([bl, br, tr2, tl], fogMix(o.warm > 0.5 ? [238, 220, 192] : [226, 196, 168], d));
      poly([[tl[0] - 3, tl[1]], [tr2[0] + 3, tr2[1]], peak], fogMix([168, 62, 44], d));
      if (d < 900) { // lit windows
        ctx.fillStyle = 'rgba(255,196,92,.95)';
        const ww = clamp(160 / d, 1.5, 5);
        ctx.fillRect(lerp(bl[0], br[0], 0.3), lerp(bl[1], tl[1], 0.55), ww, ww * 1.3);
        ctx.fillRect(lerp(bl[0], br[0], 0.62), lerp(bl[1], tl[1], 0.55), ww, ww * 1.3);
      }
    } else if (kind === 'pagoda') {
      const tiers = 5;
      for (let i = 0; i < tiers; i++) {
        const wdt = 30 - i * 4.6, y0 = terrainH(o.x, o.z) + i * 13;
        const bl = project(o.x - wdt, y0, o.z), br = project(o.x + wdt, y0, o.z);
        const tl = project(o.x - wdt * 0.82, y0 + 9, o.z), tr2 = project(o.x + wdt * 0.82, y0 + 9, o.z);
        const eaveL = project(o.x - wdt * 1.28, y0 + 10.5, o.z), eaveR = project(o.x + wdt * 1.28, y0 + 10.5, o.z);
        const peak = project(o.x, y0 + 16, o.z);
        if (!bl || !br || !tl || !tr2 || !eaveL || !eaveR || !peak) continue;
        poly([bl, br, tr2, tl], fogMix([196, 74, 54], d));
        poly([eaveL, eaveR, peak], fogMix([64, 48, 84], d));
      }
      const tip = project(o.x, terrainH(o.x, o.z) + tiers * 13 + 14, o.z);
      if (tip) { ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(tip[0], tip[1], clamp(300 / d, 1.5, 5), 0, TAU); ctx.fill(); }
    } else { // balloon
      const bob = Math.sin(t * 0.35 + o.phase) * 9;
      const p = project(o.x + Math.sin(t * 0.05 + o.phase) * 36, o.y + bob, o.z);
      if (!p) continue;
      const r = clamp(26 / p[2] * focal, 2, 120);
      ctx.save();
      ctx.beginPath(); ctx.ellipse(p[0], p[1], r * 0.82, r, 0, 0, TAU); ctx.clip();
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = o.cols[i % 2];
        ctx.fillRect(p[0] - r + i * (2 * r / 6), p[1] - r, 2 * r / 6 + 1, 2 * r);
      }
      ctx.fillStyle = 'rgba(255,150,90,.28)'; ctx.fillRect(p[0] - r, p[1] - r, 2 * r, 2 * r);
      ctx.restore();
      ctx.strokeStyle = 'rgba(60,35,25,.8)'; ctx.lineWidth = Math.max(1, r * 0.03);
      ctx.beginPath();
      ctx.moveTo(p[0] - r * 0.4, p[1] + r * 0.85); ctx.lineTo(p[0] - r * 0.22, p[1] + r * 1.42);
      ctx.moveTo(p[0] + r * 0.4, p[1] + r * 0.85); ctx.lineTo(p[0] + r * 0.22, p[1] + r * 1.42);
      ctx.stroke();
      ctx.fillStyle = '#8a5a33';
      ctx.fillRect(p[0] - r * 0.26, p[1] + r * 1.42, r * 0.52, r * 0.4);
    }
  }
}
function drawRings(t) {
  const order = S.rings.map((r, i) => [Math.hypot(r.x - cam.x, r.z - cam.z), r, i])
    .sort((a, b) => b[0] - a[0]);
  for (const [d, ring, i] of order) {
    if (d > 3400 || (ring.passed && d > 1300)) continue;
    const isNext = i === S.ringIdx && S.mode !== 'title';
    const rx = Math.cos(ring.heading), rz = -Math.sin(ring.heading); // ring's right vector
    const pulse = isNext ? 1 + Math.sin(t * 4.2) * 0.045 : 1;
    const pts = [];
    for (let k = 0; k <= 30; k++) {
      const a = k / 30 * TAU;
      const p = project(
        ring.x + rx * Math.cos(a) * ring.r * pulse,
        ring.y + Math.sin(a) * ring.r * pulse,
        ring.z + rz * Math.cos(a) * ring.r * pulse);
      if (!p) { pts.length = 0; break; }
      pts.push(p);
    }
    if (!pts.length) continue;
    if (isNext) { // beacon pillar so the target reads from anywhere
      const top = project(ring.x, ring.y + 170, ring.z), bot = project(ring.x, ring.y - ring.r, ring.z);
      if (top && bot) {
        const grad = ctx.createLinearGradient(0, top[1], 0, bot[1]);
        grad.addColorStop(0, 'rgba(255,209,102,0)'); grad.addColorStop(1, 'rgba(255,209,102,.2)');
        ctx.fillStyle = grad;
        const bw = clamp(2400 / d, 3, 26);
        ctx.fillRect(bot[0] - bw / 2, top[1], bw, bot[1] - top[1]);
      }
    }
    ctx.lineJoin = 'round';
    ctx.strokeStyle = ring.passed ? 'rgba(110,230,150,.38)'
      : isNext ? '#ffd166' : 'rgba(255,190,110,.55)';
    ctx.lineWidth = clamp((isNext ? 340 : 220) / d, 1.6, 15);
    if (isNext) { ctx.shadowColor = 'rgba(255,170,60,.95)'; ctx.shadowBlur = 22; }
    ctx.beginPath();
    pts.forEach((p, k) => k ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
    ctx.stroke();
    ctx.shadowBlur = 0;
    if (isNext && d < 1500) { // chevrons pointing through the ring
      const c = project(ring.x, ring.y, ring.z);
      if (c) {
        ctx.fillStyle = 'rgba(255,240,200,.92)';
        const s = clamp(1500 / d, 4, 17), bob = Math.sin(t * 4.2) * s * 0.3;
        poly([[c[0] - s, c[1] - s * 0.7 + bob], [c[0] + s, c[1] - s * 0.7 + bob], [c[0], c[1] + s * 0.55 + bob]], ctx.fillStyle);
      }
    }
  }
}
function drawParticles() {
  for (const p of S.trail) {
    const s = project(p.x, p.y, p.z);
    if (!s) continue;
    ctx.fillStyle = 'rgba(255,240,225,' + (p.life * 0.4) + ')';
    ctx.beginPath(); ctx.arc(s[0], s[1], clamp(150 / s[2], 1, 9) * (1.6 - p.life), 0, TAU); ctx.fill();
  }
  for (const p of S.particles) {
    const s = project(p.x, p.y, p.z);
    if (!s) continue;
    ctx.globalAlpha = clamp(p.life, 0, 1);
    ctx.fillStyle = p.colour;
    ctx.beginPath(); ctx.arc(s[0], s[1], clamp(190 / s[2], 1.4, 7), 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// The little red mail biplane, drawn as a vector sprite in chase view.
function drawPlane(t) {
  if (S.camMode === 1 && S.mode !== 'title') return drawCockpit(t);
  const p = project(S.pos.x, S.pos.y, S.pos.z);
  if (!p) return;
  const s = (S.mode === 'title' ? W * 0.085 : W * (S.camMode === 2 ? 0.09 : 0.138));
  ctx.save();
  ctx.translate(p[0], p[1] + Math.sin(t * 7) * 1.6);
  ctx.rotate(S.roll * 0.82);
  ctx.scale(s, s);
  ctx.lineJoin = 'round';
  const red = '#d63c2a', darkRed = '#a8261a', cream = '#fff3da', wood = '#8a5a33';
  // Propeller blur disc peeking past the nose.
  ctx.fillStyle = 'rgba(255,240,220,.16)';
  ctx.beginPath(); ctx.ellipse(0, -0.18, 0.34, 0.42, 0, 0, TAU); ctx.fill();
  // Tailplane + rudder (nearest the camera).
  poly([[-0.52, 0.46], [0.52, 0.46], [0.4, 0.6], [-0.4, 0.6]], red);
  poly([[-0.07, 0.18], [0.07, 0.18], [0.1, 0.58], [-0.1, 0.58]], darkRed);
  ctx.fillStyle = cream; ctx.beginPath(); ctx.arc(0, 0.42, 0.085, 0, TAU); ctx.fill();
  ctx.fillStyle = red; ctx.font = '900 0.13px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('✉', 0, 0.465);
  // Lower wing, then upper wing with a slight dihedral.
  const wing = (y, half, thick, col) => {
    poly([[-half, y + 0.05], [-half * 0.96, y - thick], [half * 0.96, y - thick], [half, y + 0.05],
          [half * 0.9, y + thick + 0.045], [-half * 0.9, y + thick + 0.045]], col);
  };
  wing(0.14, 0.92, 0.055, darkRed);
  // Struts.
  ctx.strokeStyle = wood; ctx.lineWidth = 0.035;
  for (const sx of [-0.62, -0.3, 0.3, 0.62]) {
    ctx.beginPath(); ctx.moveTo(sx, 0.12); ctx.lineTo(sx * 1.04, -0.3); ctx.stroke();
  }
  wing(-0.34, 1.06, 0.06, red);
  // Cream wing stripes + paper-crane roundels.
  ctx.fillStyle = cream;
  ctx.fillRect(-1.0, -0.385, 0.16, 0.1); ctx.fillRect(0.84, -0.385, 0.16, 0.1);
  for (const sx of [-0.58, 0.58]) {
    ctx.beginPath(); ctx.arc(sx, -0.335, 0.115, 0, TAU); ctx.fillStyle = cream; ctx.fill();
    ctx.strokeStyle = darkRed; ctx.lineWidth = 0.028;
    ctx.beginPath(); // tiny origami crane: body, wing, neck
    ctx.moveTo(sx - 0.07, -0.31); ctx.lineTo(sx + 0.01, -0.4); ctx.lineTo(sx + 0.045, -0.315);
    ctx.lineTo(sx + 0.085, -0.375); ctx.stroke();
  }
  // Fuselage.
  const fus = ctx.createLinearGradient(-0.16, 0, 0.16, 0);
  fus.addColorStop(0, darkRed); fus.addColorStop(0.5, '#e8503a'); fus.addColorStop(1, darkRed);
  ctx.fillStyle = fus;
  ctx.beginPath(); ctx.ellipse(0, 0.08, 0.165, 0.46, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = cream; ctx.fillRect(-0.165, 0.3, 0.33, 0.07);
  // Cockpit, pilot and a streaming scarf.
  ctx.fillStyle = '#3a2418';
  ctx.beginPath(); ctx.ellipse(0, -0.1, 0.13, 0.17, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#f2c49b'; ctx.beginPath(); ctx.arc(0, -0.16, 0.085, 0, TAU); ctx.fill();
  ctx.fillStyle = '#6b4423'; ctx.beginPath(); ctx.arc(0, -0.2, 0.09, Math.PI, TAU); ctx.fill(); // helmet
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 0.055; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0.05, -0.12);
  ctx.quadraticCurveTo(0.3 + Math.sin(t * 9) * 0.05, -0.05, 0.46 + Math.sin(t * 11) * 0.07, 0.06 + Math.cos(t * 8) * 0.04);
  ctx.stroke();
  // Mail sack strapped behind the cockpit.
  ctx.fillStyle = '#e8d9b0';
  ctx.beginPath(); ctx.ellipse(0, 0.14, 0.13, 0.15, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = darkRed; ctx.font = '900 0.14px sans-serif'; ctx.fillText('✉', 0, 0.19);
  // Landing gear.
  ctx.strokeStyle = '#4a3423'; ctx.lineWidth = 0.04;
  ctx.beginPath(); ctx.moveTo(-0.12, 0.34); ctx.lineTo(-0.3, 0.56); ctx.moveTo(0.12, 0.34); ctx.lineTo(0.3, 0.56); ctx.stroke();
  for (const sx of [-0.32, 0.32]) {
    ctx.fillStyle = '#2b2b33'; ctx.beginPath(); ctx.ellipse(sx, 0.6, 0.075, 0.11, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = cream; ctx.beginPath(); ctx.arc(sx, 0.6, 0.035, 0, TAU); ctx.fill();
  }
  // Navigation lights: red left, green right, blinking tail strobe.
  const blink = Math.sin(t * 6) > 0.55;
  ctx.fillStyle = '#ff4040'; ctx.beginPath(); ctx.arc(-1.06, -0.3, 0.035, 0, TAU); ctx.fill();
  ctx.fillStyle = '#3dff7a'; ctx.beginPath(); ctx.arc(1.06, -0.3, 0.035, 0, TAU); ctx.fill();
  if (blink) { ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.beginPath(); ctx.arc(0, 0.56, 0.04, 0, TAU); ctx.fill(); }
  ctx.restore();
}
function drawCockpit(t) {
  // Nose, spinning prop and a lit instrument panel across the bottom.
  ctx.save();
  ctx.translate(W / 2, H * 0.66);
  ctx.rotate(S.roll * 0.25);
  ctx.fillStyle = 'rgba(255,240,220,.13)';
  ctx.beginPath(); ctx.ellipse(0, 0, H * 0.34, H * 0.34, 0, 0, TAU); ctx.fill();
  const nose = ctx.createLinearGradient(0, -H * 0.1, 0, H * 0.3);
  nose.addColorStop(0, '#e8503a'); nose.addColorStop(1, '#8f1f12');
  ctx.fillStyle = nose;
  ctx.beginPath(); ctx.ellipse(0, H * 0.2, W * 0.062, H * 0.19, 0, 0, TAU); ctx.fill();
  ctx.restore();
  const panelY = H * 0.845;
  ctx.fillStyle = '#241631';
  ctx.beginPath();
  ctx.moveTo(0, H); ctx.lineTo(0, panelY + 30);
  ctx.quadraticCurveTo(W / 2, panelY - H * 0.09, W, panelY + 30);
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,150,.5)'; ctx.lineWidth = 2; ctx.stroke();
  const gauges = [
    ['SPEED', Math.round(S.speed * 1.94), 220], ['ALT ×100', Math.round(S.pos.y * 3.28 / 100), 32],
    ['RPM', Math.round(S.throttle * 24), 28], ['RING', S.ringIdx + 1, S.rings.length || 10],
    ['WIND', S.route.wind, 20],
  ];
  gauges.forEach((g, i) => {
    const gx = W / 2 + (i - 2) * W * 0.13, gy = panelY + H * 0.052, r = H * 0.046;
    ctx.fillStyle = '#120a20'; ctx.beginPath(); ctx.arc(gx, gy, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 2.5; ctx.stroke();
    const a = Math.PI * 0.75 + clamp(g[1] / g[2], 0, 1) * Math.PI * 1.5;
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx + Math.cos(a) * r * 0.78, gy + Math.sin(a) * r * 0.78); ctx.stroke();
    ctx.fillStyle = '#ffe9c4'; ctx.font = '800 ' + Math.round(H * 0.02) + 'px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(g[0], gx, gy + r + H * 0.028);
    ctx.fillStyle = '#fff'; ctx.font = '900 ' + Math.round(H * 0.026) + 'px sans-serif';
    ctx.fillText(String(g[1]), gx, gy + r * 0.42);
  });
}
// Off-screen pointer to the next ring (or the strip once rings are done).
function drawTargetArrow(t) {
  if (S.mode !== 'flying') return;
  const ring = S.rings[S.ringIdx];
  const target = ring || { x: runway.x, y: runway.y + 30, z: (runway.z0 + runway.z1) / 2 };
  const dist = Math.round(Math.hypot(target.x - S.pos.x, target.y - S.pos.y, target.z - S.pos.z));
  const p = project(target.x, target.y, target.z);
  const onScreen = p && p[0] > 70 && p[0] < W - 70 && p[1] > 80 && p[1] < H - 80;
  if (onScreen) {
    ctx.fillStyle = 'rgba(255,240,200,.95)';
    ctx.font = '900 17px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText((ring ? '◆ ' : '🛬 ') + dist + ' m', p[0], p[1] - clamp(2600 / Math.max(dist, 60), 26, 74));
    return;
  }
  // Bearing relative to the nose.
  const bearing = Math.atan2(target.x - S.pos.x, target.z - S.pos.z);
  let rel = bearing - S.heading;
  while (rel > Math.PI) rel -= TAU; while (rel < -Math.PI) rel += TAU;
  const ax = W / 2 + Math.sin(rel) * W * 0.36;
  const ay = H * 0.42 - clamp((target.y - S.pos.y) / 260, -1, 1) * H * 0.2 + (Math.abs(rel) > 2.4 ? H * 0.16 : 0);
  ctx.save(); ctx.translate(ax, ay); ctx.rotate(rel);
  ctx.fillStyle = '#ffd166'; ctx.shadowColor = 'rgba(255,170,60,.9)'; ctx.shadowBlur = 14;
  poly([[0, -22], [15, 14], [0, 6], [-15, 14]], '#ffd166');
  ctx.restore();
  ctx.fillStyle = '#ffe9c4'; ctx.font = '900 16px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(dist + ' m', ax, ay + 38);
}
function render(t) {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (S.shake > 0.02 && S.mode === 'flying')
    ctx.translate((Math.random() - 0.5) * S.shake * 9, (Math.random() - 0.5) * S.shake * 9);
  setupCamera(t);
  drawSky(t);
  drawClouds(t);
  drawTerrain();
  drawRunway(t);
  drawScenery(t);
  drawRings(t);
  drawParticles();
  drawPlane(t);
  drawTargetArrow(t);
  // Boost speed lines.
  if (S.mode === 'flying' && keys.Space) {
    ctx.strokeStyle = 'rgba(255,240,220,.4)'; ctx.lineWidth = 2;
    for (let i = 0; i < 16; i++) {
      const a = hash2(i, Math.floor(t * 9)) * TAU, r0 = H * (0.34 + hash2(i, 7) * 0.3);
      ctx.beginPath();
      ctx.moveTo(W / 2 + Math.cos(a) * r0, H / 2 + Math.sin(a) * r0);
      ctx.lineTo(W / 2 + Math.cos(a) * (r0 + 64), H / 2 + Math.sin(a) * (r0 + 64));
      ctx.stroke();
    }
  }
}

// ---------- HUD ----------
const $ = id => document.getElementById(id);
// Build the compass tape and the speed/altitude tapes once.
(function buildTapes() {
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  let html = '';
  for (let rep = 0; rep < 3; rep++)
    for (let d = 0; d < 360; d += 15)
      html += '<span class="tick">' + (names[d] || d) + '<small>|</small></span>';
  $('compassTape').innerHTML = html;
  for (const box of ['speedbox', 'altbox']) {
    let v = '';
    for (let i = 0; i < 21; i++) v += '<div></div>';
    document.querySelector('#' + box + ' .vals').innerHTML = v;
  }
})();
function updateTape(box, value, step) {
  const vals = document.querySelector('#' + box + ' .vals');
  const base = Math.round(value / step) * step;
  for (let i = 0; i < 21; i++) {
    const v = base + (10 - i) * step;
    vals.children[i].textContent = v >= 0 ? v.toLocaleString() : '';
  }
  const frac = (value - base) / step;
  vals.style.transform = 'translateY(' + (-315 + frac * 30) + 'px)';
}
function updateHUD() {
  if (S.mode === 'title') return;
  const hdg = ((S.heading * 180 / Math.PI) % 360 + 360) % 360;
  $('compassTape').style.transform = 'translateX(' + (170 - 17 - (hdg / 15 + 24) * 34) + 'px)';
  $('hdgVal').textContent = String(Math.round(hdg)).padStart(3, '0') + '°';
  const knots = S.speed * 1.94, feet = S.pos.y * 3.281;
  updateTape('speedbox', knots, 10);
  updateTape('altbox', feet, 200);
  $('speedNow').textContent = Math.round(knots);
  $('altNow').textContent = Math.round(feet).toLocaleString();
  $('scoreVal').textContent = S.score.toLocaleString();
  $('bestVal').textContent = S.best.toLocaleString();
  $('combo').textContent = S.combo > 1 ? 'COMBO ×' + S.combo + ' ·' : '';
  $('timeVal').textContent = Math.floor(S.time / 60) + ':' + String(Math.floor(S.time % 60)).padStart(2, '0');
  const ring = S.rings[S.ringIdx];
  $('ringCount').textContent = ring ? 'RING ' + (S.ringIdx + 1) + ' / ' + S.rings.length : '🛬 LAND IT';
  const target = ring || { x: runway.x, y: runway.y, z: (runway.z0 + runway.z1) / 2 };
  $('ringDist').textContent = (ring ? 'next ring ' : 'strip ') +
    Math.round(Math.hypot(target.x - S.pos.x, target.y - S.pos.y, target.z - S.pos.z)) + ' m';
  $('horizonBall').style.transform =
    'translateY(' + clamp(S.pitch * 74, -34, 34) + 'px) rotate(' + (-S.roll * 57.3) + 'deg)';
  $('throttlefill').style.height = (S.throttle * 100) + '%';
  $('thrVal').textContent = Math.round(S.throttle * 100) + '%';
  const vsi = Math.round(S.vy * 196.85 / 10) * 10;
  $('vsiVal').textContent = (vsi >= 0 ? '+' : '') + vsi.toLocaleString();
  $('windVal').textContent = 'W ' + S.route.wind;
  drawMinimap();
}
function drawMinimap() {
  const m = $('minimap').getContext('2d');
  const size = 168, scale = 0.021;
  m.fillStyle = '#2c4a3a'; m.fillRect(0, 0, size, size);
  const mx = x => size / 2 + (x - S.pos.x) * scale;
  const mz = z => size / 2 - (z - S.pos.z) * scale;
  // River ribbon.
  m.strokeStyle = '#6fb3e8'; m.lineWidth = 7; m.beginPath();
  for (let z = S.pos.z - 4200; z <= S.pos.z + 4200; z += 240) {
    const px = mx(riverX(z)), py = mz(z);
    z === S.pos.z - 4200 ? m.moveTo(px, py) : m.lineTo(px, py);
  }
  m.stroke();
  // Course line through the rings to the strip.
  m.strokeStyle = 'rgba(255,209,102,.75)'; m.lineWidth = 2; m.setLineDash([5, 5]); m.beginPath();
  m.moveTo(size / 2, size / 2);
  for (let i = S.ringIdx; i < S.rings.length; i++) m.lineTo(mx(S.rings[i].x), mz(S.rings[i].z));
  m.lineTo(mx(runway.x), mz((runway.z0 + runway.z1) / 2));
  m.stroke(); m.setLineDash([]);
  S.rings.forEach((r, i) => {
    m.fillStyle = r.passed ? '#6ee696' : i === S.ringIdx ? '#ffd166' : 'rgba(255,220,170,.8)';
    m.beginPath(); m.arc(mx(r.x), mz(r.z), i === S.ringIdx ? 5 : 3.4, 0, TAU); m.fill();
  });
  // Runway + village.
  m.fillStyle = '#e8e2d4';
  m.fillRect(mx(runway.x) - 2, mz(runway.z1), 4, Math.abs(mz(runway.z0) - mz(runway.z1)));
  m.fillStyle = '#ffb347'; m.beginPath(); m.arc(mx(village.x), mz(village.z), 4, 0, TAU); m.fill();
  // The plane, pointing along its heading.
  m.save(); m.translate(size / 2, size / 2); m.rotate(S.heading);
  m.fillStyle = '#ff5a3c';
  m.beginPath(); m.moveTo(0, -9); m.lineTo(6, 7); m.lineTo(0, 3); m.lineTo(-6, 7); m.closePath(); m.fill();
  m.restore();
  m.fillStyle = 'rgba(255,233,196,.9)'; m.font = '900 11px sans-serif'; m.textAlign = 'center';
  m.fillText('N', size / 2, 13);
}

// ---------- title screen ----------
function buildTitle() {
  $('routes').innerHTML = ROUTES.map((r, i) =>
    '<button class="route-card panel' + (i === S.routeIdx ? ' sel' : '') + '" data-route="' + i + '">' +
    '<div class="rname">' + ['🌇', '🌅', '🌆'][i] + ' ' + r.title + '</div>' +
    '<div class="rdesc">' + r.desc + '</div>' +
    '<div class="rmeta">' + r.rings + ' RINGS · WIND ' + r.wind + ' KT · PAR ' +
    Math.floor(r.par / 60) + ':' + String(r.par % 60).padStart(2, '0') + '</div></button>').join('');
  document.querySelectorAll('.route-card').forEach(card => {
    card.addEventListener('click', () => {
      S.routeIdx = Number(card.dataset.route);
      initAudio(); sfx.click(); buildTitle(); resetFlight(S.routeIdx);
    });
    card.addEventListener('dblclick', () => startFlight(Number(card.dataset.route)));
  });
}
$('flyBtn').addEventListener('click', () => startFlight(S.routeIdx));
$('againBtn').addEventListener('click', () => startFlight(S.routeIdx));
$('nextBtn').addEventListener('click', () => startFlight(Math.min(S.routeIdx + 1, ROUTES.length - 1)));
$('resumeBtn').addEventListener('click', togglePause);
$('quitBtn').addEventListener('click', toTitle);

// ---------- screenshot scenes (?shot=title|flight|rings|landing) ----------
function applyShot(name) {
  S.shot = name;
  if (name === 'title') { toTitle(); return; }
  startFlight(name === 'landing' ? 2 : 0);
  if (name === 'flight') {
    const r = S.rings[1];
    S.rings[0].passed = true; S.ringIdx = 1; S.ringsHit = 1; S.combo = 2; S.score = 640; S.time = 38;
    S.pos = { x: r.x - Math.sin(r.heading) * 235, y: r.y + 6, z: r.z - Math.cos(r.heading) * 235 };
    S.heading = r.heading; S.roll = 0.34; S.pitch = 0.06; S.speed = 61; S.throttle = 0.78;
    showBanner('RING 1 / 10  +150', 'COMBO ×2');
    coach('Bank with <b>← →</b> — thread the glowing ring dead centre for double points!', 99);
  } else if (name === 'rings') {
    S.rings.forEach((r, i) => { if (i < 5) r.passed = true; });
    S.ringIdx = 5; S.ringsHit = 5; S.combo = 4; S.score = 2140; S.time = 84;
    const r = S.rings[5];
    S.pos = { x: r.x - Math.sin(r.heading) * 215, y: r.y + 16, z: r.z - Math.cos(r.heading) * 215 };
    S.heading = r.heading + 0.1; S.roll = -0.42; S.pitch = -0.03; S.speed = 68; S.throttle = 0.86;
    S.camMode = 1;
    showBanner('DEAD CENTRE! +380', 'COMBO ×4');
    coach('Cockpit view — mind the <b>speed tape</b> in the dive!', 99);
  } else if (name === 'landing') {
    S.rings.forEach(r => { r.passed = true; });
    S.ringIdx = S.rings.length; S.ringsHit = S.rings.length; S.combo = 6; S.score = 3860; S.time = 171;
    S.pos = { x: runway.x + 26, y: runway.y + 74, z: runway.z0 - 430 };
    S.heading = 0.05; S.roll = 0.12; S.pitch = -0.09; S.speed = 44; S.throttle = 0.42;
    showBanner('ALL RINGS THREADED!', 'LINE UP ON THE LIT STRIP');
    coach('Ease the throttle with <b>Ctrl</b> and flare over the threshold…', 99);
  }
  S.bannerT = 99;
}

// ---------- main loop ----------
resetFlight(0);
buildTitle();
const shotParam = new URLSearchParams(location.search).get('shot');
if (shotParam) applyShot(shotParam); else toTitle();
let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  const t = now / 1000;
  if (!S.shot) update(dt);
  else if (S.mode === 'flying') { // gentle idle motion in screenshot scenes
    S.trail = S.trail.filter(p => (p.life -= dt) > 0);
    if (Math.random() < 0.3) S.trail.push({ x: S.pos.x - Math.sin(S.heading) * 8, y: S.pos.y - 1, z: S.pos.z - Math.cos(S.heading) * 8, life: 0.9 });
  }
  render(t);
  updateHUD();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
S.runway = runway; S.village = village;
window.PaperCranePost = S; // handy for playtesting in the console
