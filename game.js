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
})();
