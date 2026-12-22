/* Compass Autoclave — single-screen canvas logic game
   Aim the azimuth needle, vent steam when a tray's gauge sits in its safe band,
   chain clean passes to extend the countdown. */
(() => {
'use strict';

const W = 960, H = 600;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const $ = id => document.getElementById(id);
const ov = { root: $('overlay'), kicker: $('ovKicker'), title: $('ovTitle'), body: $('ovBody'),
             stats: $('ovStats'), p: $('ovPrimary'), s: $('ovSecondary'), keys: $('ovKeys') };

const COL = {
  ink: '#14303f', inkSoft: '#35566a', sea: '#cfe3df', paper: '#e8efe6',
  brass: '#b58a2e', brassDark: '#7d5d17', safe: '#2f8f6b', danger: '#c2432f',
  storm: '#5b3f8c', navy: '#0f2431'
};
const MONO = 'ui-monospace, Menlo, Consolas, monospace';
const SERIF = 'Georgia, "Times New Roman", serif';

const rad = d => d * Math.PI / 180;
const norm = a => ((a % 360) + 360) % 360;
const angDiff = (a, b) => ((a - b + 540) % 360 + 360) % 360 - 180;
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const LEVELS = [
  {
    name: 'Calm Shoals', quota: 10, time: 28, maxTime: 50, strikes: 3,
    rigs: [{ x: 480, y: 325, R: 175, n: 8 }],
    tol: 13, band: 28, speed: [0.8, 1.3], maxActive: 3, perRig: 3,
    spawnEvery: 1.1, lifetime: 0, storms: 0, chain: 6.5, bonusBase: 1.6
  },
  {
    name: 'Driftwood Channel', quota: 14, time: 32, maxTime: 52, strikes: 3,
    rigs: [{ x: 280, y: 325, R: 130, n: 6 }, { x: 680, y: 325, R: 130, n: 6 }],
    tol: 11, band: 25, speed: [0.95, 1.5], maxActive: 4, perRig: 2,
    spawnEvery: 1.0, lifetime: 18, storms: 2, chain: 5.8, bonusBase: 1.55
  },
  {
    name: 'Declination Straits', quota: 18, time: 34, maxTime: 55, strikes: 3,
    rigs: [{ x: 225, y: 405, R: 100, n: 6 }, { x: 735, y: 405, R: 100, n: 6 }, { x: 480, y: 225, R: 100, n: 6 }],
    tol: 10, band: 22, speed: [1.1, 1.8], maxActive: 5, perRig: 2,
    spawnEvery: 0.9, lifetime: 16, storms: 3, chain: 5, bonusBase: 1.5
  },
  {
    name: 'Magnetic Maelstrom', quota: 22, time: 32, maxTime: 55, strikes: 3,
    rigs: [{ x: 225, y: 405, R: 100, n: 7 }, { x: 735, y: 405, R: 100, n: 7 }, { x: 480, y: 225, R: 100, n: 7 }],
    tol: 9, band: 20, speed: [1.25, 1.95], maxActive: 5, perRig: 2,
    spawnEvery: 0.8, lifetime: 14, storms: 4, chain: 4.5, bonusBase: 1.4
  },
  {
    name: 'Apex Cyclone Rig', quota: 26, time: 32, maxTime: 58, strikes: 3,
    rigs: [{ x: 240, y: 215, R: 88, n: 6 }, { x: 720, y: 215, R: 88, n: 6 }, { x: 240, y: 430, R: 88, n: 6 }, { x: 720, y: 430, R: 88, n: 6 }],
    tol: 8.5, band: 18, speed: [1.35, 2.1], maxActive: 6, perRig: 2,
    spawnEvery: 0.72, lifetime: 13, storms: 5, chain: 4.2, bonusBase: 1.35
  }
];

let levelIndex = 0, cfg = LEVELS[0];
let rigs = [], trays = [], storms = [], parts = [], floats = [];
let mode = 'menu', t = 0, active = 0;
let score = 0, timeLeft = 0, strikes = 0, sterilized = 0, combo = 0, bestCombo = 0, chainT = 0;
let lastRig = -1, lastIdx = -1, spawned = 0, spawnT = 0, fired = 0, shake = 0, flash = 0, flashCol = COL.danger, grace = 1.6, endTimer = 0, banner = 0;
const keys = {}, mouse = { x: W / 2, y: 0, in: false };

function isBlockedAt(p) {
  return storms.some(s => Math.hypot(p.x - s.x, p.y - s.y) < s.r * 0.8);
}
function liveTrays() { return trays.filter(tr => !tr.done); }

function spawnTray() {
  const live = liveTrays();
  if (spawned >= cfg.quota || live.length >= cfg.maxActive) return false;
  let cand = [];
  rigs.forEach((rig, k) => {
    const cnt = live.filter(tr => tr.rig === k).length;
    if (cnt < cfg.perRig) {
      for (let i = 0; i < rig.n; i++) {
        if (!live.some(tr => tr.rig === k && tr.idx === i)) cand.push({ k, i, cnt });
      }
    }
  });
  if (!cand.length) return false;
  const minCnt = Math.min(...cand.map(c => c.cnt));
  cand = cand.filter(c => c.cnt === minCnt);
  const open = cand.filter(c => !isBlockedAt(valvePos(rigs[c.k], c.i)));
  const pool = open.length ? open : cand;
  const pick = pool[Math.floor(Math.random() * pool.length)];
  const w = cfg.band, c = rnd(w / 2 + 10, 100 - w / 2 - 10);
  const tr = {
    rig: pick.k, idx: pick.i, lo: c - w / 2, hi: c + w / 2,
    phase: rnd(0, Math.PI * 2), speed: rnd(cfg.speed[0], cfg.speed[1]), p: 50,
    age: 0, blocked: false, done: false, burst: false, doneT: 0, born: 0
  };
  tr.p = 50 + 50 * Math.sin(tr.phase);
  trays.push(tr); spawned++;
  return true;
}

function cycleTarget() {
  if (lastRig !== active || lastIdx < 0) return null;
  const rig = rigs[active];
  let best = null, bs = 99;
  for (const tr of trays) {
    if (tr.done || tr.rig !== active) continue;
    let d = (tr.idx - lastIdx + rig.n) % rig.n;
    if (d === 0) d = rig.n;
    if (d < bs) { bs = d; best = tr; }
  }
  return best;
}

/* ------------------------------------------------------------ game actions */

function addFloat(x, y, text, col, size = 18) {
  floats.push({ x, y, text, col, life: 1.3, size });
}
function puff(x, y, n, col, spd = 70) {
  for (let i = 0; i < n; i++) {
    const a = rnd(0, Math.PI * 2), s = rnd(10, spd);
    parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 10, life: rnd(0.5, 1.0), max: 1, r: rnd(3, 8), col });
  }
}


function switchRig(k) {
  if (k === active || k < 0 || k >= rigs.length) return;
  active = k; tone(420, 0.06, 'square', 0.03);
  if (mouse.in) aimAt(mouse.x, mouse.y);
}

function aimAt(x, y) {
  const rig = rigs[active];
  const dx = x - rig.x, dy = y - rig.y;
  if (Math.hypot(dx, dy) < 20) return;
  rig.aim = norm(Math.atan2(dx, -dy) * 180 / Math.PI);
}


let primaryFn = () => {};
function win() { mode = 'won'; endTimer = 0.9; }
function lose(r) { mode = 'lost'; endTimer = 0.9; lose.reason = r; }
/* ---------------------------------------------------------------- overlays */
function overlayVisible() { return ov.root.classList.contains('show'); }
function showOverlay(o) {
  ov.kicker.textContent = o.kicker || '';
  ov.title.textContent = o.title;
  ov.body.innerHTML = o.body || '';
  ov.stats.innerHTML = o.stats || '';
  ov.p.textContent = o.primary.label; ov.p.onclick = o.primary.fn; primaryFn = o.primary.fn;
  if (o.secondary) { ov.s.hidden = false; ov.s.textContent = o.secondary.label; ov.s.onclick = o.secondary.fn; }
  else ov.s.hidden = true;
  ov.keys.textContent = o.keys || '';
  ov.root.classList.add('show');
  ov.p.blur();
}
function hideOverlay() { ov.root.classList.remove('show'); }

function statsHTML() {
  const acc = Math.round(100 * sterilized / Math.max(1, fired));
  return `<span>Score <b>${score}</b></span><span>Best chain <b>×${bestCombo}</b></span>` +
         `<span>Trays <b>${sterilized}/${cfg.quota}</b></span><span>Accuracy <b>${acc}%</b></span>`;
}

function showMenu() {
  mode = 'menu';
  setupLevel(0); banner = 0;
  showOverlay({
    kicker: 'Cartographer’s sterilization rig',
    title: 'Compass Autoclave',
    body: 'Swing the azimuth needle onto a sealed tray and vent steam when its gauge needle is inside the <b>green safe band</b>. ' +
          'Every clean pass adds seconds to the countdown, and chained passes add more. Vent outside the band and the tray ruptures.',
    primary: { label: 'Begin level 1', fn: () => startLevel(0) },
    keys: 'Aim: mouse or ←/→ (A/D). Vent: click or Space. Switch rig: 1 2 3 or Tab. Pause: P. Restart: R. Mute: M.'
  });
}

function showWin() {
  const last = levelIndex === LEVELS.length - 1;
  const next = !last ? LEVELS[levelIndex + 1] : null;
  showOverlay({
    kicker: last ? 'All 5 charts complete' : `Level ${levelIndex + 1}/${LEVELS.length} cleared`,
    title: last ? 'All trays sterile' : `${cfg.name} sterilized`,
    body: last ? 'Every tray across all 5 sea charts is clean and the storms have passed. Well charted.'
               : `Chart cleared! Next up: <b>${next.name}</b> — ${next.rigs.length} rig(s), ${next.storms} declination storm(s), ${next.quota} trays.`,
    stats: statsHTML() + `<span>Time left <b>${Math.max(0, timeLeft).toFixed(1)}s</b></span>`,
    primary: last ? { label: 'Play again from level 1', fn: () => startLevel(0) }
                  : { label: `Start level ${levelIndex + 2}`, fn: () => startLevel(levelIndex + 1) },
    secondary: { label: `Replay level ${levelIndex + 1}`, fn: () => startLevel(levelIndex) },
    keys: 'Enter or Space continues. R replays this level.'
  });
}

function showLose() {
  showOverlay({
    kicker: `Level ${levelIndex + 1} failed`,
    title: timeLeft <= 0 ? 'Countdown expired' : 'Autoclave ruptured',
    body: lose.reason || '',
    stats: statsHTML(),
    primary: { label: 'Retry level', fn: () => startLevel(levelIndex) },
    secondary: { label: 'Main menu', fn: showMenu },
    keys: 'Enter, Space or R restarts instantly.'
  });
}

function togglePause() {
  if (mode === 'playing') {
    mode = 'paused';
    showOverlay({
      kicker: 'Rig on standby', title: 'Paused', body: 'Steam is holding. Gauges are frozen.',
      primary: { label: 'Resume', fn: () => { hideOverlay(); mode = 'playing'; } },
      secondary: { label: 'Restart level', fn: () => startLevel(levelIndex) },
      keys: 'P or Esc to resume.'
    });
  } else if (mode === 'paused') { hideOverlay(); mode = 'playing'; }
}


function fire() {
  if (mode !== 'playing') return;
  const rig = rigs[active];
  const ang = norm(rig.aim + rig.decl);
  fired++;
  // steam jet along needle
  for (let i = 0; i < 12; i++) {
    const a = rad(ang), d = 40 + i * 9;
    parts.push({ x: rig.x + Math.sin(a) * d, y: rig.y - Math.cos(a) * d,
      vx: Math.sin(a) * 40 + rnd(-15, 15), vy: -Math.cos(a) * 40 + rnd(-15, 15),
      life: rnd(0.25, 0.5), max: 0.5, r: rnd(3, 6), col: 'rgba(255,255,255,' });
  }
  tone(130, 0.09, 'sine', 0.03);
  if (grace > 0) return;

  let best = null, bd = 1e9;
  for (const tr of trays) {
    if (tr.done || tr.rig !== active) continue;
    const d = Math.abs(angDiff(ang, rig.angles[tr.idx]));
    if (d <= cfg.tol && d < bd) { bd = d; best = tr; }
  }
  if (!best) {
    penalty(0.6, 'No tray in line', rig.x, rig.y - 60);
    breakCombo(); tone(240, 0.12, 'square', 0.04);
    return;
  }
  const v = valvePos(rig, best.idx);
  if (best.blocked) {
    penalty(1, 'Storm-blocked', v.x, v.y - 50);
    breakCombo(); tone(200, 0.15, 'square', 0.05);
    return;
  }
  if (best.p >= best.lo && best.p <= best.hi) clean(best, v);
  else rupture(best, v, best.p > best.hi ? 'Overpressure' : 'Underpressure');
}

function breakCombo() { combo = 0; chainT = 0; }

function penalty(sec, label, x, y) {
  timeLeft -= sec; flash = 0.25; flashCol = COL.danger;
  addFloat(x, y, `${label}  −${sec.toFixed(1)}s`, COL.danger, 16);
}

function clean(tr, v) {
  const ct = cycleTarget();
  const isCycle = ct === tr;
  const mid = (tr.lo + tr.hi) / 2;
  const perfect = Math.abs(tr.p - mid) < cfg.band * 0.2;
  combo++; bestCombo = Math.max(bestCombo, combo); chainT = cfg.chain;
  const bonus = cfg.bonusBase + 0.35 * Math.min(combo, 8) + (isCycle ? 1 : 0) + (perfect ? 0.5 : 0);
  timeLeft = Math.min(cfg.maxTime, timeLeft + bonus);
  score += 100 + combo * 25 + (isCycle ? 50 : 0) + (perfect ? 50 : 0);
  sterilized++;
  tr.done = true; tr.doneT = 0; tr.burst = false;
  lastRig = tr.rig; lastIdx = tr.idx;
  addFloat(v.x, v.y - 52, `+${bonus.toFixed(1)}s`, COL.safe, 22);
  let row = 1;
  if (combo > 1) addFloat(v.x, v.y - 52 - 22 * row++, `Chain ×${combo}`, COL.brassDark, 16);
  if (isCycle) addFloat(v.x, v.y - 52 - 22 * row++, 'Cycle bonus', COL.brassDark, 16);
  if (perfect) addFloat(v.x, v.y - 52 - 22 * row++, 'Dead centre', COL.inkSoft, 16);
  puff(v.x, v.y, 18, 'rgba(255,255,255,');
  flash = 0.12; flashCol = COL.safe;
  tone(520 + combo * 55, 0.2, 'triangle', 0.08);
  if (isCycle) setTimeout(() => tone(780 + combo * 40, 0.15, 'triangle', 0.06), 70);
  if (sterilized >= cfg.quota) win();
}

function rupture(tr, v, why) {
  strikes++; breakCombo();
  timeLeft -= 2.5;
  tr.done = true; tr.burst = true; tr.doneT = 0; spawned--;
  shake = 0.4; flash = 0.3; flashCol = COL.danger;
  addFloat(v.x, v.y - 50, `${why}  −2.5s`, COL.danger, 18);
  puff(v.x, v.y, 22, 'rgba(194,67,47,', 110);
  tone(180, 0.35, 'sawtooth', 0.08, -110);
  if (strikes >= cfg.strikes) lose('Too many trays ruptured. Check the gauge before you vent.');
}


function setupLevel(i) {
  levelIndex = i; cfg = LEVELS[i];
  rigs = cfg.rigs.map((r, k) => ({
    id: k, x: r.x, y: r.y, R: r.R, n: r.n, aim: 0, decl: 0,
    angles: Array.from({ length: r.n }, (_, j) => j * 360 / r.n)
  }));
  trays = []; storms = []; parts = []; floats = [];
  active = 0; score = 0; timeLeft = cfg.time; strikes = 0; sterilized = 0; combo = 0; bestCombo = 0; chainT = 0;
}
function valvePos(rig, i) {
  const a = rad(rig.angles[i]);
  return { x: rig.x + Math.sin(a) * rig.R, y: rig.y - Math.cos(a) * rig.R };
}
function rrect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function drawRig(rig, k) {
  const act = k === active;
  const a = rad(norm(rig.aim + rig.decl)) - Math.PI / 2;
  ctx.save(); ctx.translate(rig.x, rig.y);
  ctx.strokeStyle = 'rgba(20,48,63,.25)'; ctx.lineWidth = 1; ctx.setLineDash([5, 6]);
  ctx.beginPath(); ctx.arc(0, 0, rig.R, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
  ctx.strokeStyle = act ? 'rgba(181,138,46,.5)' : 'rgba(181,138,46,.25)'; ctx.lineWidth = 3;
  for (let i = 0; i < rig.n; i++) { const v = valvePos(rig, i); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(v.x - rig.x, v.y - rig.y); ctx.stroke(); }
  for (let i = 0; i < rig.n; i++) { const v = valvePos(rig, i); ctx.beginPath(); ctx.arc(v.x - rig.x, v.y - rig.y, 10, 0, Math.PI * 2); ctx.fillStyle = COL.paper; ctx.fill(); ctx.strokeStyle = COL.brassDark; ctx.lineWidth = 2; ctx.stroke(); }
  ctx.beginPath(); ctx.arc(0, 0, 30, 0, Math.PI * 2); ctx.fillStyle = COL.navy; ctx.fill();
  ctx.lineWidth = 4; ctx.strokeStyle = act ? COL.brass : '#6d6a55'; ctx.stroke();
  const len = rig.R - 34;
  ctx.save(); ctx.rotate(a + Math.PI / 2);
  ctx.beginPath(); ctx.moveTo(0, -len); ctx.lineTo(6, -22); ctx.lineTo(0, 14); ctx.lineTo(-6, -22); ctx.closePath();
  ctx.fillStyle = act ? COL.danger : '#8a979e'; ctx.fill(); ctx.strokeStyle = COL.ink; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.restore();
  ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fillStyle = COL.brass; ctx.fill();
  ctx.restore();
}
setupLevel(0);

/* ------------------------------------------------------------------- audio */
let AC = null, muted = false;
function tone(f, d, type = 'sine', v = 0.07, slide = 0) {
  if (muted) return;
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const o = AC.createOscillator(), g = AC.createGain(), n = AC.currentTime;
    o.type = type; o.frequency.setValueAtTime(f, n);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, f + slide), n + d);
    g.gain.setValueAtTime(v, n); g.gain.exponentialRampToValueAtTime(0.0001, n + d);
    o.connect(g); g.connect(AC.destination); o.start(n); o.stop(n + d);
  } catch (e) { /* audio unavailable */ }
}

/* ------------------------------------------------------------- background */
const bg = (() => {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  let seed = 7;
  const r = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let x = Math.imul(seed ^ seed >>> 15, 1 | seed); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
  const gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, '#d8e8e2'); gr.addColorStop(1, '#c4dad4');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 16; i++) {
    const x = r() * W, y = r() * H, rr = 60 + r() * 110;
    const rg = g.createRadialGradient(x, y, 0, x, y, rr);
    rg.addColorStop(0, 'rgba(90,140,150,.12)'); rg.addColorStop(1, 'rgba(90,140,150,0)');
    g.fillStyle = rg; g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
  }
  g.strokeStyle = 'rgba(20,48,63,.13)'; g.lineWidth = 1;
  for (let x = 0; x <= W; x += 60) { g.beginPath(); g.moveTo(x + .5, 0); g.lineTo(x + .5, H); g.stroke(); }
  for (let y = 0; y <= H; y += 60) { g.beginPath(); g.moveTo(0, y + .5); g.lineTo(W, y + .5); g.stroke(); }
  g.strokeStyle = 'rgba(20,48,63,.28)';
  for (let x = 0; x <= W; x += 240) { g.beginPath(); g.moveTo(x + .5, 0); g.lineTo(x + .5, H); g.stroke(); }
  for (let y = 0; y <= H; y += 240) { g.beginPath(); g.moveTo(0, y + .5); g.lineTo(W, y + .5); g.stroke(); }
  g.fillStyle = 'rgba(20,48,63,.5)'; g.font = `11px ${MONO}`;
  for (let x = 240; x < W; x += 240) g.fillText(`${(x / 240 * 10 + 20)}°E`, x + 4, H - 44);
  for (let y = 240; y < H; y += 240) g.fillText(`${(60 - y / 240 * 10)}°N`, 6, y - 4);
  g.fillStyle = 'rgba(20,48,63,.35)'; g.font = `italic 11px ${SERIF}`;
  for (let i = 0; i < 70; i++) g.fillText(String(Math.floor(4 + r() * 60)), 20 + r() * (W - 40), 70 + r() * (H - 130));
  const rx = 885, ry = 120;
  g.save(); g.translate(rx, ry);
  g.strokeStyle = COL.ink; g.lineWidth = 1.2;
  g.beginPath(); g.arc(0, 0, 46, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(0, 0, 38, 0, Math.PI * 2); g.stroke();
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8, len = i % 4 === 0 ? 46 : i % 2 === 0 ? 34 : 24;
    g.save(); g.rotate(a);
    g.beginPath(); g.moveTo(0, 0); g.lineTo(-5, -10); g.lineTo(0, -len); g.lineTo(5, -10); g.closePath();
    g.fillStyle = i % 4 === 0 ? COL.brass : 'rgba(20,48,63,.5)'; g.fill(); g.stroke();
    g.restore();
  }
  g.fillStyle = COL.ink; g.font = `bold 13px ${SERIF}`; g.textAlign = 'center'; g.fillText('N', 0, -52);
  g.restore();
  return c;
})();

function drawTray(tr, ct) {
  const rig = rigs[tr.rig], v = valvePos(rig, tr.idx);
  let alpha = 1, sc = 1;
  if (tr.done) { const k = tr.doneT / 0.5; alpha = 1 - k; sc = 1 + k * (tr.burst ? 0.3 : 0.5); }
  else if (tr.born < 0.25) { sc = 0.6 + tr.born / 0.25 * 0.4; alpha = tr.born / 0.25; }
  const inBand = !tr.blocked && tr.p >= tr.lo && tr.p <= tr.hi;

  ctx.save(); ctx.translate(v.x, v.y);
  ctx.globalAlpha = alpha * (tr.blocked ? 0.55 : 1); ctx.scale(sc, sc);

  if (inBand && !tr.done) {
    ctx.beginPath(); ctx.arc(0, 0, 30, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(47,143,107,.22)'; ctx.fill();
  }
  // gauge
  const r0 = 0.75 * Math.PI, span = 1.5 * Math.PI, gr = 37;
  ctx.lineCap = 'butt';
  ctx.lineWidth = 8; ctx.strokeStyle = 'rgba(20,48,63,.25)';
  ctx.beginPath(); ctx.arc(0, 0, gr, r0, r0 + span); ctx.stroke();
  ctx.strokeStyle = COL.safe;
  ctx.beginPath(); ctx.arc(0, 0, gr, r0 + tr.lo / 100 * span, r0 + tr.hi / 100 * span); ctx.stroke();
  const pa = r0 + tr.p / 100 * span;
  ctx.strokeStyle = COL.ink; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(Math.cos(pa) * (gr - 7), Math.sin(pa) * (gr - 7));
  ctx.lineTo(Math.cos(pa) * (gr + 7), Math.sin(pa) * (gr + 7)); ctx.stroke();
  ctx.beginPath(); ctx.arc(Math.cos(pa) * gr, Math.sin(pa) * gr, 4.5, 0, Math.PI * 2);
  ctx.fillStyle = inBand ? '#fff' : COL.ink; ctx.fill(); ctx.strokeStyle = COL.ink; ctx.lineWidth = 1.5; ctx.stroke();

  // tray body
  rrect(-19, -13, 38, 26, 5); ctx.fillStyle = '#f2efe0'; ctx.fill();
  ctx.strokeStyle = COL.ink; ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = COL.brassDark; ctx.lineWidth = 1.5;
  rrect(-13, -7, 26, 14, 3); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-13, 0); ctx.lineTo(13, 0); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); ctx.fillStyle = tr.burst ? COL.danger : COL.brass; ctx.fill();

  if (tr.done) {
    ctx.beginPath(); ctx.arc(0, 0, 30 + tr.doneT * 50, 0, Math.PI * 2);
    ctx.strokeStyle = tr.burst ? COL.danger : COL.safe; ctx.lineWidth = 3; ctx.stroke();
  }
  ctx.restore();

  if (!tr.done) {
    // age ring (overheat)
    if (cfg.lifetime) {
      const f = clamp(1 - tr.age / cfg.lifetime, 0, 1);
      ctx.beginPath(); ctx.arc(v.x, v.y, 46, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2);
      ctx.strokeStyle = f < 0.3 ? COL.danger : 'rgba(181,138,46,.85)'; ctx.lineWidth = 2.5; ctx.stroke();
    }
    // cycle marker
    if (tr === ct) {
      ctx.save(); ctx.translate(v.x, v.y);
      ctx.setLineDash([6, 5]); ctx.lineDashOffset = -t * 18;
      ctx.strokeStyle = COL.brass; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, cfg.lifetime ? 52 : 46, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]); ctx.fillStyle = COL.brassDark; ctx.font = `bold 15px ${SERIF}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('↻', 0, -(cfg.lifetime ? 63 : 57));
      ctx.restore();
    }
    if (tr.blocked) {
      ctx.fillStyle = COL.storm; ctx.font = `italic 12px ${SERIF}`; ctx.textAlign = 'center';
      ctx.fillText('fogged', v.x, v.y + 4);
    }
  }
}


function updateWorld(dt) {
  t += dt;
  for (const s of storms) {
    s.x += s.vx * dt; s.y += s.vy * dt;
    const m = s.r * 0.4;
    if (s.x < m) { s.x = m; s.vx = Math.abs(s.vx); }
    if (s.x > W - m) { s.x = W - m; s.vx = -Math.abs(s.vx); }
    if (s.y < 80) { s.y = 80; s.vy = Math.abs(s.vy); }
    if (s.y > 540) { s.y = 540; s.vy = -Math.abs(s.vy); }
  }
  for (const rig of rigs) {
    let target = 0;
    for (const s of storms) {
      if (Math.hypot(rig.x - s.x, rig.y - s.y) < s.r * 0.85) target = 11 * Math.sin(t * 1.2 + rig.id);
    }
    rig.decl += (target - rig.decl) * Math.min(1, dt * 5);
  }
  for (let i = trays.length - 1; i >= 0; i--) {
    const tr = trays[i];
    tr.born += dt;
    if (tr.done) { tr.doneT += dt; if (tr.doneT > 0.5) trays.splice(i, 1); }
  }
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.life -= dt;
    if (p.life <= 0) { parts.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.96; p.vy *= 0.96;
  }
  for (let i = floats.length - 1; i >= 0; i--) {
    const f = floats[i]; f.life -= dt; f.y -= 28 * dt;
    if (f.life <= 0) floats.splice(i, 1);
  }
  shake = Math.max(0, shake - dt); flash = Math.max(0, flash - dt); banner = Math.max(0, banner - dt);
}

function updateRules(dt) {
  const rig = rigs[active];
  const dir = (keys['arrowright'] || keys['d'] ? 1 : 0) - (keys['arrowleft'] || keys['a'] ? 1 : 0);
  if (dir) rig.aim = norm(rig.aim + dir * 210 * dt);

  if (grace > 0) grace -= dt; else timeLeft -= dt;

  for (const tr of trays) {
    if (tr.done) continue;
    tr.blocked = isBlockedAt(valvePos(rigs[tr.rig], tr.idx));
    if (!tr.blocked) {
      tr.phase += tr.speed * dt;
      tr.p = 50 + 50 * Math.sin(tr.phase);
      tr.age += dt;
    }
  }
  if (cfg.lifetime) {
    for (const tr of trays) {
      if (!tr.done && tr.age > cfg.lifetime) {
        const v = valvePos(rigs[tr.rig], tr.idx);
        tr.done = true; tr.burst = true; tr.doneT = 0; spawned--;
        penalty(3, 'Tray overheated', v.x, v.y - 50); breakCombo();
        puff(v.x, v.y, 14, 'rgba(194,67,47,', 90); tone(200, 0.25, 'sawtooth', 0.06, -80);
      }
    }
  }
  if (combo > 0) { chainT -= dt; if (chainT <= 0) breakCombo(); }
  spawnT -= dt;
  if (spawnT <= 0) { spawnTray(); spawnT = cfg.spawnEvery; }
  if (timeLeft <= 0 && mode === 'playing') { timeLeft = 0; lose('The countdown reached zero before the quota was sterilized.'); }
}


function drawStorm(s) {
  ctx.save(); ctx.translate(s.x, s.y);
  const g = ctx.createRadialGradient(0, 0, s.r * 0.1, 0, 0, s.r);
  g.addColorStop(0, 'rgba(70,44,120,.55)'); g.addColorStop(0.7, 'rgba(91,63,140,.34)'); g.addColorStop(1, 'rgba(91,63,140,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, s.r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(235,225,255,.55)'; ctx.lineWidth = 2;
  for (let arm = 0; arm < 3; arm++) {
    ctx.beginPath();
    for (let u = 0; u <= 1.001; u += 0.05) {
      const aa = u * 3.2 + t * s.spin + arm * Math.PI * 2 / 3, rr = s.r * 0.78 * u;
      u === 0 ? ctx.moveTo(0, 0) : ctx.lineTo(Math.cos(aa) * rr, Math.sin(aa) * rr);
    }
    ctx.stroke();
  }
  ctx.setLineDash([4, 6]); ctx.strokeStyle = 'rgba(91,63,140,.8)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(0, 0, s.r * 0.8, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
  ctx.restore();
}


function hint() {
  if (mode === 'menu') return '';
  if (levelIndex === 0) {
    if (fired === 0) return 'Aim the needle at a tray: move the mouse or use ← / →. Click or press Space to vent.';
    if (sterilized === 0) return 'Vent when the white gauge dot is inside the green band. Outside it, the tray ruptures.';
    if (sterilized < 3) return 'Each clean pass adds seconds to the countdown. Keep passing quickly to build a chain.';
    if (sterilized < 6) return 'The tray marked ↻ is next clockwise from your last pass. Venting it earns a cycle bonus.';
    return 'Three ruptures end the run. Stay near the middle of the green band for a bonus.';
  }
  return `Switch rigs: 1–${rigs.length}, Tab or click a hub. Storms fog valves and bend the needle. Trays overheat if left too long.`;
}

function drawHUD() {
  // top bar
  ctx.fillStyle = COL.navy; ctx.fillRect(0, 0, W, 54);
  ctx.fillStyle = COL.brass; ctx.fillRect(0, 54, W, 3);
  ctx.textBaseline = 'middle';

  ctx.fillStyle = COL.paper; ctx.textAlign = 'left';
  ctx.font = `bold 18px ${SERIF}`; ctx.fillText(`Level ${levelIndex + 1}/${LEVELS.length}: ${cfg.name}`, 18, 19);
  ctx.font = `14px ${MONO}`; ctx.fillStyle = '#b9ccd0';
  ctx.fillText(`Trays ${sterilized}/${cfg.quota}`, 18, 40);

  // countdown
  const low = timeLeft < 8;
  ctx.textAlign = 'center';
  ctx.font = `bold 30px ${MONO}`; ctx.fillStyle = low && Math.floor(t * 4) % 2 === 0 ? '#ff8a73' : COL.paper;
  ctx.fillText(Math.max(0, timeLeft).toFixed(1) + 's', W / 2, 21);
  ctx.fillStyle = 'rgba(232,239,230,.18)'; ctx.fillRect(W / 2 - 110, 40, 220, 7);
  ctx.fillStyle = low ? COL.danger : COL.safe; ctx.fillRect(W / 2 - 110, 40, 220 * clamp(timeLeft / cfg.maxTime, 0, 1), 7);

  ctx.textAlign = 'right'; ctx.fillStyle = COL.paper; ctx.font = `bold 22px ${MONO}`;
  ctx.fillText(String(score), W - 18, 19);
  ctx.font = `14px ${MONO}`; ctx.fillStyle = '#b9ccd0'; ctx.fillText('score', W - 18, 40);

  // strikes
  ctx.textAlign = 'left'; ctx.font = `italic 14px ${SERIF}`; ctx.fillStyle = COL.ink;
  ctx.fillText('Ruptures', 16, 76);
  for (let i = 0; i < cfg.strikes; i++) {
    ctx.beginPath(); ctx.arc(94 + i * 20, 76, 7, 0, Math.PI * 2);
    ctx.fillStyle = i < strikes ? COL.danger : 'rgba(20,48,63,.15)'; ctx.fill();
    ctx.strokeStyle = COL.ink; ctx.lineWidth = 1.5; ctx.stroke();
  }
  // chain meter
  ctx.textAlign = 'right'; ctx.font = `italic 14px ${SERIF}`; ctx.fillStyle = COL.ink;
  ctx.fillText(combo > 0 ? `Chain ×${combo}` : 'No chain', W - 18, 76);
  ctx.fillStyle = 'rgba(20,48,63,.15)'; ctx.fillRect(W - 138, 86, 120, 6);
  if (combo > 0) { ctx.fillStyle = COL.brass; ctx.fillRect(W - 138, 86, 120 * clamp(chainT / cfg.chain, 0, 1), 6); }

  // bottom hint
  const h = hint();
  if (h) {
    ctx.fillStyle = 'rgba(15,36,49,.88)'; ctx.fillRect(0, H - 34, W, 34);
    ctx.fillStyle = COL.paper; ctx.font = `14px ${SERIF}`; ctx.textAlign = 'center';
    ctx.fillText(h, W / 2, H - 17);
  }

  // level banner
  if (banner > 0 && mode === 'playing') {
    ctx.globalAlpha = clamp(banner, 0, 1);
    ctx.fillStyle = 'rgba(15,36,49,.82)'; ctx.fillRect(0, 250, W, 90);
    ctx.fillStyle = COL.paper; ctx.textAlign = 'center';
    ctx.font = `bold 34px ${SERIF}`; ctx.fillText(`Level ${levelIndex + 1}: ${cfg.name}`, W / 2, 285);
    ctx.font = `italic 16px ${SERIF}`; ctx.fillStyle = '#b9ccd0';
    ctx.fillText(`Sterilize ${cfg.quota} trays before the countdown ends`, W / 2, 315);
    ctx.globalAlpha = 1;
  }
}


/* ------------------------------------------------------------------ input */
window.addEventListener('keydown', e => {
  const k = e.key;
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'Tab'].includes(k)) e.preventDefault();
  const lk = k.toLowerCase();

  if (lk === 'm') { muted = !muted; return; }
  if (lk === 'p' || k === 'Escape') { if (mode === 'playing' || mode === 'paused') togglePause(); return; }
  if (lk === 'r') { if (mode !== 'menu') startLevel(levelIndex); return; }

  if (overlayVisible()) {
    if (k === 'Enter' || k === ' ') primaryFn();
    return;
  }
  if (e.repeat && k === ' ') return;
  keys[lk] = true;
  if (mode !== 'playing') return;
  if (k === ' ') fire();
  if (k === 'Tab' || lk === 'e') switchRig((active + 1) % rigs.length);
  if (lk === 'q') switchRig((active + rigs.length - 1) % rigs.length);
  if (k >= '1' && k <= '9') switchRig(parseInt(k, 10) - 1);
});
window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

function toGame(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}
canvas.addEventListener('pointermove', e => {
  const p = toGame(e); mouse.x = p.x; mouse.y = p.y; mouse.in = true;
  if (mode === 'playing') aimAt(p.x, p.y);
});
canvas.addEventListener('pointerleave', () => { mouse.in = false; });
canvas.addEventListener('pointerdown', e => {
  if (e.button !== 0 || mode !== 'playing') return;
  const p = toGame(e); mouse.x = p.x; mouse.y = p.y; mouse.in = true;
  for (let k = 0; k < rigs.length; k++) {
    if (k !== active && Math.hypot(p.x - rigs[k].x, p.y - rigs[k].y) < 34) { switchRig(k); return; }
  }
  aimAt(p.x, p.y);
  fire();
});

/* ----------------------------------------------------------------- update */
function updateWorld(dt) {
  t += dt;
  for (const s of storms) {
    s.x += s.vx * dt; s.y += s.vy * dt;
    const m = s.r * 0.4;
    if (s.x < m) { s.x = m; s.vx = Math.abs(s.vx); }
    if (s.x > W - m) { s.x = W - m; s.vx = -Math.abs(s.vx); }
    if (s.y < 80) { s.y = 80; s.vy = Math.abs(s.vy); }
    if (s.y > 540) { s.y = 540; s.vy = -Math.abs(s.vy); }
  }
  for (const rig of rigs) {
    let target = 0;
    for (const s of storms) {
      if (Math.hypot(rig.x - s.x, rig.y - s.y) < s.r * 0.85) target = 11 * Math.sin(t * 1.2 + rig.id);
    }
    rig.decl += (target - rig.decl) * Math.min(1, dt * 5);
  }
  for (let i = trays.length - 1; i >= 0; i--) {
    const tr = trays[i];
    tr.born += dt;
    if (tr.done) { tr.doneT += dt; if (tr.doneT > 0.5) trays.splice(i, 1); }
  }
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.life -= dt;
    if (p.life <= 0) { parts.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.96; p.vy *= 0.96;
  }
  for (let i = floats.length - 1; i >= 0; i--) {
    const f = floats[i]; f.life -= dt; f.y -= 28 * dt;
    if (f.life <= 0) floats.splice(i, 1);
  }
  shake = Math.max(0, shake - dt); flash = Math.max(0, flash - dt); banner = Math.max(0, banner - dt);
}

function updateRules(dt) {
  const rig = rigs[active];
  const dir = (keys['arrowright'] || keys['d'] ? 1 : 0) - (keys['arrowleft'] || keys['a'] ? 1 : 0);
  if (dir) rig.aim = norm(rig.aim + dir * 210 * dt);

  if (grace > 0) grace -= dt; else timeLeft -= dt;

  for (const tr of trays) {
    if (tr.done) continue;
    tr.blocked = isBlockedAt(valvePos(rigs[tr.rig], tr.idx));
    if (!tr.blocked) {
      tr.phase += tr.speed * dt;
      tr.p = 50 + 50 * Math.sin(tr.phase);
      tr.age += dt;
    }
  }
  if (cfg.lifetime) {
    for (const tr of trays) {
      if (!tr.done && tr.age > cfg.lifetime) {
        const v = valvePos(rigs[tr.rig], tr.idx);
        tr.done = true; tr.burst = true; tr.doneT = 0; spawned--;
        penalty(3, 'Tray overheated', v.x, v.y - 50); breakCombo();
        puff(v.x, v.y, 14, 'rgba(194,67,47,', 90); tone(200, 0.25, 'sawtooth', 0.06, -80);
      }
    }
  }
  if (combo > 0) { chainT -= dt; if (chainT <= 0) breakCombo(); }
  spawnT -= dt;
  if (spawnT <= 0) { spawnTray(); spawnT = cfg.spawnEvery; }
  if (timeLeft <= 0 && mode === 'playing') { timeLeft = 0; lose('The countdown reached zero before the quota was sterilized.'); }
}

/* ------------------------------------------------------------- background */
const bg = (() => {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  let seed = 7;
  const r = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let x = Math.imul(seed ^ seed >>> 15, 1 | seed); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };

  const gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, '#d8e8e2'); gr.addColorStop(1, '#c4dad4');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);

  // depth blotches
  for (let i = 0; i < 16; i++) {
    const x = r() * W, y = r() * H, rr = 60 + r() * 110;
    const rg = g.createRadialGradient(x, y, 0, x, y, rr);
    rg.addColorStop(0, 'rgba(90,140,150,.12)'); rg.addColorStop(1, 'rgba(90,140,150,0)');
    g.fillStyle = rg; g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
  }
  // graticule
  g.strokeStyle = 'rgba(20,48,63,.13)'; g.lineWidth = 1;
  for (let x = 0; x <= W; x += 60) { g.beginPath(); g.moveTo(x + .5, 0); g.lineTo(x + .5, H); g.stroke(); }
  for (let y = 0; y <= H; y += 60) { g.beginPath(); g.moveTo(0, y + .5); g.lineTo(W, y + .5); g.stroke(); }
  g.strokeStyle = 'rgba(20,48,63,.28)';
  for (let x = 0; x <= W; x += 240) { g.beginPath(); g.moveTo(x + .5, 0); g.lineTo(x + .5, H); g.stroke(); }
  for (let y = 0; y <= H; y += 240) { g.beginPath(); g.moveTo(0, y + .5); g.lineTo(W, y + .5); g.stroke(); }
  // edge coordinates
  g.fillStyle = 'rgba(20,48,63,.5)'; g.font = `11px ${MONO}`;
  for (let x = 240; x < W; x += 240) g.fillText(`${(x / 240 * 10 + 20)}°E`, x + 4, H - 44);
  for (let y = 240; y < H; y += 240) g.fillText(`${(60 - y / 240 * 10)}°N`, 6, y - 4);

  // soundings
  g.fillStyle = 'rgba(20,48,63,.35)'; g.font = `italic 11px ${SERIF}`;
  for (let i = 0; i < 70; i++) {
    g.fillText(String(Math.floor(4 + r() * 60)), 20 + r() * (W - 40), 70 + r() * (H - 130));
  }

  function island(cx, cy, rr) {
    const n = 16, pts = [];
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2, d = rr * (0.65 + r() * 0.5);
      pts.push([cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.8]);
    }
    const path = (scale) => {
      g.beginPath();
      pts.forEach(([x, y], i) => {
        const px = cx + (x - cx) * scale, py = cy + (y - cy) * scale;
        i ? g.lineTo(px, py) : g.moveTo(px, py);
      });
      g.closePath();
    };
    g.setLineDash([2, 5]); g.strokeStyle = 'rgba(20,48,63,.4)'; g.lineWidth = 1;
    path(1.35); g.stroke(); path(1.18); g.stroke();
    g.setLineDash([]);
    path(1); g.fillStyle = '#e3d9b6'; g.fill();
    g.strokeStyle = COL.ink; g.lineWidth = 1.5; g.stroke();
    g.strokeStyle = 'rgba(125,93,23,.45)'; g.lineWidth = 1;
    for (let i = -rr; i < rr; i += 7) {
      g.save(); path(1); g.clip();
      g.beginPath(); g.moveTo(cx + i - rr, cy + rr); g.lineTo(cx + i + rr, cy - rr); g.stroke();
      g.restore();
    }
  }
  island(80, 135, 52); island(62, 525, 38); island(905, 525, 44); island(120, 300, 24); island(870, 250, 26);

  // decorative compass rose
  const rx = 885, ry = 120;
  g.save(); g.translate(rx, ry);
  g.strokeStyle = COL.ink; g.lineWidth = 1.2;
  g.beginPath(); g.arc(0, 0, 46, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(0, 0, 38, 0, Math.PI * 2); g.stroke();
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8, len = i % 4 === 0 ? 46 : i % 2 === 0 ? 34 : 24;
    g.save(); g.rotate(a);
    g.beginPath(); g.moveTo(0, 0); g.lineTo(-5, -10); g.lineTo(0, -len); g.lineTo(5, -10); g.closePath();
    g.fillStyle = i % 4 === 0 ? COL.brass : 'rgba(20,48,63,.5)'; g.fill(); g.stroke();
    g.restore();
  }
  g.fillStyle = COL.ink; g.font = `bold 13px ${SERIF}`; g.textAlign = 'center';
  g.fillText('N', 0, -52);
  g.restore();
  return c;
})();

/* ------------------------------------------------------------------ draw */
function rrect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function drawRig(rig, k) {
  const act = k === active && mode !== 'menu';
  const a = rad(norm(rig.aim + rig.decl)) - Math.PI / 2;
  ctx.save(); ctx.translate(rig.x, rig.y);

  // orbit + pipes
  ctx.strokeStyle = 'rgba(20,48,63,.25)'; ctx.lineWidth = 1; ctx.setLineDash([5, 6]);
  ctx.beginPath(); ctx.arc(0, 0, rig.R, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
  ctx.strokeStyle = act ? 'rgba(181,138,46,.5)' : 'rgba(181,138,46,.25)'; ctx.lineWidth = 3;
  for (let i = 0; i < rig.n; i++) {
    const v = valvePos(rig, i);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(v.x - rig.x, v.y - rig.y); ctx.stroke();
  }
  // valve sockets
  for (let i = 0; i < rig.n; i++) {
    const v = valvePos(rig, i);
    ctx.beginPath(); ctx.arc(v.x - rig.x, v.y - rig.y, 10, 0, Math.PI * 2);
    ctx.fillStyle = COL.paper; ctx.fill(); ctx.strokeStyle = COL.brassDark; ctx.lineWidth = 2; ctx.stroke();
  }
  // tolerance wedge
  if (act) {
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, rig.R + 26, a - rad(cfg.tol), a + rad(cfg.tol)); ctx.closePath();
    ctx.fillStyle = 'rgba(181,138,46,.2)'; ctx.fill();
    ctx.strokeStyle = 'rgba(125,93,23,.55)'; ctx.lineWidth = 1; ctx.stroke();
  }
  // hub
  ctx.beginPath(); ctx.arc(0, 0, 30, 0, Math.PI * 2);
  ctx.fillStyle = COL.navy; ctx.fill();
  ctx.lineWidth = 4; ctx.strokeStyle = act ? COL.brass : '#6d6a55'; ctx.stroke();
  ctx.strokeStyle = 'rgba(232,239,230,.7)'; ctx.lineWidth = 1;
  for (let d = 0; d < 360; d += 15) {
    const aa = rad(d) - Math.PI / 2, l = d % 90 === 0 ? 8 : 4;
    ctx.beginPath(); ctx.moveTo(Math.cos(aa) * 25, Math.sin(aa) * 25);
    ctx.lineTo(Math.cos(aa) * (25 - l + 4), Math.sin(aa) * (25 - l + 4)); ctx.stroke();
  }
  ctx.fillStyle = COL.paper; ctx.font = `bold 10px ${SERIF}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('N', 0, -14);

  // aim line + needle
  const len = rig.R - 34;
  if (act) {
    ctx.setLineDash([3, 6]); ctx.strokeStyle = 'rgba(194,67,47,.5)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(Math.cos(a) * len, Math.sin(a) * len);
    ctx.lineTo(Math.cos(a) * (rig.R + 30), Math.sin(a) * (rig.R + 30)); ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.save(); ctx.rotate(a + Math.PI / 2);
  ctx.beginPath(); ctx.moveTo(0, -len); ctx.lineTo(6, -22); ctx.lineTo(0, 14); ctx.lineTo(-6, -22); ctx.closePath();
  ctx.fillStyle = act ? COL.danger : '#8a979e'; ctx.fill();
  ctx.strokeStyle = COL.ink; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.restore();
  ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fillStyle = COL.brass; ctx.fill();
  ctx.strokeStyle = COL.ink; ctx.lineWidth = 1; ctx.stroke();

  // rig tag
  if (rigs.length > 1) {
    ctx.fillStyle = act ? COL.ink : 'rgba(20,48,63,.55)';
    rrect(-26, 36, 52, 18, 4); ctx.fill();
    ctx.fillStyle = COL.paper; ctx.font = `12px ${MONO}`; ctx.textBaseline = 'middle';
    ctx.fillText(`Rig ${k + 1}`, 0, 45.5);
  }
  if (Math.abs(rig.decl) > 1.5) {
    ctx.fillStyle = COL.storm; ctx.font = `italic 13px ${SERIF}`;
    ctx.fillText(`δ ${rig.decl > 0 ? '+' : ''}${rig.decl.toFixed(0)}°`, 0, -46);
  }
  ctx.restore();
}

function drawTray(tr, ct) {
  const rig = rigs[tr.rig], v = valvePos(rig, tr.idx);
  let alpha = 1, sc = 1;
  if (tr.done) { const k = tr.doneT / 0.5; alpha = 1 - k; sc = 1 + k * (tr.burst ? 0.3 : 0.5); }
  else if (tr.born < 0.25) { sc = 0.6 + tr.born / 0.25 * 0.4; alpha = tr.born / 0.25; }
  const inBand = !tr.blocked && tr.p >= tr.lo && tr.p <= tr.hi;

  ctx.save(); ctx.translate(v.x, v.y);
  ctx.globalAlpha = alpha * (tr.blocked ? 0.55 : 1); ctx.scale(sc, sc);

  if (inBand && !tr.done) {
    ctx.beginPath(); ctx.arc(0, 0, 30, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(47,143,107,.22)'; ctx.fill();
  }
  // gauge
  const r0 = 0.75 * Math.PI, span = 1.5 * Math.PI, gr = 37;
  ctx.lineCap = 'butt';
  ctx.lineWidth = 8; ctx.strokeStyle = 'rgba(20,48,63,.25)';
  ctx.beginPath(); ctx.arc(0, 0, gr, r0, r0 + span); ctx.stroke();
  ctx.strokeStyle = COL.safe;
  ctx.beginPath(); ctx.arc(0, 0, gr, r0 + tr.lo / 100 * span, r0 + tr.hi / 100 * span); ctx.stroke();
  const pa = r0 + tr.p / 100 * span;
  ctx.strokeStyle = COL.ink; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(Math.cos(pa) * (gr - 7), Math.sin(pa) * (gr - 7));
  ctx.lineTo(Math.cos(pa) * (gr + 7), Math.sin(pa) * (gr + 7)); ctx.stroke();
  ctx.beginPath(); ctx.arc(Math.cos(pa) * gr, Math.sin(pa) * gr, 4.5, 0, Math.PI * 2);
  ctx.fillStyle = inBand ? '#fff' : COL.ink; ctx.fill(); ctx.strokeStyle = COL.ink; ctx.lineWidth = 1.5; ctx.stroke();

  // tray body
  rrect(-19, -13, 38, 26, 5); ctx.fillStyle = '#f2efe0'; ctx.fill();
  ctx.strokeStyle = COL.ink; ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = COL.brassDark; ctx.lineWidth = 1.5;
  rrect(-13, -7, 26, 14, 3); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-13, 0); ctx.lineTo(13, 0); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); ctx.fillStyle = tr.burst ? COL.danger : COL.brass; ctx.fill();

  if (tr.done) {
    ctx.beginPath(); ctx.arc(0, 0, 30 + tr.doneT * 50, 0, Math.PI * 2);
    ctx.strokeStyle = tr.burst ? COL.danger : COL.safe; ctx.lineWidth = 3; ctx.stroke();
  }
  ctx.restore();

  if (!tr.done) {
    // age ring (overheat)
    if (cfg.lifetime) {
      const f = clamp(1 - tr.age / cfg.lifetime, 0, 1);
      ctx.beginPath(); ctx.arc(v.x, v.y, 46, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2);
      ctx.strokeStyle = f < 0.3 ? COL.danger : 'rgba(181,138,46,.85)'; ctx.lineWidth = 2.5; ctx.stroke();
    }
    // cycle marker
    if (tr === ct) {
      ctx.save(); ctx.translate(v.x, v.y);
      ctx.setLineDash([6, 5]); ctx.lineDashOffset = -t * 18;
      ctx.strokeStyle = COL.brass; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, cfg.lifetime ? 52 : 46, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]); ctx.fillStyle = COL.brassDark; ctx.font = `bold 15px ${SERIF}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('↻', 0, -(cfg.lifetime ? 63 : 57));
      ctx.restore();
    }
    if (tr.blocked) {
      ctx.fillStyle = COL.storm; ctx.font = `italic 12px ${SERIF}`; ctx.textAlign = 'center';
      ctx.fillText('fogged', v.x, v.y + 4);
    }
  }
}

function drawStorm(s) {
  ctx.save(); ctx.translate(s.x, s.y);
  const g = ctx.createRadialGradient(0, 0, s.r * 0.1, 0, 0, s.r);
  g.addColorStop(0, 'rgba(70,44,120,.55)'); g.addColorStop(0.7, 'rgba(91,63,140,.34)'); g.addColorStop(1, 'rgba(91,63,140,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, s.r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(235,225,255,.55)'; ctx.lineWidth = 2;
  for (let arm = 0; arm < 3; arm++) {
    ctx.beginPath();
    for (let u = 0; u <= 1.001; u += 0.05) {
      const aa = u * 3.2 + t * s.spin + arm * Math.PI * 2 / 3, rr = s.r * 0.78 * u;
      u === 0 ? ctx.moveTo(0, 0) : ctx.lineTo(Math.cos(aa) * rr, Math.sin(aa) * rr);
    }
    ctx.stroke();
  }
  ctx.setLineDash([4, 6]); ctx.strokeStyle = 'rgba(91,63,140,.8)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(0, 0, s.r * 0.8, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
  ctx.restore();
}

function hint() {
  if (mode === 'menu') return '';
  if (levelIndex === 0) {
    if (fired === 0) return 'Aim the needle at a tray: move the mouse or use ← / →. Click or press Space to vent.';
    if (sterilized === 0) return 'Vent when the white gauge dot is inside the green band. Outside it, the tray ruptures.';
    if (sterilized < 3) return 'Each clean pass adds seconds to the countdown. Keep passing quickly to build a chain.';
    if (sterilized < 6) return 'The tray marked ↻ is next clockwise from your last pass. Venting it earns a cycle bonus.';
    return 'Three ruptures end the run. Stay near the middle of the green band for a bonus.';
  }
  return `Switch rigs: 1–${rigs.length}, Tab or click a hub. Storms fog valves and bend the needle. Trays overheat if left too long.`;
}

function drawHUD() {
  // top bar
  ctx.fillStyle = COL.navy; ctx.fillRect(0, 0, W, 54);
  ctx.fillStyle = COL.brass; ctx.fillRect(0, 54, W, 3);
  ctx.textBaseline = 'middle';

  ctx.fillStyle = COL.paper; ctx.textAlign = 'left';
  ctx.font = `bold 18px ${SERIF}`; ctx.fillText(`Level ${levelIndex + 1}/${LEVELS.length}: ${cfg.name}`, 18, 19);
  ctx.font = `14px ${MONO}`; ctx.fillStyle = '#b9ccd0';
  ctx.fillText(`Trays ${sterilized}/${cfg.quota}`, 18, 40);

  // countdown
  const low = timeLeft < 8;
  ctx.textAlign = 'center';
  ctx.font = `bold 30px ${MONO}`; ctx.fillStyle = low && Math.floor(t * 4) % 2 === 0 ? '#ff8a73' : COL.paper;
  ctx.fillText(Math.max(0, timeLeft).toFixed(1) + 's', W / 2, 21);
  ctx.fillStyle = 'rgba(232,239,230,.18)'; ctx.fillRect(W / 2 - 110, 40, 220, 7);
  ctx.fillStyle = low ? COL.danger : COL.safe; ctx.fillRect(W / 2 - 110, 40, 220 * clamp(timeLeft / cfg.maxTime, 0, 1), 7);

  ctx.textAlign = 'right'; ctx.fillStyle = COL.paper; ctx.font = `bold 22px ${MONO}`;
  ctx.fillText(String(score), W - 18, 19);
  ctx.font = `14px ${MONO}`; ctx.fillStyle = '#b9ccd0'; ctx.fillText('score', W - 18, 40);

  // strikes
  ctx.textAlign = 'left'; ctx.font = `italic 14px ${SERIF}`; ctx.fillStyle = COL.ink;
  ctx.fillText('Ruptures', 16, 76);
  for (let i = 0; i < cfg.strikes; i++) {
    ctx.beginPath(); ctx.arc(94 + i * 20, 76, 7, 0, Math.PI * 2);
    ctx.fillStyle = i < strikes ? COL.danger : 'rgba(20,48,63,.15)'; ctx.fill();
    ctx.strokeStyle = COL.ink; ctx.lineWidth = 1.5; ctx.stroke();
  }
  // chain meter
  ctx.textAlign = 'right'; ctx.font = `italic 14px ${SERIF}`; ctx.fillStyle = COL.ink;
  ctx.fillText(combo > 0 ? `Chain ×${combo}` : 'No chain', W - 18, 76);
  ctx.fillStyle = 'rgba(20,48,63,.15)'; ctx.fillRect(W - 138, 86, 120, 6);
  if (combo > 0) { ctx.fillStyle = COL.brass; ctx.fillRect(W - 138, 86, 120 * clamp(chainT / cfg.chain, 0, 1), 6); }

  // bottom hint
  const h = hint();
  if (h) {
    ctx.fillStyle = 'rgba(15,36,49,.88)'; ctx.fillRect(0, H - 34, W, 34);
    ctx.fillStyle = COL.paper; ctx.font = `14px ${SERIF}`; ctx.textAlign = 'center';
    ctx.fillText(h, W / 2, H - 17);
  }

  // level banner
  if (banner > 0 && mode === 'playing') {
    ctx.globalAlpha = clamp(banner, 0, 1);
    ctx.fillStyle = 'rgba(15,36,49,.82)'; ctx.fillRect(0, 250, W, 90);
    ctx.fillStyle = COL.paper; ctx.textAlign = 'center';
    ctx.font = `bold 34px ${SERIF}`; ctx.fillText(`Level ${levelIndex + 1}: ${cfg.name}`, W / 2, 285);
    ctx.font = `italic 16px ${SERIF}`; ctx.fillStyle = '#b9ccd0';
    ctx.fillText(`Sterilize ${cfg.quota} trays before the countdown ends`, W / 2, 315);
    ctx.globalAlpha = 1;
  }
}

function draw() {
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  if (shake > 0) ctx.translate(rnd(-1, 1) * shake * 14, rnd(-1, 1) * shake * 14);
  ctx.drawImage(bg, 0, 0);

  rigs.forEach(drawRig);
  const ct = mode === 'playing' ? cycleTarget() : null;
  trays.forEach(tr => drawTray(tr, ct));
  storms.forEach(drawStorm);

  for (const p of parts) {
    const a = clamp(p.life / 0.6, 0, 1) * 0.7;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1.4 - p.life * 0.4), 0, Math.PI * 2);
    ctx.fillStyle = p.col + a + ')'; ctx.fill();
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const f of floats) {
    ctx.globalAlpha = clamp(f.life / 0.5, 0, 1);
    ctx.font = `bold ${f.size}px ${SERIF}`;
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(232,239,230,.9)'; ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.col; ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  if (flash > 0) { ctx.fillStyle = flashCol; ctx.globalAlpha = flash * 0.5; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
  ctx.restore();
  if (mode !== 'menu') drawHUD();
}

/* ------------------------------------------------------------------- loop */
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (mode !== 'paused') {
    updateWorld(dt);
    if (mode === 'playing') updateRules(dt);
    else if (mode === 'won' || mode === 'lost') {
      if (endTimer > 0) { endTimer -= dt; if (endTimer <= 0) (mode === 'won' ? showWin : showLose)(); }
    }
  }
  draw();
  requestAnimationFrame(frame);
}

showMenu();
requestAnimationFrame(frame);
})();

