// Pré-visualização da bola: mapa da pele (sem faixa) + 6 quadros de rolagem
// com o sombreamento toon e a auréola de borda que o shader acrescenta.
import { createCanvas } from '@napi-rs/canvas';
import fs from 'node:fs';
globalThis.document = { createElement: (t) => (t === 'canvas' ? createCanvas(2, 2) : {}) };
const { makeBallSkin } = await import('../src/art/ballskin.js');

const W = 1180, H = 700;
const c = createCanvas(W, H), g = c.getContext('2d');
const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#151a26'); bg.addColorStop(1, '#080a10');
g.fillStyle = bg; g.fillRect(0, 0, W, H);
g.fillStyle = '#ffd9a0'; g.font = 'bold 20px sans-serif';
g.fillText('A BOLA — sem faixa, vermelho em pixel art, profundidade no shader', 30, 38);
g.fillStyle = '#a297b8'; g.font = '12px sans-serif';
g.fillText('à esquerda o mapa da pele (o que gira); à direita a bola como aparece, com sombra toon e auréola de borda', 30, 58);

const skin = makeBallSkin(64, 32);
const sg = skin.getContext('2d');
const img = sg.getImageData(0, 0, skin.width, skin.height);
const px = (x, y) => {
  const i = ((y | 0) * skin.width + ((((x | 0) % skin.width) + skin.width) % skin.width)) * 4;
  return [img.data[i], img.data[i + 1], img.data[i + 2]];
};

// --- mapa achatado ---
const mx = 30, my = 84, esc = 5;
for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) {
  const [r, gg, b] = px(x, y);
  g.fillStyle = `rgb(${r},${gg},${b})`;
  g.fillRect(mx + x * esc, my + y * esc, esc, esc);
}
g.strokeStyle = 'rgba(255,255,255,.25)'; g.strokeRect(mx - .5, my - .5, 64 * esc, 32 * esc);
g.fillStyle = '#8f83a0'; g.font = '11px monospace';
g.fillText('mapa 64×32 (nearest) — nenhuma linha, nenhuma faixa', mx, my + 32 * esc + 16);
// linhas-guia do antigo equador
g.setLineDash([4, 4]); g.strokeStyle = 'rgba(255,90,110,.55)';
g.beginPath(); g.moveTo(mx, my + 16 * esc); g.lineTo(mx + 64 * esc, my + 16 * esc); g.stroke();
g.setLineDash([]);
g.fillStyle = 'rgba(255,90,110,.8)'; g.font = '10px monospace';
g.fillText('onde estava o equador (agora: vermelho liso)', mx + 64 * esc + 8, my + 16 * esc + 4);

// --- esferas ---
const R = 78, cx0 = 610, cy0 = 170;
const L = (() => { const v = [-0.45, 0.62, 0.65], n = Math.hypot(...v); return v.map((q) => q / n); })();
function esfera(cx, cy, ang, pulso) {
  const passo = 1;
  for (let yy = -R; yy <= R; yy += passo) {
    for (let xx = -R; xx <= R; xx += passo) {
      const d2 = (xx * xx + yy * yy) / (R * R);
      if (d2 > 1) continue;
      const nz = Math.sqrt(Math.max(0, 1 - d2));
      const nx = xx / R, ny = -yy / R;
      // rodar em torno de Y
      const cA = Math.cos(ang), sA = Math.sin(ang);
      const rx = nx * cA - nz * sA, rz = nx * sA + nz * cA;
      const u = Math.atan2(rx, rz) / (Math.PI * 2) + 0.5;
      const v = Math.acos(Math.max(-1, Math.min(1, ny))) / Math.PI;
      let [r, gg, b] = px(u * 64, v * 32);
      // toon: 4 degraus de luz, com desvio de matiz (sombra fria)
      const lam = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
      const steps = [0.52, 0.72, 0.9, 1.06];
      const idx = lam < 0.18 ? 0 : lam < 0.45 ? 1 : lam < 0.75 ? 2 : 3;
      const k = steps[idx];
      const frio = idx === 0 ? 0.95 : 1;         // sombra puxa para o roxo
      r = Math.min(255, r * k * frio); gg = Math.min(255, gg * k * (idx === 0 ? 0.9 : 1)); b = Math.min(255, b * k);
      // auréola de borda (o shader): (1-|n·v|)^3 com respiração lenta
      const rim = Math.pow(1 - nz, 3) * (0.55 + 0.25 * pulso);
      r = Math.min(255, r + 255 * rim * 0.95); gg = Math.min(255, gg + 80 * rim); b = Math.min(255, b + 90 * rim);
      g.fillStyle = `rgb(${r | 0},${gg | 0},${b | 0})`;
      g.fillRect(cx + xx, cy + yy, passo, passo);
    }
  }
}
const rot = [0, 0.9, 1.9, 2.9, 4.0, 5.1];
rot.forEach((a, i) => {
  const cx = cx0 + (i % 3) * 190, cy = cy0 + Math.floor(i / 3) * 210;
  esfera(cx, cy, a, i / 5);
  g.fillStyle = '#8f83a0'; g.font = '10px monospace';
  g.fillText(`giro ${(a * 57.3).toFixed(0)}°`, cx - 18, cy + R + 18);
});
g.fillStyle = '#7bffd4'; g.font = '11px monospace';
g.fillText('sombra toon em 4 degraus + auréola que respira (shader TSL, na GPU)', cx0, cy0 + 2 * 210 + 34);
fs.writeFileSync(new URL('../docs/bola-nova.png', import.meta.url), c.toBuffer('image/png'));
console.log('ok');
