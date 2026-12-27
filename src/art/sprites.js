// Todos os sprites do jogo: terreno, moedas, manivelas, portões, inimigos, olhos da bola…
// Desenhados pixel a pixel com sombreamento cel (tons chapados + dithering).
import { Px, mix, shade, alpha, toTexture } from './pixel.js';

export const TILE = 16;
export const PAD = 6; // margem de pixels ao redor dos tiles (tufos, rachaduras)

const OUT = 'rgba(0,0,0,0)';

/* ------------------------------------------------ terreno ------------------------------------------------ */

export function makePlatformTexture(wTiles, hTiles, pal, kind, rng) {
  const w = Math.round(wTiles * TILE) + PAD * 2;
  const h = Math.round(hTiles * TILE) + PAD * 2;
  const p = new Px(w, h);
  const t = pal.terrain;
  const x0 = PAD;
  const y0 = PAD;
  const bw = Math.round(wTiles * TILE);
  const bh = Math.round(hTiles * TILE);

  if (kind === 'metal') {
    // chapa metálica: face superior clara, placas rebitadas, seame escuro
    p.rect(x0, y0, bw, bh, pal.metal.base);
    p.rect(x0, y0, bw, 3, mix(pal.metal.light, '#ffffff', 0.3));
    p.rect(x0, y0 + 3, bw, 2, pal.metal.base);
    for (let y = y0 + 5; y < y0 + bh; y += 13) {
      p.rect(x0, y, bw, 13, pal.metal.base);
      p.rect(x0, y + 10, bw, 3, pal.metal.dark);
      p.hline(x0, y, bw, mix(pal.metal.light, pal.metal.base, 0.5));
      p.hline(x0, y + 12, bw, mix(pal.metal.dark, '#000000', 0.3));
      for (let x = x0 + 5; x < x0 + bw - 3; x += 11) {
        p.rect(x, y + 5, 2, 2, pal.metal.light);
        p.dot(x + 1, y + 6, pal.metal.dark);
      }
    }
    p.vline(x0, y0, bh, mix(pal.metal.light, '#ffffff', 0.35));
    p.vline(x0 + bw - 1, y0, bh, mix(pal.metal.dark, '#000000', 0.2));
    p.speckle(rng, x0, y0 + 4, bw, bh - 6, [pal.metal.dark, mix(pal.metal.base, '#000000', 0.15)], Math.max(4, bw * bh / 1400));
  } else if (kind === 'wood') {
    const wood = ['#4a2d18', '#7a4f2a', '#a06a36', '#c98f4c'];
    p.rect(x0, y0, bw, bh, wood[1]);
    const plank = Math.max(4, Math.floor(bh / 2));
    for (let y = y0; y < y0 + bh; y += plank) {
      p.rect(x0, y, bw, plank, rng.chance(0.5) ? wood[1] : mix(wood[1], wood[2], 0.4));
      p.hline(x0, y, bw, wood[3]);
      p.hline(x0, y + plank - 1, bw, wood[0]);
      for (let x = x0 + 3; x < x0 + bw - 3; x += 17) {
        p.dot(x, y + 2, wood[0]);
        p.rect(x + 1, y + 2, rng.int(2, 6), 1, mix(wood[0], wood[1], 0.5));
      }
    }
    for (let x = x0 + 6; x < x0 + bw - 4; x += 24) {
      p.rect(x, y0 + 2, 2, 2, wood[0]);
      p.dot(x, y0 + 2, mix(wood[3], '#ffffff', 0.3));
    }
  } else {
    // ---- rocha viva: planos grandes em cel shading duro ----
    const light = mix(t.body, '#ffffff', 0.2);
    const warm = mix(t.rim, t.body, 0.35);
    const mid = t.body;
    const dark = t.bodyDark;
    const deep = t.bodyDeep;
    p.rect(x0, y0, bw, bh, mid);

    // estratos horizontais (3 faixas de valor)
    const strata = [mix(mid, light, 0.16), mid, mix(mid, dark, 0.28), dark];
    let sy = y0 + 9;
    let si = 0;
    while (sy < y0 + bh) {
      const hh = Math.min(y0 + bh - sy, rng.int(11, 19));
      p.rect(x0, sy, bw, hh, strata[Math.min(3, si)]);
      sy += hh;
      si++;
    }

    // facetas: sombras duras e arestas de luz
    const chunks = Math.max(3, Math.round(bw / 22));
    for (let i = 0; i < chunks; i++) {
      const cx = x0 + rng.range(-6, bw - 6);
      const cy = y0 + 11 + rng.range(0, Math.max(1, bh - 24));
      const cw = rng.range(10, 28);
      const ch = rng.range(7, 17);
      p.poly(
        [
          [cx, cy],
          [cx + cw, cy + ch * 0.22],
          [cx + cw * 0.82, cy + ch],
          [cx - cw * 0.08, cy + ch * 0.86],
        ],
        mix(dark, deep, 0.3),
      );
      if (rng.chance(0.55)) {
        p.poly(
          [
            [cx, cy + 1],
            [cx + cw * 0.58, cy + ch * 0.16],
            [cx + cw * 0.2, cy + ch * 0.72],
          ],
          mix(mid, light, 0.3),
        );
      }
      p.line(cx, cy, cx + cw, cy + ch * 0.22, mix(mid, light, 0.45));
    }

    // rachaduras finas descendo do topo
    for (let i = 0; i < Math.max(2, Math.round(bw / 16)); i++) {
      let cx = x0 + rng.int(4, Math.max(5, bw - 4));
      let cy = y0 + rng.int(9, 15);
      const len = rng.int(4, Math.min(16, Math.max(5, bh - 14)));
      for (let k = 0; k < len; k++) {
        p.dot(cx, cy + k, t.crack);
        if (rng.chance(0.22)) cx += rng.chance(0.5) ? 1 : -1;
      }
    }

    // escurecimento em degraus para a base (sem enxame de pontinhos)
    const b1 = y0 + Math.round(bh * 0.58);
    const b2 = y0 + Math.round(bh * 0.74);
    const b3 = y0 + Math.round(bh * 0.88);
    p.rect(x0, b1, bw, y0 + bh - b1, mix(mid, dark, 0.55));
    p.rect(x0, b2, bw, y0 + bh - b2, mix(dark, deep, 0.4));
    p.rect(x0, b3, bw, y0 + bh - b3, deep);
    // transições pontilhadas curtas (assinatura pixel art)
    p.dots(x0, b1 - 4, bw, 4, mix(mid, dark, 0.55), 1, 0.5);
    p.dots(x0, b2 - 4, bw, 4, mix(dark, deep, 0.4), 1, 0.5);
    p.rect(x0, y0 + bh - 2, bw, 2, mix(deep, '#000000', 0.35));

    // ---- grama no topo: contorno irregular ----
    const crest = [];
    for (let x = 0; x < bw; x++) {
      const n = Math.sin(x * 0.21) * 1.1 + Math.sin(x * 0.07 + 1.3) * 1.4;
      crest.push(Math.max(0, Math.round(1 + n + rng.range(-0.6, 0.6))));
    }
    for (let x = 0; x < bw; x++) {
      const c = crest[x];
      const gx = x0 + x;
      p.rect(gx, y0 + c, 1, 2, t.topLight);
      p.rect(gx, y0 + c + 2, 1, 3, t.top);
      p.rect(gx, y0 + c + 5, 1, 2, t.topShadow);
      // dither da grama contra a rocha
      if ((x + (c & 1)) % 3 === 0) p.dot(gx, y0 + c + 7, t.topShadow);
    }
    // linha de luz quente na crista
    for (let x = 0; x < bw; x++) {
      if (crest[x] < 2) p.dot(x0 + x, y0 + crest[x], mix(t.topLight, '#ffffff', 0.45));
    }
    // lâminas salientes
    for (let x = x0 + 1; x < x0 + bw - 1; x++) {
      const n = rng.next();
      if (n < 0.26) {
        const bh3 = rng.int(2, 7);
        let ox = 0;
        for (let k = 0; k < bh3; k++) {
          if (rng.chance(0.2)) ox += rng.chance(0.5) ? 1 : -1;
          p.dot(x + ox, y0 + crest[x - x0] - k, k > bh3 - 3 ? t.topLight : t.top);
        }
      } else if (n < 0.3) {
        p.dot(x, y0 + crest[x - x0], t.topLight);
      }
      if (rng.chance(0.022)) {
        p.dot(x, y0 + crest[x - x0] - 1, pal.flower);
        p.dot(x, y0 + crest[x - x0] - 2, mix(pal.flower, '#ffffff', 0.55));
      }
    }
    // raízes e musgo pendurados sob a grama
    for (let i = 0; i < Math.max(2, bw / 20); i++) {
      const rx = x0 + rng.int(2, Math.max(3, bw - 2));
      const rl = rng.int(3, 10);
      let ox = 0;
      for (let k = 0; k < rl; k++) {
        p.dot(rx + ox, y0 + 9 + k, k < 2 ? t.topShadow : mix(t.topShadow, deep, 0.5));
        if (rng.chance(0.3)) ox += rng.chance(0.5) ? 1 : -1;
      }
    }
    // rim light nas laterais (luz vinda de trás)
    p.vline(x0, y0 + 9, bh - 13, mix(warm, mid, 0.45));
    p.vline(x0 + 1, y0 + 10, Math.max(2, bh - 22), mix(warm, mid, 0.75));
    p.vline(x0 + bw - 1, y0 + 6, bh - 9, mix(dark, '#000000', 0.3));
  }

  // contorno duro
  p.hline(x0, y0, bw, t.outline);
  p.vline(x0, y0, bh, t.outline);
  p.vline(x0 + bw - 1, y0, bh, t.outline);
  p.hline(x0, y0 + bh - 1, bw, t.outline);
  // silhueta irregular embaixo
  for (let x = x0; x < x0 + bw; x++) {
    const n = rng.next();
    if (n < 0.16) p.g.clearRect(x, y0 + bh - 1, 1, PAD + 1);
    else if (n > 0.84 && bh > 22) p.g.clearRect(x, y0 + bh - 2, 1, 1);
  }
  // limpa margem externa
  p.g.clearRect(0, y0 + bh + PAD, w, h);
  p.g.clearRect(0, 0, w, y0 + 1);
  p.g.clearRect(0, 0, x0, h);
  p.g.clearRect(x0 + bw, 0, w - (x0 + bw), h);
  return p.canvas;
}

/* ------------------------------------------------ moedas e brilhos ------------------------------------------------ */

export function makeCoinFrames(pal) {
  const frames = [];
  for (let f = 0; f < 6; f++) {
    const p = new Px(16, 16);
    const t = f / 6;
    const rx = Math.max(1.2, Math.abs(Math.cos(t * Math.PI)) * 5.2 + 0.8);
    const cy = 8;
    p.ellipse(8, cy, rx + 1, 6.6, '#3a1d08');
    p.ellipse(8, cy, rx, 5.8, '#d9962a');
    p.ellipse(8, cy, Math.max(0.6, rx - 1.4), 4.4, '#ffcf5c');
    if (rx > 2.4) {
      p.ellipse(8 - rx * 0.25, cy - 1.6, Math.max(0.6, rx * 0.42), 2.4, '#fff3c4');
      p.dot(8 + rx * 0.2, cy + 2.4, '#b87508');
      p.vline(8, cy - 3, 6, alpha('#fff6d8', 0.75));
    } else {
      p.vline(8, cy - 4, 9, '#d9962a');
      p.dot(8, cy - 3, '#fff3c4');
    }
    frames.push(p.canvas);
  }
  return frames;
}

export function makeGlowTexture(color = '#ffd27a', soft = 0.42) {
  const p = new Px(64, 64);
  const g = p.g;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, alpha(color, 1));
  grd.addColorStop(soft, alpha(color, 0.45));
  grd.addColorStop(1, alpha(color, 0));
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return p.canvas;
}

export function makeRingTexture(color = '#ffe6b0') {
  const p = new Px(64, 64);
  p.ring(32, 32, 28, 5, alpha(color, 0.95));
  p.ring(32, 32, 23, 2, alpha(color, 0.45));
  return p.canvas;
}

export function makeDotTexture(color = '#ffffff') {
  const p = new Px(8, 8);
  p.disc(4, 4, 3, alpha(color, 1));
  p.disc(4, 4, 2, '#ffffff');
  return p.canvas;
}

export function makeShadowTexture() {
  const p = new Px(48, 16);
  const g = p.g;
  const grd = g.createRadialGradient(24, 8, 1, 24, 8, 23);
  grd.addColorStop(0, 'rgba(10,3,18,0.72)');
  grd.addColorStop(0.6, 'rgba(10,3,18,0.32)');
  grd.addColorStop(1, 'rgba(10,3,18,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 48, 16);
  return p.canvas;
}

export function makePetalTexture(color) {
  const p = new Px(8, 8);
  p.ellipse(4, 4, 3, 2, color);
  p.dot(3, 3, mix(color, '#ffffff', 0.5));
  return p.canvas;
}

export function makeSparkTexture(color) {
  const p = new Px(8, 8);
  p.hline(0, 4, 8, alpha(color, 0.85));
  p.vline(4, 0, 8, alpha(color, 0.85));
  p.disc(4, 4, 2, '#ffffff');
  return p.canvas;
}

export function makeVineTexture(wTiles, hTiles, pal) {
  const w = Math.max(10, Math.round(wTiles * TILE));
  const h = Math.max(16, Math.round(hTiles * TILE));
  const p = new Px(w, h);
  const leaf = pal.foliage;
  const trunk = pal.trunk;
  const cx = Math.round(w / 2);
  for (let y = 0; y < h; y++) {
    const sway = Math.round(Math.sin(y * 0.16) * 1.7);
    p.rect(cx + sway, y, 2, 1, trunk[1]);
    p.dot(cx + sway, y, trunk[2]);
    p.dot(cx + sway + 2, y, trunk[0]);
  }
  for (let y = 4; y < h; y += 6) {
    const sway = Math.round(Math.sin(y * 0.16) * 1.7);
    const dir = ((y / 6) | 0) % 2 === 0 ? -1 : 1;
    const lx = cx + sway + dir * 3;
    p.ellipse(lx, y, 4, 2.4, leaf[0]);
    p.ellipse(lx + dir * 0.6, y - 0.6, 3.2, 1.8, leaf[1]);
    p.ellipse(lx + dir * 0.8, y - 1.4, 1.8, 1.1, leaf[2]);
    p.dot(lx + dir * 3, y - 2, mix(leaf[3] || leaf[2], '#ffffff', 0.3));
    // gavinha
    if (y % 12 === 4) {
      for (let k = 0; k < 4; k++) p.dot(cx + sway + dir * (5 + k), y - 3 + k, trunk[1]);
    }
  }
  for (let y = 2; y < h; y += 5) p.dot(cx + Math.round(Math.sin(y * 0.4) * 1.5) + 1, y, alpha('#ffffff', 0.22));
  return p.canvas;
}

/* ------------------------------------------------ perigos ------------------------------------------------ */

export function makeSpikeTexture(lenPx, pal, dir = 1) {
  const hz = pal.hazard;
  const w = Math.max(8, Math.round(lenPx));
  const h = 14;
  const p = new Px(w, h);
  const step = 8;
  for (let x = 0; x < w; x += step) {
    const half = step / 2;
    for (let i = 0; i < half + 1; i++) {
      const yTop = dir > 0 ? 1 + i : h - 2 - i;
      const yBot = dir > 0 ? h - 2 - i : 1 + i;
      p.rect(x + i, yTop, 1, Math.max(1, yBot - yTop), hz.base);
      p.rect(x + step - 1 - i, yTop, 1, Math.max(1, yBot - yTop), hz.dark);
      p.dot(x + i, yTop, hz.light);
    }
    p.vline(x + half, dir > 0 ? 1 : h - 2, 5, hz.light);
  }
  // base
  const by = dir > 0 ? h - 3 : 0;
  p.rect(0, by, w, 3, hz.dark);
  p.hline(0, dir > 0 ? by : by + 2, w, hz.base);
  p.speckle({ next: Math.random }, 0, 0, w, h, [hz.light, hz.dark], Math.floor(w / 6));
  return p.canvas;
}

export function makeSawTexture(r, pal) {
  const size = r * 2;
  const p = new Px(size, size);
  const hz = pal.hazard;
  const teeth = 10;
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2;
    const a2 = a + (Math.PI / teeth) * 0.9;
    p.poly(
      [
        [r + Math.cos(a) * r * 0.98, r + Math.sin(a) * r * 0.98],
        [r + Math.cos(a2) * r * 0.62, r + Math.sin(a2) * r * 0.62],
        [r + Math.cos(a + 0.1) * r * 0.55, r + Math.sin(a + 0.1) * r * 0.55],
      ],
      hz.base,
    );
  }
  p.disc(r, r, r * 0.62, hz.metal);
  p.disc(r, r, r * 0.5, hz.base);
  p.disc(r - r * 0.16, r - r * 0.16, r * 0.36, hz.light);
  p.disc(r, r, r * 0.18, hz.dark);
  p.disc(r, r, r * 0.08, alpha(hz.glow, 0.9));
  p.ring(r, r, r * 0.6, 1, hz.dark);
  return p.canvas;
}

/* ------------------------------------------------ mecanismos ------------------------------------------------ */

export function makeCrankTexture(pal, active) {
  const p = new Px(36, 36);
  const m = pal.metal;
  const c = 18;
  p.disc(c, c, 15, m.dark);
  p.disc(c, c, 14, m.base);
  p.ring(c, c, 13, 2, mix(m.light, m.base, 0.35));
  p.disc(c, c, 6, m.dark);
  p.disc(c, c, 4.5, active ? pal.accent : m.light);
  // raios
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    p.line(c, c, c + Math.cos(a) * 11, c + Math.sin(a) * 11, m.dark);
  }
  // manivela
  p.line(c, c, c + 10, c - 8, m.light);
  p.disc(c + 11, c - 9, 3.4, pal.accent);
  p.disc(c + 11, c - 9, 2, mix(pal.accent, '#ffffff', 0.6));
  p.ring(c, c, 14, 1, m.dark);
  if (active) {
    p.ring(c, c, 16, 1, alpha(pal.accent, 0.55));
  }
  return p.canvas;
}

export function makeGateTexture(wTiles, hTiles, pal, openT = 0) {
  const w = Math.max(10, Math.round(wTiles * TILE));
  const h = Math.round(hTiles * TILE);
  const p = new Px(w, h);
  const m = pal.metal;
  const iron = mix(m.dark, '#000000', 0.25);
  const ironLight = mix(m.light, pal.accent, 0.25);
  p.rect(0, 0, w, h, iron);
  // moldura lateral pesada
  for (const bx of [0, w - 4]) {
    p.rect(bx, 0, 4, h, m.base);
    p.vline(bx + 1, 2, h - 4, m.light);
    p.vline(bx + 3, 2, h - 4, mix(iron, '#000000', 0.3));
  }
  // barras verticais
  const bars = Math.max(1, Math.floor((w - 8) / 5));
  for (let i = 0; i < bars; i++) {
    const x = 4 + i * ((w - 8) / bars) + 1;
    p.rect(x, 3, 3, h - 6, m.base);
    p.vline(x, 3, h - 6, m.light);
    p.vline(x + 2, 3, h - 6, iron);
  }
  // travessas horizontais
  for (let y = 8; y < h - 8; y += 22) {
    p.rect(2, y, w - 4, 4, m.dark);
    p.hline(2, y, w - 4, mix(m.light, m.base, 0.45));
    p.hline(2, y + 3, w - 4, mix(iron, '#000000', 0.35));
    for (let x = 5; x < w - 4; x += 6) p.dot(x, y + 1, m.light);
  }
  // painel de runas que acende
  const runeY = Math.floor(h * 0.34);
  const lit = openT > 0.05;
  p.rect(4, runeY, w - 8, 12, lit ? mix(pal.accent, '#000000', 0.45) : mix(iron, '#000000', 0.35));
  p.outlineRect(4, runeY, w - 8, 12, iron);
  const cx = Math.floor(w / 2);
  const runeCol = lit ? mix(pal.accent, '#ffffff', 0.35 + openT * 0.4) : mix(m.dark, '#000000', 0.2);
  p.rect(cx - 3, runeY + 3, 6, 6, runeCol);
  p.dot(cx, runeY + 6, lit ? '#ffffff' : mix(iron, '#000000', 0.5));
  p.rect(cx - 5, runeY + 9, 10, 1, runeCol);
  if (lit) {
    p.disc(cx, runeY + 6, 9, alpha(pal.accent, 0.18));
    p.disc(cx, runeY + 6, 5, alpha(pal.accent, 0.25));
  }
  // espinhos no topo
  for (let x = 2; x < w - 2; x += 6) {
    p.poly([[x, 1], [x + 3, 1], [x + 1.5, -4]], m.light);
  }
  p.outlineRect(0, 0, w, h, '#0f0813');
  return p.canvas;
}

export function makeCrateTexture(pal) {
  const p = new Px(20, 20);
  const wood = ['#3d2210', '#6b4222', '#8f5c2e', '#b8863f'];
  p.rect(1, 1, 18, 18, wood[2]);
  // madeira: tábuas
  for (let y = 3; y < 18; y += 5) {
    p.rect(2, y, 16, 4, y % 10 === 3 ? wood[2] : wood[3]);
    p.hline(2, y + 3, 16, wood[1]);
    p.dot(6 + (y % 7), y + 1, wood[1]);
  }
  // moldura
  p.rect(1, 1, 18, 3, wood[3]);
  p.rect(1, 16, 18, 3, wood[1]);
  p.rect(1, 1, 3, 18, wood[3]);
  p.rect(16, 1, 3, 18, wood[1]);
  // braço diagonal
  p.line(4, 4, 16, 16, wood[1]);
  p.line(5, 4, 16, 15, wood[3]);
  p.line(16, 4, 4, 16, wood[1]);
  // cantoneiras de metal
  for (const [x, y] of [[1, 1], [16, 1], [1, 16], [16, 16]]) {
    p.rect(x, y, 3, 3, pal.metal.base);
    p.dot(x + 1, y + 1, pal.metal.light);
  }
  p.outlineRect(1, 1, 18, 18, '#1a0d06');
  p.hline(2, 2, 16, mix(wood[3], '#ffffff', 0.35));
  return p.canvas;
}

export function makeLanternTexture(pal) {
  const p = new Px(16, 24);
  p.vline(8, 0, 4, pal.metal.dark);
  p.rect(4, 4, 8, 2, pal.metal.base);
  p.rect(3, 6, 10, 12, pal.metal.dark);
  p.rect(4, 7, 8, 10, mix(pal.lantern, '#ffffff', 0.25));
  p.rect(5, 8, 6, 8, pal.lantern);
  p.rect(6, 9, 4, 6, mix(pal.lantern, '#ffffff', 0.55));
  p.rect(4, 18, 8, 2, pal.metal.base);
  p.vline(8, 20, 2, pal.metal.dark);
  p.dot(5, 7, alpha('#ffffff', 0.6));
  return p.canvas;
}

/* ------------------------------------------------ inimigos ------------------------------------------------ */

export function makeLivingBlock(pal, frame = 0) {
  const p = new Px(34, 34);
  const hz = pal.hazard;
  const body = mix(pal.terrain.body, hz.dark, 0.22);
  const light = mix(body, '#ffffff', 0.32);
  const dark = mix(pal.terrain.bodyDeep, '#000000', 0.25);
  const spike = mix(hz.base, '#ffffff', 0.12);
  const spikeDark = mix(hz.dark, '#000000', 0.15);
  // espinhos laterais grandes
  for (let i = 0; i < 3; i++) {
    const y = 9 + i * 8;
    p.poly([[2, y], [9, y - 5], [9, y + 5]], spikeDark);
    p.poly([[3, y], [9, y - 4], [9, y]], spike);
    p.dot(4, y, mix(spike, '#ffffff', 0.5));
    p.poly([[32, y], [25, y - 5], [25, y + 5]], spikeDark);
    p.poly([[31, y], [25, y - 4], [25, y]], spike);
  }
  // corpo com facetas
  p.rect(6, 6, 22, 23, body);
  p.rect(6, 6, 22, 3, light);
  p.rect(6, 6, 3, 23, mix(light, body, 0.5));
  p.rect(6, 26, 22, 3, dark);
  p.poly([[24, 9], [28, 9], [28, 26], [22, 26]], mix(body, dark, 0.4));
  p.outlineRect(6, 6, 22, 23, pal.terrain.outline);
  // placas de pedra
  p.hline(8, 17, 18, mix(dark, body, 0.4));
  p.dot(12, 12, dark);
  p.dot(20, 22, dark);
  // olhos
  const ey = 13 + (frame ? 1 : 0);
  p.rect(9, ey - 1, 8, 8, mix('#ffd9a0', dark, 0.25));
  p.rect(19, ey - 1, 8, 8, mix('#ffd9a0', dark, 0.25));
  p.rect(10, ey, 6, 6, '#ffe9a8');
  p.rect(20, ey, 6, 6, '#ffe9a8');
  p.rect(12, ey + 1, 3, 4, '#2a0a12');
  p.rect(22, ey + 1, 3, 4, '#2a0a12');
  p.dot(12, ey + 1, '#ffffff');
  p.dot(22, ey + 1, '#ffffff');
  // sobrancelhas raivosas
  p.line(9, ey - 3, 15, ey - 1, '#2a0a12');
  p.line(19, ey - 1, 25, ey - 3, '#2a0a12');
  p.line(9, ey - 4, 15, ey - 2, mix('#2a0a12', body, 0.4));
  // boca com dentes
  p.rect(12, 23, 10, 4, '#1d060d');
  for (let i = 0; i < 4; i++) p.rect(13 + i * 2, 23, 1, 2, '#f2e2c0');
  return p.canvas;
}

export function makeFlyer(pal, frame = 0) {
  const p = new Px(26, 26);
  const hz = pal.hazard;
  const body = mix(pal.metal.base, pal.accent2, 0.3);
  const bodyLight = mix(body, '#ffffff', 0.35);
  const dark = mix(pal.metal.dark, '#000000', 0.2);
  const spike = mix(hz.base, '#ffffff', 0.2);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + frame * 0.35;
    const tip = 12.5;
    p.poly(
      [
        [13 + Math.cos(a) * tip, 13 + Math.sin(a) * tip],
        [13 + Math.cos(a + 0.42) * 6, 13 + Math.sin(a + 0.42) * 6],
        [13 + Math.cos(a - 0.42) * 6, 13 + Math.sin(a - 0.42) * 6],
      ],
      dark,
    );
    p.poly(
      [
        [13 + Math.cos(a) * (tip - 1), 13 + Math.sin(a) * (tip - 1)],
        [13 + Math.cos(a + 0.22) * 6.5, 13 + Math.sin(a + 0.22) * 6.5],
        [13 + Math.cos(a - 0.1) * 6.5, 13 + Math.sin(a - 0.1) * 6.5],
      ],
      spike,
    );
  }
  p.disc(13, 13, 7.6, dark);
  p.disc(13, 13, 6.8, body);
  p.ellipse(11.4, 11.2, 4.4, 3.4, bodyLight);
  p.disc(13, 13, 4.2, '#1a0812');
  p.disc(13.6, 12.6, 2.4, mix(pal.accent, '#ffffff', 0.35));
  p.dot(12.6, 11.6, '#ffffff');
  p.dot(14.6, 14, alpha(pal.accent, 0.8));
  if (frame) p.ring(13, 13, 10.5, 1, alpha(pal.accent, 0.35));
  return p.canvas;
}

export function makeBoss(pal, frame = 0) {
  const s = 72;
  const p = new Px(s, s);
  const hz = pal.hazard;
  const body = mix(pal.terrain.body, '#2a0a1e', 0.4);
  const light = mix(body, pal.accent, 0.4);
  const mid = mix(body, '#ffffff', 0.12);
  const dark = mix(body, '#000000', 0.45);
  const spike = mix(hz.base, '#ffffff', 0.1);
  const spikeDark = mix(hz.dark, '#000000', 0.2);
  // coroa de espinhos
  for (let i = 0; i < 6; i++) {
    const x = 8 + i * 11;
    const len = i === 2 || i === 3 ? 22 : 15;
    p.poly([[x, 20], [x + 5, 20 - len], [x + 10, 20]], spikeDark);
    p.poly([[x + 1, 19], [x + 5, 20 - len + 2], [x + 6, 19]], spike);
    p.line(x + 4, 19, x + 5.5, 20 - len + 3, mix(spike, '#ffffff', 0.6));
  }
  // corpo em facetas
  p.rect(7, 19, 58, 44, body);
  p.rect(7, 19, 58, 4, mid);
  p.poly([[65, 19], [65, 63], [48, 63]], mix(body, dark, 0.5));
  p.rect(7, 58, 58, 5, dark);
  p.outlineRect(7, 19, 58, 44, '#0e040a');
  // placas
  p.hline(9, 30, 54, mix(dark, body, 0.35));
  p.hline(9, 46, 54, mix(dark, body, 0.35));
  p.rect(14, 34, 10, 6, mix(body, light, 0.25));
  p.rect(48, 34, 10, 6, mix(body, light, 0.2));
  // espinhos laterais
  for (let i = 0; i < 4; i++) {
    const y = 24 + i * 10;
    p.poly([[7, y], [1, y - 5], [1, y + 5]], spikeDark);
    p.poly([[8, y], [2, y - 3], [2, y + 2]], spike);
    p.poly([[65, y], [71, y - 5], [71, y + 5]], spikeDark);
    p.poly([[64, y], [70, y - 3], [70, y + 2]], spike);
  }
  // núcleo pulsante
  const pr = 9 + Math.sin(frame * 0.55) * 1.6;
  p.disc(36, 39, pr + 5, alpha(pal.accent, 0.3));
  p.disc(36, 39, pr + 2, alpha(pal.accent, 0.5));
  p.disc(36, 39, pr, mix(pal.accent, '#ffffff', 0.2));
  p.disc(36, 39, pr * 0.6, '#fff2f8');
  p.disc(34, 37, pr * 0.3, alpha('#ffffff', 0.9));
  // olhos
  p.rect(15, 26, 14, 10, '#ffd9a0');
  p.rect(43, 26, 14, 10, '#ffd9a0');
  p.rect(16, 27, 12, 8, '#ffe9a8');
  p.rect(44, 27, 12, 8, '#ffe9a8');
  p.rect(20, 29, 6, 6, '#30060f');
  p.rect(46, 29, 6, 6, '#30060f');
  p.dot(21, 30, '#ffffff');
  p.dot(47, 30, '#ffffff');
  p.line(14, 23, 29, 25, '#30060f');
  p.line(43, 25, 58, 23, '#30060f');
  p.line(14, 22, 29, 24, dark);
  // boca
  p.rect(22, 52, 28, 7, '#1a020a');
  for (let i = 0; i < 7; i++) {
    p.poly([[23 + i * 4, 52], [25 + i * 4, 48], [27 + i * 4, 52]], '#f5e6c0');
    p.poly([[23 + i * 4, 59], [25 + i * 4, 63], [27 + i * 4, 59]], '#e8d5a8');
  }
  return p.canvas;
}

/* ------------------------------------------------ portal ------------------------------------------------ */

export function makePortal(pal, frame = 0) {
  const w = 56;
  const h = 76;
  const p = new Px(w, h);
  const m = pal.metal;
  // moldura
  p.rect(6, 10, w - 12, h - 14, m.dark);
  p.rect(9, 7, w - 18, 8, m.base);
  p.rect(9, 7, w - 18, 2, m.light);
  p.rect(6, 10, 6, h - 16, m.base);
  p.rect(w - 12, 10, 6, h - 16, m.base);
  p.outlineRect(6, 10, w - 12, h - 14, '#0e0716');
  // vórtice
  const cx = w / 2;
  const cy = h / 2 + 4;
  p.ellipse(cx, cy, 17, 26, alpha(pal.accent2, 0.22));
  for (let i = 0; i < 5; i++) {
    const r = 15 - i * 3;
    const a = frame * 0.7 + i * 0.9;
    p.ellipse(cx + Math.cos(a) * 2, cy + Math.sin(a) * 3, r, r * 1.4, alpha(i % 2 ? pal.accent : pal.accent2, 0.35 + i * 0.1));
  }
  p.ellipse(cx, cy, 7, 12, alpha('#ffffff', 0.8));
  p.ellipse(cx, cy, 3.5, 7, '#ffffff');
  // runas
  for (let i = 0; i < 4; i++) {
    const y = 18 + i * 14;
    p.rect(2, y, 3, 4, pal.accent);
    p.rect(w - 5, y, 3, 4, pal.accent);
  }
  return p.canvas;
}

/* ------------------------------------------------ olhos da bola ------------------------------------------------ */

function drawEyeBase(p, cx, cy, rx, ry, irisShift = 0) {
  p.ellipse(cx, cy, rx + 1, ry + 1, '#1a0610');
  p.ellipse(cx, cy, rx, ry, '#fdf6ff');
  p.ellipse(cx, cy, rx * 0.9, ry * 0.9, '#f0dcff');
  p.ellipse(cx + irisShift, cy + 0.5, rx * 0.55, ry * 0.72, '#2b1038');
  p.ellipse(cx + irisShift, cy + 0.8, rx * 0.4, ry * 0.55, '#4a1a52');
  p.ellipse(cx + irisShift - rx * 0.18, cy - ry * 0.3, rx * 0.2, ry * 0.22, '#ffffff');
  p.dot(cx + irisShift + rx * 0.28, cy + ry * 0.35, alpha('#ffffff', 0.7));
}

export function makeEyeSet() {
  const W = 42;
  const H = 26;
  const set = {};
  const mk = (fn) => {
    const p = new Px(W, H);
    fn(p);
    return p.canvas;
  };

  set.normal = mk((p) => {
    drawEyeBase(p, 13, 12, 6.5, 7.5, 0);
    drawEyeBase(p, 29, 12, 6.5, 7.5, 0);
    p.rect(19, 22, 4, 1, alpha('#1a0610', 0.5));
  });

  set.blink = mk((p) => {
    p.rect(7, 12, 12, 2, '#1a0610');
    p.rect(23, 12, 12, 2, '#1a0610');
    p.rect(8, 13, 10, 1, alpha('#f0dcff', 0.6));
    p.rect(24, 13, 10, 1, alpha('#f0dcff', 0.6));
  });

  set.happy = mk((p) => {
    // olhos fechados em arco ^ ^
    for (let i = 0; i < 6; i++) {
      p.dot(8 + i, 14 - Math.round(Math.sin((i / 5) * Math.PI) * 5), '#1a0610');
      p.dot(24 + i, 14 - Math.round(Math.sin((i / 5) * Math.PI) * 5), '#1a0610');
    }
    p.rect(16, 20, 10, 2, '#1a0610');
    p.rect(17, 20, 3, 1, '#ff9ab0');
    p.rect(23, 20, 2, 1, '#ff9ab0');
  });

  set.hurt = mk((p) => {
    p.line(7, 9, 17, 16, '#1a0610');
    p.line(7, 16, 17, 9, '#1a0610');
    p.line(24, 9, 34, 16, '#1a0610');
    p.line(24, 16, 34, 9, '#1a0610');
    p.rect(17, 21, 8, 3, '#1a0610');
  });

  set.shock = mk((p) => {
    p.ellipse(13, 13, 4, 5, '#1a0610');
    p.ellipse(29, 13, 4, 5, '#1a0610');
    p.dot(12, 11, '#ffffff');
    p.dot(28, 11, '#ffffff');
    p.ellipse(21, 21, 3, 3, '#1a0610');
  });

  set.focus = mk((p) => {
    drawEyeBase(p, 13, 13, 6, 6.5, 0);
    drawEyeBase(p, 29, 13, 6, 6.5, 0);
    p.line(6, 5, 18, 8, '#1a0610');
    p.line(24, 8, 36, 5, '#1a0610');
    p.rect(16, 22, 10, 2, '#1a0610');
    p.dot(17, 22, '#ffffff');
    p.dot(24, 22, '#ffffff');
  });

  set.wink = mk((p) => {
    drawEyeBase(p, 13, 12, 6.5, 7.5, 0);
    p.rect(23, 12, 12, 2, '#1a0610');
    p.rect(24, 13, 10, 1, alpha('#f0dcff', 0.6));
    p.rect(16, 21, 8, 2, '#1a0610');
    p.rect(17, 21, 2, 1, '#ff9ab0');
  });

  set.dead = mk((p) => {
    p.line(7, 8, 17, 16, '#1a0610');
    p.line(7, 16, 17, 8, '#1a0610');
    p.line(24, 8, 34, 16, '#1a0610');
    p.line(24, 16, 34, 8, '#1a0610');
    p.rect(16, 21, 10, 2, '#1a0610');
  });

  // --- expressões extras do diretor de reações (fallback em pixel art) ---
  // determinada (carga cheia): sobrancelha baixa, olho apertado
  set.determined = mk((p) => {
    drawEyeBase(p, 13, 13, 6, 6, 0);
    drawEyeBase(p, 29, 13, 6, 6, 0);
    p.line(6, 6, 18, 9, '#1a0610');
    p.line(24, 9, 36, 6, '#1a0610');
    p.rect(7, 5, 11, 1, '#1a0610');
    p.rect(24, 5, 11, 1, '#1a0610');
    p.rect(16, 22, 10, 2, '#1a0610');
  });

  // debochada (acertou): pálpebra baixa e boca de canto
  set.smug = mk((p) => {
    p.rect(7, 13, 12, 2, '#1a0610');
    p.rect(23, 13, 12, 2, '#1a0610');
    p.rect(8, 14, 10, 4, '#fdf6ff');
    p.rect(24, 14, 10, 4, '#fdf6ff');
    p.ellipse(13, 16, 2.4, 2.2, '#3a1250');
    p.ellipse(29, 16, 2.4, 2.2, '#3a1250');
    p.line(15, 22, 27, 20, '#1a0610');
  });

  // gargalhada (combo de moedas): olhos fechados + boca aberta
  set.grin = mk((p) => {
    for (let i = 0; i < 6; i++) {
      p.dot(8 + i, 15 - Math.round(Math.sin((i / 5) * Math.PI) * 6), '#1a0610');
      p.dot(24 + i, 15 - Math.round(Math.sin((i / 5) * Math.PI) * 6), '#1a0610');
    }
    p.ellipse(21, 21, 5, 3, '#1a0610');
    p.ellipse(21, 22, 3.4, 1.6, '#ff9ab0');
  });

  // nervosa (vida baixa): olhos arregalados + gota de suor + sobrancelha preocupada
  // tonta (atordoada): espirais nos olhos
  set.dizzy = mk((p) => {
    for (const cx of [13, 29]) {
      p.ellipse(cx, 12, 7, 7.4, '#fdf6ff');
      for (let a = 0; a < 12; a++) {
        const r = 5.6 - a * 0.42;
        const ang = a * 0.9;
        p.dot(cx + Math.cos(ang) * r, 12 + Math.sin(ang) * r, '#1a0610');
      }
      p.ellipse(cx + 0.4, 12, 1.1, 1.1, '#1a0610');
    }
    p.rect(18, 21, 6, 1, alpha('#1a0610', 0.7));
  });

  set.nervous = mk((p) => {
    drawEyeBase(p, 13, 13, 5.6, 6.6, 1);
    drawEyeBase(p, 29, 13, 5.6, 6.6, 1);
    p.line(6, 7, 17, 4, '#1a0610');
    p.line(25, 4, 36, 7, '#1a0610');
    p.rect(36, 6, 1, 3, '#8fd8ff');
    p.dot(36, 9, '#8fd8ff');
    p.rect(18, 21, 6, 1, alpha('#1a0610', 0.7));
  });

  return set;
}

/* ------------------------------------------------ texturas prontas ------------------------------------------------ */

export function textureFrom(canvas, opts) {
  return toTexture(canvas, opts);
}

/* ------------------------------------------------ decoração ------------------------------------------------ */

export function makeDecor(kind, pal) {
  const m = pal.metal;
  if (kind === 'lantern') {
    const p = new Px(14, 44);
    // poste
    p.rect(6, 8, 3, 36, m.dark);
    p.vline(6, 8, 36, m.light);
    p.rect(5, 42, 5, 2, m.base);
    // braço
    p.rect(6, 9, 8, 2, m.base);
    p.rect(12, 10, 2, 5, m.dark);
    // lanterna
    p.rect(9, 14, 8, 11, m.dark);
    p.rect(10, 15, 6, 9, pal.lantern);
    p.rect(11, 16, 4, 7, mix(pal.lantern, '#ffffff', 0.55));
    p.rect(9, 25, 8, 2, m.base);
    p.dot(12, 13, m.light);
    p.disc(13, 19, 9, alpha(pal.lantern, 0.09));
    p.disc(13, 19, 5, alpha(pal.lantern, 0.16));
    return { canvas: p.canvas, w: 14 / TILE, h: 44 / TILE, anchor: 'bottom' };
  }
  if (kind === 'torii') {
    const p = new Px(76, 68);
    const red = mix(pal.hazard.glow, '#7a2a20', 0.55);
    const redDark = shade(red, -0.45);
    const redLight = mix(red, '#ffffff', 0.3);
    p.rect(12, 22, 9, 46, redDark);
    p.rect(14, 22, 5, 46, red);
    p.rect(14, 22, 2, 46, redLight);
    p.rect(55, 22, 9, 46, redDark);
    p.rect(57, 22, 5, 46, red);
    p.rect(57, 22, 2, 46, redLight);
    p.rect(4, 14, 68, 7, redDark);
    p.rect(6, 15, 64, 3, red);
    p.rect(2, 9, 72, 5, redDark);
    p.rect(4, 10, 68, 2, redLight);
    p.rect(8, 21, 60, 3, redDark);
    p.rect(10, 22, 56, 1, red);
    p.rect(18, 2, 40, 8, redDark);
    p.rect(20, 3, 36, 3, red);
    p.outlineRect(2, 9, 72, 5, '#160a10');
    for (let i = 0; i < 6; i++) p.dot(8 + i * 12, 24 + (i % 2), alpha(pal.accent, 0.5));
    return { canvas: p.canvas, w: 76 / TILE, h: 68 / TILE, anchor: 'bottom' };
  }
  if (kind === 'mushroom') {
    const p = new Px(18, 18);
    const cap = mix(pal.hazard.glow, pal.accent2, 0.4);
    p.rect(7, 10, 4, 8, '#e8dcc8');
    p.rect(7, 10, 1, 8, '#ffffff');
    p.ellipse(9, 9, 8, 5.5, shade(cap, -0.35));
    p.ellipse(9, 8, 7, 4.5, cap);
    p.ellipse(7, 6.5, 3.5, 2, mix(cap, '#ffffff', 0.45));
    p.dot(5, 8, '#fff6e0');
    p.dot(11, 9, '#fff6e0');
    p.dot(13, 7, '#fff6e0');
    return { canvas: p.canvas, w: 18 / TILE, h: 18 / TILE, anchor: 'bottom' };
  }
  if (kind === 'flower') {
    const p = new Px(12, 14);
    const c = pal.flower;
    p.vline(6, 6, 8, pal.terrain.topShadow);
    p.dot(5, 10, pal.terrain.top);
    p.ellipse(6, 4, 4.5, 3.5, shade(c, -0.3));
    p.ellipse(6, 3.4, 3.6, 2.8, c);
    p.ellipse(5, 2.6, 1.8, 1.4, mix(c, '#ffffff', 0.55));
    p.dot(8, 4, mix(c, '#ffffff', 0.3));
    return { canvas: p.canvas, w: 12 / TILE, h: 14 / TILE, anchor: 'bottom' };
  }
  if (kind === 'sign') {
    const p = new Px(22, 30);
    const wood = ['#5a3a20', '#7a5230', '#9a6b3e'];
    p.rect(9, 8, 4, 22, wood[1]);
    p.rect(2, 4, 18, 12, wood[0]);
    p.rect(3, 5, 16, 10, wood[1]);
    p.rect(3, 5, 16, 2, wood[2]);
    p.poly([[11, 8], [16, 11], [11, 14]], pal.accent);
    p.outlineRect(2, 4, 18, 12, '#22120a');
    return { canvas: p.canvas, w: 22 / TILE, h: 30 / TILE, anchor: 'bottom' };
  }
  // crystal
  const p = new Px(16, 28);
  const c = pal.accent2;
  p.poly([[8, 1], [13, 12], [10, 26], [4, 26], [2, 12]], shade(c, -0.35));
  p.poly([[8, 1], [11, 12], [8, 25], [5, 12]], c);
  p.line(8, 2, 8, 24, mix(c, '#ffffff', 0.5));
  p.poly([[8, 1], [13, 12], [10, 26], [8, 26], [11, 12]], alpha('#ffffff', 0.2));
  p.disc(8, 14, 10, alpha(c, 0.12));
  return { canvas: p.canvas, w: 16 / TILE, h: 28 / TILE, anchor: 'bottom' };
}
