// Procedural canvas art. Everything you see is generated at runtime:
// no external image assets, and it all reads as crisp 2D sprites inside a 3D scene.
import * as THREE from 'three';

const cache = new Map();

function canvas(size = 128) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

function toTexture(c, { repeat = false } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function glowTexture(color = '#6ff2ff') {
  const c = canvas(128);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, color);
  g.addColorStop(0.25, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.globalAlpha = 1;
  ctx.beginPath();
  ctx.arc(64, 64, 64, 0, Math.PI * 2);
  ctx.fill();
  return toTexture(c);
}

export function sprite(key) {
  if (cache.has(key)) return cache.get(key);
  const tex = makeSprite(key);
  tex.__key = key; // debug/preview hint
  cache.set(key, tex);
  return tex;
}

function makeSprite(key) {
  switch (key) {
    case 'glow': return glowTexture('#ffffff');
    case 'glowCyan': return glowTexture('#6ff2ff');
    case 'glowGold': return glowTexture('#ffd166');
    case 'glowGreen': return glowTexture('#67ffb0');
    case 'glowRed': return glowTexture('#ff4d6d');
    case 'glowOrange': return glowTexture('#ff8a3d');
    case 'spark': return glowTexture('#fff2c9');
    case 'robot': return robotSprite();
    case 'gem': return gemSprite();
    case 'disc': return discSprite();
    case 'key': return keySprite();
    case 'drone': return droneSprite();
    case 'shadow': return shadowSprite();
    case 'portal': return portalSprite();
    case 'flag': return flagSprite();
    case 'chevron': return chevronSprite();
    case 'confetti': return confettiSprite();
    case 'smoke': return smokeSprite();
    default: return glowTexture('#ffffff');
  }
}

/* ---------------------------------------------------------------- robot */
// The chassis is pure 2D art: a chunky little service bot with one big lens.
function robotSprite() {
  const S = 256;
  const c = canvas(S);
  const ctx = c.getContext('2d');
  ctx.translate(S / 2, S / 2);

  // soft outer glow
  const glow = ctx.createRadialGradient(0, 8, 10, 0, 8, 118);
  glow.addColorStop(0, 'rgba(111,242,255,0.30)');
  glow.addColorStop(1, 'rgba(111,242,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 8, 118, 0, Math.PI * 2);
  ctx.fill();

  // shadowed underside
  ctx.save();
  ctx.translate(0, 6);
  ctx.fillStyle = '#101a2c';
  roundRect(ctx, -66, -56, 132, 116, 40);
  ctx.fill();
  ctx.restore();

  // main shell
  const shell = ctx.createLinearGradient(0, -62, 0, 62);
  shell.addColorStop(0, '#ffe6a8');
  shell.addColorStop(0.45, '#ffcc66');
  shell.addColorStop(1, '#e09a2e');
  ctx.fillStyle = shell;
  roundRect(ctx, -66, -62, 132, 118, 38);
  ctx.fill();

  // top highlight
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = '#fff6d8';
  roundRect(ctx, -46, -54, 92, 26, 14);
  ctx.fill();
  ctx.restore();

  // dark face plate
  const face = ctx.createLinearGradient(0, -40, 0, 30);
  face.addColorStop(0, '#22344f');
  face.addColorStop(1, '#0d1729');
  ctx.fillStyle = face;
  roundRect(ctx, -52, -44, 104, 68, 26);
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,230,255,0.55)';
  ctx.lineWidth = 2.5;
  roundRect(ctx, -52, -44, 104, 68, 26);
  ctx.stroke();

  // lens
  const lens = ctx.createRadialGradient(-6, -12, 3, 0, -8, 34);
  lens.addColorStop(0, '#ffffff');
  lens.addColorStop(0.25, '#a8fbff');
  lens.addColorStop(0.6, '#30d8f2');
  lens.addColorStop(1, '#0a6d86');
  ctx.fillStyle = lens;
  ctx.beginPath();
  ctx.arc(0, -8, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(10,35,60,0.85)';
  ctx.lineWidth = 4;
  ctx.stroke();

  // lens glint
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.ellipse(-8, -17, 7, 5, -0.6, 0, Math.PI * 2);
  ctx.fill();

  // smile / vent grille
  ctx.strokeStyle = 'rgba(160,230,255,0.5)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(-20 + i * 20, 30);
    ctx.lineTo(-14 + i * 20, 30);
    ctx.stroke();
  }

  // side rivets
  ctx.fillStyle = '#b87320';
  for (const [x, y] of [[-56, -30], [56, -30], [-56, 28], [56, 28]]) {
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // little antenna
  ctx.strokeStyle = '#94a7c4';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(38, -60);
  ctx.lineTo(46, -92);
  ctx.stroke();
  ctx.fillStyle = '#ff5d73';
  ctx.beginPath();
  ctx.arc(47, -95, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,93,115,0.35)';
  ctx.beginPath();
  ctx.arc(47, -95, 15, 0, Math.PI * 2);
  ctx.fill();

  return toTexture(c);
}

/* ---------------------------------------------------------------- gem */
function gemSprite() {
  const S = 128;
  const c = canvas(S);
  const ctx = c.getContext('2d');
  ctx.translate(S / 2, S / 2);
  const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 60);
  glow.addColorStop(0, 'rgba(111,242,255,0.75)');
  glow.addColorStop(1, 'rgba(111,242,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 60, 0, Math.PI * 2);
  ctx.fill();

  const g = ctx.createLinearGradient(-24, -36, 24, 36);
  g.addColorStop(0, '#e9ffff');
  g.addColorStop(0.35, '#7ef4ff');
  g.addColorStop(0.75, '#2bbfe0');
  g.addColorStop(1, '#0b6c8c');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, -38);
  ctx.lineTo(26, -8);
  ctx.lineTo(0, 40);
  ctx.lineTo(-26, -8);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.moveTo(0, -34);
  ctx.lineTo(9, -10);
  ctx.lineTo(0, 6);
  ctx.lineTo(-9, -10);
  ctx.closePath();
  ctx.fill();

  return toTexture(c);
}

function discSprite() {
  const S = 128;
  const c = canvas(S);
  const ctx = c.getContext('2d');
  ctx.translate(S / 2, S / 2);
  const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 60);
  glow.addColorStop(0, 'rgba(255,209,102,0.6)');
  glow.addColorStop(1, 'rgba(255,209,102,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 60, 0, Math.PI * 2);
  ctx.fill();

  const ring = ctx.createLinearGradient(-30, -30, 30, 30);
  ring.addColorStop(0, '#fff1bf');
  ring.addColorStop(0.5, '#ffd166');
  ring.addColorStop(1, '#c98a1c');
  ctx.fillStyle = ring;
  ctx.beginPath();
  ctx.arc(0, 0, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0d1729';
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 24, 0.6, 2.4);
  ctx.stroke();
  return toTexture(c);
}

function keySprite() {
  const S = 128;
  const c = canvas(S);
  const ctx = c.getContext('2d');
  ctx.translate(S / 2, S / 2);
  const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 58);
  glow.addColorStop(0, 'rgba(255,179,71,0.65)');
  glow.addColorStop(1, 'rgba(255,179,71,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 58, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffcf7a';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.arc(-14, 0, 16, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(2, 0);
  ctx.lineTo(42, 0);
  ctx.moveTo(30, 0);
  ctx.lineTo(30, 14);
  ctx.moveTo(40, 0);
  ctx.lineTo(40, 10);
  ctx.stroke();
  return toTexture(c);
}

/* ---------------------------------------------------------------- drone */
function droneSprite() {
  const S = 128;
  const c = canvas(S);
  const ctx = c.getContext('2d');
  ctx.translate(S / 2, S / 2);
  const glow = ctx.createRadialGradient(0, 0, 6, 0, 0, 62);
  glow.addColorStop(0, 'rgba(255,93,115,0.45)');
  glow.addColorStop(1, 'rgba(255,93,115,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 62, 0, Math.PI * 2);
  ctx.fill();

  const body = ctx.createRadialGradient(-8, -10, 4, 0, 0, 34);
  body.addColorStop(0, '#ffd0d6');
  body.addColorStop(0.4, '#ff6f83');
  body.addColorStop(1, '#8d1f30');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(0, 0, 30, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#120a12';
  ctx.beginPath();
  ctx.arc(0, 0, 17, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ff3d5a';
  ctx.beginPath();
  ctx.arc(0, 0, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(-3, -3, 3, 0, Math.PI * 2);
  ctx.fill();

  // little fins
  ctx.fillStyle = '#5a1420';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * 26, -10);
    ctx.lineTo(s * 42, 0);
    ctx.lineTo(s * 26, 10);
    ctx.closePath();
    ctx.fill();
  }
  return toTexture(c);
}

function shadowSprite() {
  const c = canvas(128);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, 'rgba(0,0,0,0.55)');
  g.addColorStop(0.7, 'rgba(0,0,0,0.22)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(64, 64, 62, 0, Math.PI * 2);
  ctx.fill();
  return toTexture(c);
}

function portalSprite() {
  const S = 192;
  const c = canvas(S);
  const ctx = c.getContext('2d');
  ctx.translate(S / 2, S / 2);
  for (let i = 5; i >= 0; i--) {
    const r = 86 - i * 12;
    ctx.strokeStyle = `rgba(103,255,176,${0.08 + i * 0.1})`;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 58);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.4, '#9dffd0');
  g.addColorStop(1, 'rgba(38,200,140,0.05)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 58, 0, Math.PI * 2);
  ctx.fill();
  return toTexture(c);
}

function flagSprite() {
  const S = 128;
  const c = canvas(S);
  const ctx = c.getContext('2d');
  ctx.translate(14, 118);
  ctx.strokeStyle = '#b9c8dd';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -108);
  ctx.stroke();
  const g = ctx.createLinearGradient(0, -100, 90, -50);
  g.addColorStop(0, '#6ff2ff');
  g.addColorStop(1, '#2b86c9');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(2, -104);
  ctx.lineTo(84, -86);
  ctx.lineTo(2, -60);
  ctx.closePath();
  ctx.fill();
  return toTexture(c);
}

function chevronSprite() {
  const S = 64;
  const c = canvas(S);
  const ctx = c.getContext('2d');
  ctx.strokeStyle = '#6ff2ff';
  ctx.lineWidth = 8;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(16, 46);
  ctx.lineTo(32, 20);
  ctx.lineTo(48, 46);
  ctx.stroke();
  return toTexture(c);
}

function confettiSprite() {
  const S = 32;
  const c = canvas(S);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(8, 2, 16, 28);
  return toTexture(c);
}

function smokeSprite() {
  const S = 128;
  const c = canvas(S);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(220,240,255,0.85)');
  g.addColorStop(0.5, 'rgba(180,215,255,0.35)');
  g.addColorStop(1, 'rgba(160,200,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(64, 64, 62, 0, Math.PI * 2);
  ctx.fill();
  return toTexture(c);
}

/* ---------------------------------------------------------------- fonts */
export function textSprite(text, {
  color = '#ffffff',
  font = '700 %spx "Arial Black", system-ui, sans-serif',
  size = 512,
  height = 128,
  stroke = null,
  glow = null,
} = {}) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = height;
  const ctx = c.getContext('2d');
  const px = Math.floor(height * 0.62);
  ctx.font = font.replace('%s', String(px));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (glow) {
    ctx.shadowColor = glow;
    ctx.shadowBlur = px * 0.5;
  }
  if (stroke) {
    ctx.lineWidth = px * 0.16;
    ctx.strokeStyle = stroke;
    ctx.lineJoin = 'round';
    ctx.strokeText(text, size / 2, height / 2 + 4);
  }
  ctx.fillStyle = color;
  ctx.fillText(text, size / 2, height / 2 + 4);
  return toTexture(c);
}
