// Prova visual: pedra jogável à noite (com variação e juntas) + camada mais
// próxima sem espelhos nem pontas. Gera docs/cena-noite.png
import { createCanvas, loadImage } from '@napi-rs/canvas';
import fs from 'node:fs';
globalThis.document = { createElement: (t) => (t === 'canvas' ? createCanvas(2, 2) : {}) };
const { imagery } = await import('../src/art/imagelayers.js');

const png = await loadImage(new URL('../src/assets/terrain.png', import.meta.url));
const toCanvas = (img) => {
  const c = createCanvas(img.width, img.height);
  c.getContext('2d').drawImage(img, 0, 0);
  return c;
};
imagery.raw.set('terrain', toCanvas(png));
imagery.ready = true;

const W = 1180, H = 760;
const out = createCanvas(W, H);
const g = out.getContext('2d');
const bg = g.createLinearGradient(0, 0, 0, H);
bg.addColorStop(0, '#0b1120'); bg.addColorStop(1, '#05070d');
g.fillStyle = bg; g.fillRect(0, 0, W, H);
g.fillStyle = '#ffd9a0'; g.font = 'bold 20px sans-serif';
g.fillText('CHÃO JOGÁVEL À NOITE — variação real e juntas entre blocos', 30, 36);
g.fillStyle = '#a297b8'; g.font = '12px sans-serif';
g.fillText('5 blocos vizinhos com sementes diferentes: pedra, tom e altura das camadas mudam; a fenda nas pontas é a junta', 30, 56);

// ---- blocos ----
const BW = 210, BH = 300, x0 = 30, y0 = 84;
const seeds = [4, 11, 22, 35, 50];
seeds.forEach((seed, i) => {
  const c = imagery.terrainCanvas(BW, BH, seed);
  g.drawImage(c, x0 + i * BW, y0);
  g.fillStyle = '#8f83a0'; g.font = '10px monospace';
  g.fillText('semente ' + seed, x0 + i * (BW + 6) + 4, y0 + BH + 14);
});
g.fillStyle = '#7bffd4'; g.font = '11px monospace';
g.fillText('antes: 5 blocos iguais, empilhados na mesma altura de pedra e com aresta dura', 30, y0 + BH + 34);

// ---- camada mais próxima (sem espelho, com sobreposição) ----
const near = await loadImage(new URL('../src/assets/near.png', import.meta.url));
const planeH = 180, ar = near.width / near.height, planeW = planeH * ar, period = planeW * 0.94;
[0, 1200, -2600].forEach((camX, k) => {
  const py = 470 + k * 86, px = 30;
  g.save();
  g.beginPath(); g.rect(px, py, W - 60, 78); g.clip();
  const shift = ((camX % period) + period) % period;
  for (let i = 0; i < 12; i++) {
    const mx = px + (W - 60) / 2 + shift - period * 2 + i * period;
    g.drawImage(near, mx, py - planeH * 0.62, planeW, planeH);
  }
  g.restore();
  g.strokeStyle = 'rgba(123,255,212,.35)'; g.strokeRect(px + .5, py + .5, W - 61, 77);
  g.fillStyle = '#8f83a0'; g.font = '10px monospace';
  g.fillText(`câmara x ${camX} · período ${Math.round(period)}px · sem flip`, px + 6, py + 12);
});
g.fillStyle = '#7bffd4'; g.font = '11px monospace';
g.fillText('camada mais próxima: 4 placas sobrepostas 6%, nenhuma invertida — não há "fim" nem "início" a passar', 30, 700);
g.fillStyle = '#6f6584'; g.font = '10px sans-serif';
g.fillText('a camada da FRENTE da câmara (fore) foi apagada: era a folhagem a passar por cima da bola', 30, 720);

fs.writeFileSync(new URL('../docs/cena-noite.png', import.meta.url), out.toBuffer('image/png'));
console.log('ok');
