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
  }
];

let levelIndex = 0, cfg = LEVELS[0];
let rigs = [], trays = [], storms = [], parts = [], floats = [];
let mode = 'menu', t = 0, active = 0;
let score = 0, timeLeft = 0, strikes = 0, sterilized = 0, combo = 0, bestCombo = 0, chainT = 0;

function setupLevel(i) {
  levelIndex = i; cfg = LEVELS[i];
  rigs = cfg.rigs.map((r, k) => ({
    id: k, x: r.x, y: r.y, R: r.R, n: r.n, aim: 0, decl: 0,
    angles: Array.from({ length: r.n }, (_, j) => j * 360 / r.n)
  }));
  trays = []; storms = []; parts = []; floats = [];
  active = 0; score = 0; timeLeft = cfg.time; strikes = 0; sterilized = 0; combo = 0; bestCombo = 0; chainT = 0;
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

ctx.drawImage(bg, 0, 0);
})();
