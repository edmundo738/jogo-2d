import { JSDOM } from 'jsdom';
import { createCanvas } from '@napi-rs/canvas';
import fs from 'fs';

const dom = new JSDOM('<body><canvas id="c"></canvas></body>');
global.window = dom.window; global.document = dom.window.document;

const REAL = new Map();
window.HTMLCanvasElement.prototype.getContext = function (t) {
  if (!this.__c) {
    this.__c = createCanvas(this.width || 300, this.height || 150);
    REAL.set(this, this.__c);
  }
  return this.__c.getContext('2d');
};
Object.defineProperty(window.HTMLCanvasElement.prototype, 'toDataURL', {
  value: function () { return this.__c ? this.__c.toDataURL('image/png') : ''; },
});
// THREE.CanvasTexture needs .image; keep the real canvas

const { sprite, textSprite } = await import('../src/render/textures.js');
const names = ['robot','gem','disc','key','drone','portal','flag','smoke','glowCyan'];

const cell = 256, cols = 5, rows = 2;
const sheet = createCanvas(cell * cols, cell * rows);
const sctx = sheet.getContext('2d');
sctx.fillStyle = '#0b1424'; sctx.fillRect(0,0,sheet.width,sheet.height);
names.forEach((n, i) => {
  const tex = sprite(n);
  const img = tex.image.__c || tex.image;
  const x = (i % cols) * cell, y = Math.floor(i / cols) * cell;
  sctx.drawImage(img, x + 16, y + 16, cell - 32, cell - 32);
  sctx.fillStyle = '#8899bb'; sctx.font = '16px sans-serif';
  sctx.fillText(n, x + 12, y + 232);
});
fs.writeFileSync('art-sheet.png', sheet.toBuffer('image/png'));
console.log('wrote art-sheet.png', sheet.width, sheet.height);
