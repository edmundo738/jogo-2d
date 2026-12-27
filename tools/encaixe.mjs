// A mesma bola, três tratamentos, colada sobre o print real do jogo (2×).
import { createCanvas, loadImage } from '@napi-rs/canvas';
import fs from 'node:fs';
globalThis.document = { createElement: (t) => (t === 'canvas' ? createCanvas(2, 2) : {}) };
const { makeBallSkin } = await import('../src/art/ballskin.js');

const cena = await loadImage(new URL('../docs/ref/sakura.png', import.meta.url));
const skin = makeBallSkin(64, 32, 1337);
const sd = skin.getContext('2d').getImageData(0, 0, 64, 32).data;
const amostra = (x, y) => {
  const i = (((y | 0) * 64 + ((((x | 0) % 64) + 64) % 64)) * 4);
  return [sd[i], sd[i + 1], sd[i + 2]];
};
const LUZ = (() => { const v = [-0.35, 0.66, 0.66], n = Math.hypot(...v); return v.map((q) => q / n); })();

function bola(c, cx, cy, R, o) {
  R = Math.round(R);
  if (o.sombra) {
    c.save();
    c.translate(cx, cy + R * 0.9); c.scale(1, 0.34);
    const g2 = c.createRadialGradient(0, 0, R * 0.2, 0, 0, R * 1.35);
    g2.addColorStop(0, 'rgba(6,4,12,0.62)');
    g2.addColorStop(0.6, 'rgba(6,4,12,0.28)');
    g2.addColorStop(1, 'rgba(6,4,12,0)');
    c.fillStyle = g2; c.beginPath(); c.arc(0, 0, R * 1.35, 0, 7); c.fill(); c.restore();
  }
  if (o.contorno) {
    c.fillStyle = o.contorno;
    c.beginPath(); c.arc(cx, cy, R + o.espessura, 0, 7); c.fill();
  }
  const img = c.createImageData(R * 2, R * 2);
  for (let yy = 0; yy < R * 2; yy++) {
    for (let xx = 0; xx < R * 2; xx++) {
      const nx = (xx - R) / R, ny = (R - yy) / R;
      const d2 = nx * nx + ny * ny, off = (yy * R * 2 + xx) * 4;
      if (d2 > 1) { img.data[off + 3] = 0; continue; }
      const nz = Math.sqrt(1 - d2);
      const ca = Math.cos(o.ang || 0.6), sa = Math.sin(o.ang || 0.6);
      const rx = nx * ca - nz * sa, rz = nx * sa + nz * ca;
      const u = Math.atan2(rx, rz) / (Math.PI * 2) + 0.5;
      const v = Math.acos(Math.max(-1, Math.min(1, ny))) / Math.PI;
      let [r, g, b] = amostra(u * 64, v * 32);
      const at = o.atmos || [255, 255, 255], k = o.grade || 0;
      r *= 1 - (1 - at[0] / 255) * k; g *= 1 - (1 - at[1] / 255) * k; b *= 1 - (1 - at[2] / 255) * k;
      const lam = Math.max(0, nx * LUZ[0] + ny * LUZ[1] + nz * LUZ[2]);
      const deg = lam < 0.2 ? 0.52 : lam < 0.45 ? 0.72 : lam < 0.75 ? 0.9 : 1.05;
      r *= deg; g *= deg; b *= deg;
      const rim = o.aureola ? Math.pow(1 - nz, 4) * o.aureola : 0;
      img.data[off] = Math.min(255, r + 255 * rim);
      img.data[off + 1] = Math.min(255, g + 70 * rim);
      img.data[off + 2] = Math.min(255, b + 82 * rim);
      img.data[off + 3] = 255;
    }
  }
  const tmp = createCanvas(R * 2, R * 2);
  tmp.getContext('2d').putImageData(img, 0, 0);
  c.drawImage(tmp, cx - R, cy - R);
}

// ---- folha ----
const CX0 = 380, CY0 = 214, CW = 190, CH = 112, K = 2;   // recorte do print, ampliado 2×
const PW = CW * K, PH = CH * K;
const R = 17 * K;                                        // raio real ≈17 px no print
const bolaX = 470, bolaY = 290 - 17;   // relva vazia (à direita do portão), sem bola no print
const W = 1200, H = 470;
const out = createCanvas(W, H), g = out.getContext('2d');
const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#0d1220'); bg.addColorStop(1, '#05070d');
g.fillStyle = bg; g.fillRect(0, 0, W, H);
g.fillStyle = '#ffd9a0'; g.font = 'bold 19px sans-serif';
g.fillText('A BOLA DENTRO DO MAPA — mesmo sítio, mesma luz, a 2×', 28, 34);
g.fillStyle = '#a297b8'; g.font = '12px sans-serif';
g.fillText('sobre o teu print. Muda só: contorno, sombra de contacto, cor e auréola', 28, 54);

const paineis = [
  { nome: '1 · como estava', o: { ang: 0.6 }, nota: 'sem contorno nem sombra', cor: '#ff8a92' },
  { nome: '2 · + contorno e sombra', o: { ang: 0.6, contorno: '#140b1a', espessura: 2, sombra: true }, nota: 'assenta na relva', cor: '#ffc14d' },
  { nome: '3 · + cor e auréola do bioma', o: { ang: 0.6, contorno: '#140b1a', espessura: 2, sombra: true, grade: 0.5, atmos: [64, 46, 86], aureola: 0.2 }, nota: 'mesma luz do pôr-do-sol', cor: '#7bffd4' },
];
paineis.forEach((p, i) => {
  const px0 = 28 + i * (PW + 26), py0 = 76;
  g.save();
  g.beginPath(); g.rect(px0, py0, PW, PH); g.clip();
  g.drawImage(cena, CX0, CY0, CW, CH, px0, py0, PW, PH);
  const bx = px0 + (bolaX - CX0) * K;
  const by = py0 + (bolaY - CY0) * K;         // exactamente sobre a bola do print
  bola(g, bx, by, R, p.o);
  g.restore();
  g.strokeStyle = 'rgba(255,255,255,.15)'; g.strokeRect(px0 + .5, py0 + .5, PW, PH);
  g.fillStyle = p.cor; g.font = 'bold 12px monospace';
  g.fillText(p.nome, px0 + 2, py0 + PH + 20);
  g.fillStyle = '#8f83a0'; g.font = '10px monospace';
  g.fillText(p.nota, px0 + 2, py0 + PH + 34);
});
g.fillStyle = '#6f6584'; g.font = '10px sans-serif';
g.fillText('no jogo: a relva passa a cair sobre a superfície de colisão (PAD/TILE), o contorno usa a tinta do bioma e a pele é graduada com a atmosfera', 28, H - 22);
fs.writeFileSync(new URL('../docs/encaixe.png', import.meta.url), out.toBuffer('image/png'));
console.log('ok');
