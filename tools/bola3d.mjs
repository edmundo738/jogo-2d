// Prova visual do "2D que parece 3D": pele -> normal map -> luz -> especular.
import { createCanvas } from '@napi-rs/canvas';
import fs from 'node:fs';
globalThis.document = { createElement: (t) => (t === 'canvas' ? createCanvas(2, 2) : {}) };
const { makeBallSkin, makeBallNormal } = await import('../src/art/ballskin.js');

const skin = makeBallSkin(64, 32, 1337);
const nrm = makeBallNormal(skin, 2.4);
const sd = skin.getContext('2d').getImageData(0, 0, 64, 32).data;
const nd = nrm.getContext('2d').getImageData(0, 0, 64, 32).data;
const px = (d, x, y) => {
  const i = (((y | 0) * 64 + ((((x | 0) % 64) + 64) % 64)) * 4);
  return [d[i], d[i + 1], d[i + 2]];
};

const W = 1180, H = 720;
const out = createCanvas(W, H), g = out.getContext('2d');
const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#101522'); bg.addColorStop(1, '#06080e');
g.fillStyle = bg; g.fillRect(0, 0, W, H);
g.fillStyle = '#ffd9a0'; g.font = 'bold 20px sans-serif';
g.fillText('A BOLA EM 3D — pixel art + mapa de normais + shader de brilho', 30, 36);
g.fillStyle = '#a297b8'; g.font = '12px sans-serif';
g.fillText('a mesma pele 64×32; o que muda é a luz que o shader calcula em cima dela', 30, 56);

// --- mapas ---
const my = 80, esc = 4.2;
g.drawImage(skin, 30, my, 64 * esc, 32 * esc);
g.fillStyle = '#8f83a0'; g.font = '10px monospace'; g.fillText('pele (cor)', 30, my - 6);
g.drawImage(nrm, 30 + 64 * esc + 24, my, 64 * esc, 32 * esc);
g.fillStyle = '#8f83a0'; g.fillText('mapa de normais (relevo)', 30 + 64 * esc + 24, my - 6);

// --- esferas ---
const R = 78, cy = 430;
const L = (() => { const v = [-0.45, 0.62, 0.65], n = Math.hypot(...v); return v.map((q) => q / n); })();
const Hv = (() => { const v = [-0.45, 0.62, 1.6], n = Math.hypot(...v); return v.map((q) => q / n); })();

function bola(cx, ang, modo) {
  const img = g.createImageData(R * 2, R * 2);
  for (let yy = 0; yy < R * 2; yy++) {
    for (let xx = 0; xx < R * 2; xx++) {
      const nx0 = (xx - R) / R, ny0 = (R - yy) / R;
      const d2 = nx0 * nx0 + ny0 * ny0;
      const o = (yy * R * 2 + xx) * 4;
      if (d2 > 1) { img.data[o + 3] = 0; continue; }
      const nz = Math.sqrt(1 - d2);
      const c = Math.cos(ang), s = Math.sin(ang);
      const rx = nx0 * c - nz * s, rz = nx0 * s + nz * c;
      const u = Math.atan2(rx, rz) / (Math.PI * 2) + 0.5;
      const v = Math.acos(Math.max(-1, Math.min(1, ny0))) / Math.PI;
      let [r, gg, b] = px(sd, u * 64, v * 32);
      if (modo >= 3) {
        // relevo: a normal do mapa inclina a normal da esfera
        const [mr, mg] = px(nd, u * 64, v * 32);
        const k = 0.55;
        const nx1 = nx0 + ((mr / 255) * 2 - 1) * k;
        const ny1 = ny0 + ((mg / 255) * 2 - 1) * k;
        const nz1 = Math.sqrt(Math.max(0.05, 1 - Math.min(0.98, nx1 * nx1 + ny1 * ny1)));
        const lam = Math.max(0, nx1 * L[0] + ny1 * L[1] + nz1 * L[2]);
        const spec = Math.pow(Math.max(0, nx1 * Hv[0] + ny1 * Hv[1] + nz1 * Hv[2]), 26);
        const deg = lam < 0.2 ? 0.5 : lam < 0.45 ? 0.7 : lam < 0.75 ? 0.9 : 1.06;
        r *= deg; gg *= deg; b *= deg;
        r += 255 * spec * 0.85; gg += 244 * spec * 0.85; b += 246 * spec * 0.85;
      } else if (modo >= 2) {
        const lam = Math.max(0, nx0 * L[0] + ny0 * L[1] + nz * L[2]);
        const deg = lam < 0.2 ? 0.5 : lam < 0.45 ? 0.7 : lam < 0.75 ? 0.9 : 1.06;
        r *= deg; gg *= deg; b *= deg;
      }
      if (modo >= 4) {
        const rim = Math.pow(1 - nz, 3) * 0.9;
        r += 255 * rim * 0.85; gg += 51 * rim; b += 72 * rim;
      }
      if (modo >= 5) {
        // verniz: especular estreito sobre os mesmos relevos (pow 64)
        const [mr2, mg2] = px(nd, u * 64, v * 32);
        const k2 = 0.55;
        const ax = nx0 + ((mr2 / 255) * 2 - 1) * k2, ay2 = ny0 + ((mg2 / 255) * 2 - 1) * k2;
        const az = Math.sqrt(Math.max(0.05, 1 - Math.min(0.98, ax * ax + ay2 * ay2)));
        const fino = Math.pow(Math.max(0, ax * Hv[0] + ay2 * Hv[1] + az * Hv[2]), 64);
        r += 255 * fino * 1.15; gg += 246 * fino * 1.15; b += 247 * fino * 1.15;
      }
      img.data[o] = Math.min(255, r); img.data[o + 1] = Math.min(255, gg); img.data[o + 2] = Math.min(255, b); img.data[o + 3] = 255;
    }
  }
  const tmp = createCanvas(R * 2, R * 2);
  tmp.getContext('2d').putImageData(img, 0, 0);
  g.drawImage(tmp, cx - R, cy - R);
}

const modos = [
  [0, '1 · pele crua (2D)'],
  [2, '2 · + sombra toon'],
  [3, '3 · + relevo (normal map)'],
  [4, '4 · + auréola do shader'],
  [5, '5 · + verniz (brilho estreito)'],
];
modos.forEach(([m, nome], i) => {
  const cx = 118 + i * 214;
  bola(cx, 0.6, m);
  g.fillStyle = m >= 4 ? '#7bffd4' : '#8f83a0'; g.font = 'bold 10px monospace';
  g.fillText(nome, cx - 78, cy + R + 20);
});
g.fillStyle = '#6f6584'; g.font = '10px sans-serif';
g.fillText('o brilho percorre os relevos quando a bola roda: 5 amostras da pele dentro do shader, sem geometria nova', 30, H - 26);
fs.writeFileSync(new URL('../docs/bola-3d.png', import.meta.url), out.toBuffer('image/png'));
console.log('ok');
