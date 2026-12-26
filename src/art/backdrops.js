// Cenários 2D em camadas com profundidade falsa.
// Regras de ouro usadas aqui:
//  1. hierarquia de valor: céu claro no horizonte → serras médias → floresta escura →
//     troncos quase pretos → primeiro plano preto;
//  2. perspectiva aérea: tudo que está longe é dessaturado e puxado para a cor da névoa;
//  3. cel shading duro: 3 tons chapados + 1 rim light, dithering só nas transições;
//  4. silhuetas escalonadas (linha de árvores no cume, penhascos, lanternas).
import { Px, mix, shade, alpha } from './pixel.js';

const TAU = Math.PI * 2;

function wrapX(x, W) {
  return [x - W, x, x + W];
}

// faixa de névoa por linhas de dither (barato e com cara de pixel art)
function fogBand(p, y0, y1, color, maxDensity = 0.55) {
  const rows = Math.max(1, Math.round(y1 - y0));
  for (let i = 0; i < rows; i++) {
    const t = i / rows;
    const density = maxDensity * (t * t);
    if (density < 0.03) continue;
    const y = Math.round(y0 + i);
    p.g.globalAlpha = 0.7;
    p.g.fillStyle = color;
    for (let x = 0; x < p.w; x += 2) {
      const bx = (x / 2) % 4;
      const b = ((bx * 5 + (y % 4) * 7) % 16) / 16;
      if (b < density) p.g.fillRect(x, y, 2, 1);
    }
    p.g.globalAlpha = 1;
  }
}

// ---- blobs com cel shading de 3 tons (base do capim/folhagem) ----
function celBlob(p, x, y, rx, ry, cols, opts = {}) {
  p.ellipse(x, y, rx, ry, cols[0]);
  p.ellipse(x - rx * 0.04, y - ry * 0.16, rx * 0.94, ry * 0.9, cols[1]);
  p.ellipse(x - rx * 0.2, y - ry * 0.4, rx * 0.62, ry * 0.5, cols[2]);
  if (cols[3]) p.ellipse(x - rx * 0.34, y - ry * 0.56, rx * 0.28, ry * 0.22, cols[3]);
  if (opts.dither) {
    p.dots(x - rx, y + ry * 0.42, rx * 2, ry * 0.55, cols[0], 1, 0.35);
  }
}

// folhinha pontuda (quebra a silhueta de elipse)
function leafTip(p, x, y, len, ang, col) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const tx = x + c * len;
  const ty = y + s * len;
  const w = Math.max(1.2, len * 0.42);
  p.poly([[x - s * w, y + c * w], [tx, ty], [x + s * w, y - c * w]], col);
}

// massa de folhas: 3 tons em cel + silhueta recortada por folhinhas
function leafMass(p, x, y, rx, ry, cols, rng, opts = {}) {
  const body = opts.body || cols[1];
  const light = opts.light || cols[2];
  const rim = opts.rim || cols[3] || null;
  p.ellipse(x, y, rx, ry, cols[0]);
  p.ellipse(x - rx * 0.32, y + ry * 0.16, rx * 0.72, ry * 0.78, cols[0]);
  p.ellipse(x - rx * 0.06, y - ry * 0.1, rx * 0.9, ry * 0.86, body);
  p.ellipse(x - rx * 0.24, y - ry * 0.34, rx * 0.58, ry * 0.5, light);
  if (rim) p.ellipse(x - rx * 0.36, y - ry * 0.52, rx * 0.3, ry * 0.24, rim);
  // silhueta recortada
  const n = Math.max(6, Math.round((rx + ry) * 0.75));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rng.range(-0.14, 0.14);
    const lx = x + Math.cos(a) * rx * rng.range(0.82, 0.98);
    const ly = y + Math.sin(a) * ry * rng.range(0.82, 0.98);
    const len = rng.range(2.2, Math.max(3, (rx + ry) * 0.14));
    const upper = Math.sin(a) < -0.1;
    leafTip(p, lx, ly, len, a, upper ? light : body);
  }
  // sombra dura na base (cel shading) — só em massas grandes
  if (rx > 11) p.dots(x - rx * 0.9, y + ry * 0.44, rx * 1.8, ry * 0.46, cols[0], 1, 0.24);
  // brilho pontual
  if (rng.chance(0.6)) p.dot(x - rx * 0.4, y - ry * 0.55, mix(light, '#ffffff', 0.35));
}
function treeTrunk(p, x, baseY, height, width, cols, rng, lean = 0) {
  for (let y = 0; y < height; y++) {
    const t = y / height;
    const sway = Math.sin(t * 1.7 + lean) * width * 1.1 * t;
    const w = Math.max(2, width * (1 - t * 0.62));
    const px = x + sway - w / 2;
    p.rect(px, baseY - y, w, 1, cols[1]);
    p.rect(px, baseY - y, Math.max(1, w * 0.28), 1, cols[2]);
    p.rect(px + w - Math.max(1, w * 0.22), baseY - y, Math.max(1, w * 0.22), 1, cols[0]);
    if (rng.chance(0.08)) p.rect(px + w * 0.4, baseY - y, 1, 1, cols[0]);
  }
  // raízes
  p.rect(x - width, baseY - 1, width * 2, 2, cols[0]);
  p.rect(x - width * 1.4, baseY, width * 0.9, 2, cols[0]);
  p.rect(x + width * 0.6, baseY, width * 0.9, 2, cols[0]);
}

// ---- linha de árvores distante sobre um cume ----
function crestTrees(p, W, heights, palette, rng, density = 0.16, maxH = 9) {
  const step = 2;
  for (let x = 0; x < W; x += step) {
    if (!rng.chance(density)) continue;
    const h = Math.round(rng.range(3, maxH));
    const base = heights[x];
    const w = Math.max(1, Math.round(h * 0.35));
    for (let k = 0; k < h; k++) {
      const ww = Math.max(1, Math.round(w * (1 - k / h) + 0.6));
      p.rect(x - ww / 2, base - k, ww, 1, k > h * 0.55 ? palette[1] : palette[0]);
    }
    p.dot(x, base - h, palette[2]);
  }
}

/* ------------------------------- céu ------------------------------- */
export function buildSky(pal, W, H, rng) {
  const p = new Px(W, H);
  const horizon = Math.round(H * 0.74);
  // rampa interpolada em 30 passos: gradiente liso com cara de pixel art
  const ramp = [];
  const steps = 30;
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * (pal.sky.length - 1);
    const a = Math.min(pal.sky.length - 1, Math.floor(t));
    const b = Math.min(pal.sky.length - 1, a + 1);
    ramp.push(mix(pal.sky[a], pal.sky[b], t - a));
  }
  p.gradient(ramp, 2, 0, H);

  // brilho quente do horizonte (gradiente nativo, sem faixas)
  const glow = p.g.createRadialGradient(W * pal.sun.x, horizon, 10, W * pal.sun.x, horizon, W * 0.55);
  glow.addColorStop(0, alpha(pal.sun.halo, 0.28));
  glow.addColorStop(0.25, alpha(pal.sun.halo, 0.17));
  glow.addColorStop(0.45, alpha(pal.sun.halo, 0.1));
  glow.addColorStop(0.7, alpha(pal.sun.halo, 0.045));
  glow.addColorStop(1, alpha(pal.sun.halo, 0));
  p.g.fillStyle = glow;
  p.g.fillRect(0, 0, W, H);

  // estrelas só no alto
  for (let i = 0; i < W * H * 0.00016; i++) {
    const x = Math.floor(rng.next() * W);
    const y = Math.floor(rng.next() * H * 0.4);
    const b = rng.next();
    const c = b > 0.88 ? '#ffffff' : b > 0.55 ? pal.flower : alpha('#d8c8ff', 0.65);
    p.dot(x, y, c);
    if (b > 0.95) {
      p.dot(x - 1, y, alpha(c, 0.4));
      p.dot(x + 1, y, alpha(c, 0.4));
      p.dot(x, y - 1, alpha(c, 0.4));
    }
  }

  // sol/lua com halos duros em degraus
  const sx = Math.round(W * pal.sun.x);
  const sy = Math.round(H * pal.sun.y);
  const s = pal.sun.size;
  p.disc(sx, sy, s * 1.35, alpha(pal.sun.halo, 0.1));
  p.disc(sx, sy, s * 1.2, alpha(pal.sun.color, 0.55));
  p.disc(sx, sy, s * 0.78, pal.sun.color);
  p.disc(sx - s * 0.18, sy - s * 0.18, s * 0.52, mix(pal.sun.color, '#ffffff', 0.6));
  p.disc(sx - s * 0.3, sy - s * 0.3, s * 0.24, '#ffffff');

  // raios horizontais finos atravessando o sol
  for (let i = 0; i < 12; i++) {
    const y = sy - 30 + i * 6 + rng.range(-2, 2);
    const w = rng.range(W * 0.05, W * 0.18);
    const x = sx - w * 0.5 + rng.range(-40, 40);
    for (let k = 0; k < w; k++) {
      if (rng.chance(0.5)) {
        p.g.globalAlpha = 0.08 + rng.next() * 0.07;
        p.g.fillStyle = mix(pal.sun.halo, '#ffffff', 0.4);
        p.g.fillRect(Math.round(x + k), y, 1, 1);
        p.g.globalAlpha = 1;
      }
    }
  }

  // nuvens finas e compridas na altura do sol (aquele "céu pintado" de anime)
  for (let i = 0; i < 6; i++) {
    const y = H * rng.range(0.34, 0.66);
    const x = rng.range(-W * 0.2, W);
    const len = rng.range(W * 0.12, W * 0.42);
    const thick = rng.range(2, 5);
    for (let k = 0; k < len; k++) {
      const t = k / len;
      const hh = Math.max(1, Math.round(thick * Math.sin(Math.PI * t)));
      p.g.globalAlpha = 0.22;
      p.g.fillStyle = mix(pal.clouds.light, pal.sun.halo, 0.35);
      p.g.fillRect(Math.round(x + k), Math.round(y - hh / 2), 1, hh);
      p.g.globalAlpha = 1;
    }
  }

  // nuvens: grandes massas com sombra fria embaixo e rim quente em cima
  const cloudCount = Math.max(4, Math.round(W / 150));
  for (let i = 0; i < cloudCount; i++) {
    const cx = rng.range(0, W);
    const cy = rng.range(H * 0.08, H * 0.46);
    const scale = rng.range(0.38, 0.85);
    for (const dx of wrapX(cx, W)) drawCloud(p, dx, cy, scale, pal.clouds, rng, pal);
  }

  // névoa do horizonte com entrada suave (sem borda dura)
  const fy0 = H * 0.58;
  for (let y = Math.round(fy0); y < H; y += 2) {
    const t = (y - fy0) / (H - fy0);
    p.dots(0, y, W, 2, alpha(pal.atmos.color, 0.7), 2, Math.min(0.34, t * t * 0.4));
  }
  return p.canvas;
}

function drawCloud(p, cx, cy, scale, tones, rng, pal) {
  const g = p.g;
  const lobes = [];
  const baseW = (30 + rng.next() * 16) * scale;
  lobes.push([cx, cy + 4 * scale, baseW, 8 * scale]);
  const n = 3 + Math.floor(rng.next() * 3);
  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1)) * 2 - 1;
    const rx = (13 + rng.next() * 11) * scale * (1 - Math.abs(t) * 0.35);
    const ry = (11 + rng.next() * 12) * scale * (1 - Math.abs(t) * 0.5);
    lobes.push([cx + t * baseW * 0.7, cy - ry * 0.25 + rng.range(-3, 2) * scale, rx, ry]);
  }
  const top = Math.min(...lobes.map((l) => l[1] - l[3]));
  const bottom = Math.max(...lobes.map((l) => l[1] + l[3]));
  const h = bottom - top;
  const path = () => {
    g.beginPath();
    for (const [x, y, rx, ry] of lobes) {
      g.moveTo(x + rx, y);
      g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    }
  };
  path();
  g.fillStyle = tones.mid;
  g.fill();
  g.save();
  path();
  g.clip();
  const band = (dy, color) => {
    g.save();
    g.translate(0, dy);
    path();
    g.fillStyle = color;
    g.fill();
    g.restore();
  };
  band(h * 0.34, tones.dark); // massa na sombra
  band(-h * 0.3, tones.light); // massa iluminada
  band(-h * 0.52, tones.rim); // fio de luz na crista
  g.restore();
  // brilho pontual
  p.dot(cx - baseW * 0.3, top + h * 0.16, mix(tones.rim, '#ffffff', 0.6));
}

/* ------------------------------- serras ------------------------------- */
function ridgeHeights(W, H, rng, { baseY, amp, freq, rough = 0.5, spikes = 0, flatTop = false }) {
  const heights = new Array(W);
  const p1 = rng.range(0, TAU);
  const p2 = rng.range(0, TAU);
  const p3 = rng.range(0, TAU);
  for (let x = 0; x < W; x++) {
    const t = x / W;
    let h = Math.sin(t * TAU * freq + p1) * amp;
    h += Math.sin(t * TAU * freq * 2.4 + p2) * amp * 0.4;
    h += Math.sin(t * TAU * freq * 5.3 + p3) * amp * 0.16 * rough;
    h += (rng.next() - 0.5) * rough * 3;
    heights[x] = baseY + h;
  }
  for (let pass = 0; pass < 2; pass++) {
    for (let x = 1; x < W - 1; x++) {
      heights[x] = Math.round((heights[x - 1] + heights[x] * 2 + heights[x + 1]) / 4);
    }
  }
  for (let i = 0; i < spikes; i++) {
    const cx = Math.floor(rng.next() * W);
    const peak = rng.range(20, 60);
    const width = rng.range(10, 30);
    for (let d = -width; d <= width; d++) {
      const x = (cx + d + W) % W;
      const t = 1 - Math.abs(d) / width;
      heights[x] -= peak * t * t;
    }
  }
  if (flatTop) {
    for (let x = 0; x < W; x++) heights[x] = Math.min(heights[x], heights[(x + W - 1) % W] + 1);
  }
  return heights.map((h) => Math.max(3, Math.min(H - 2, Math.round(h))));
}

export function buildRidge(pal, W, H, rng, opts = {}) {
  const {
    baseY = H * 0.56,
    amp = H * 0.12,
    freq = 1.6,
    rough = 0.5,
    spikes = 3,
    tone = pal.far,
    hazeT = 0.7,
    structures = false,
    floating = false,
    treeLine = true,
    dirLight = -1,
  } = opts;

  const p = new Px(W, H);
  const heights = ridgeHeights(W, H, rng, { baseY, amp, freq, rough, spikes });

  // tons da serra já misturados com a névoa (perspectiva aérea)
  const haze = pal.atmos.color;
  const cLight = mix(tone.base, haze, 0.18 + hazeT * 0.18);
  const cMid = mix(tone.base, haze, 0.32 + hazeT * 0.22);
  const cDark = mix(tone.shadow, haze, 0.3 + hazeT * 0.2);
  const cDeep = mix(tone.shadow, haze, 0.42 + hazeT * 0.16);
  const rim = mix(tone.rim, pal.sun.color, 0.4);

  const cLight2 = mix(cLight, '#ffffff', 0.1);
  for (let x = 0; x < W; x++) {
    const top = heights[x];
    p.g.fillStyle = cLight;
    p.g.fillRect(x, top, 1, H - top);
    p.g.fillStyle = cLight2;
    p.g.fillRect(x, top, 1, 3);
    p.g.fillStyle = cMid;
    p.g.fillRect(x, top + 3, 1, H - top);
    p.g.fillStyle = cDark;
    p.g.fillRect(x, top + 26 + ((x * 7) % 10), 1, H - top);
    p.g.fillStyle = cDeep;
    p.g.fillRect(x, top + 74 + ((x * 5) % 18), 1, H - top);
  }
  // linha de sombra dura logo abaixo do cume (assinatura do cel shading)
  for (let x = 0; x < W; x++) {
    const top = heights[x];
    p.g.fillStyle = alpha(cDeep, 0.55);
    p.g.fillRect(x, top + 3, 1, 2);
  }

  // facetas: triângulos de luz/sombra ancorados no cume
  const facets = Math.round(W / 18);
  for (let i = 0; i < facets; i++) {
    const x = Math.floor(rng.next() * W);
    const top = heights[x];
    const w = rng.range(10, 34);
    const h = rng.range(14, 54);
    if (rng.chance(0.5)) {
      p.poly(
        [
          [x, top],
          [x + w * dirLight, top + h],
          [x, top + h * 0.9],
        ],
        alpha(cLight, 0.5),
      );
      p.poly(
        [
          [x, top],
          [x + w * 0.5 * dirLight, top + h * 0.6],
          [x, top + h * 0.5],
        ],
        alpha(mix(cLight, rim, 0.4), 0.35),
      );
    } else {
      p.poly(
        [
          [x, top],
          [x + w * dirLight, top + h],
          [x, top + h * 0.8],
        ],
        alpha(cDeep, 0.55),
      );
    }
  }

  // estrias verticais de rocha
  for (let i = 0; i < W / 6; i++) {
    const x = Math.floor(rng.next() * W);
    const top = heights[x];
    const len = rng.range(8, 44);
    p.g.globalAlpha = 0.3;
    p.g.fillStyle = cDeep;
    p.g.fillRect(x, top + 3, 1, len);
    p.g.globalAlpha = 1;
  }

  // árvores no cume (silhueta escalonada)
  if (treeLine) {
    crestTrees(p, W, heights, [cDeep, cDark, mix(cDark, rim, 0.4)], rng, 0.3, Math.max(6, H * 0.055));
  }

  // rim light no cume
  for (let x = 0; x < W; x++) {
    const top = heights[x];
    const slope = heights[(x + 2) % W] - heights[x];
    const lit = slope > -1 ? 1 : 0.4;
    p.g.fillStyle = alpha(rim, lit);
    p.g.fillRect(x, top, 1, 1);
    if (lit > 0.9) {
      p.g.fillRect(x, top + 1, 1, 1);
      p.g.fillStyle = alpha(rim, 0.5);
      if (rng.chance(0.6)) p.g.fillRect(x, top + 2, 1, 1);
    }
  }

  if (structures) drawStructures(p, W, H, heights, pal, rng, { cDark, cDeep, rim });
  if (floating) drawFloatingIslands(p, W, H, rng, pal, { cLight, cMid, cDark, haze, hazeT });

  // névoa baixa: gradiente nativo (ar, não textura)
  const fTop = H * 0.62;
  const gr = p.g.createLinearGradient(0, fTop, 0, H);
  gr.addColorStop(0, alpha(haze, 0));
  gr.addColorStop(0.55, alpha(haze, 0.16 + hazeT * 0.1));
  gr.addColorStop(1, alpha(haze, 0.3 + hazeT * 0.16));
  p.g.fillStyle = gr;
  p.g.fillRect(0, fTop, W, H - fTop);
  return p.canvas;
}

function drawStructures(p, W, H, heights, pal, rng, cols) {
  const count = Math.max(2, Math.round(W / 340));
  for (let i = 0; i < count; i++) {
    const x = Math.floor(rng.range(W * 0.08, W * 0.92));
    const top = heights[x];
    const kind = rng.pick(['pagoda', 'pagoda', 'tower', 'torii', 'ruin']);
    const dark = cols.cDeep;
    const lit = cols.rim;
    p.g.fillStyle = dark;

    if (kind === 'pagoda') {
      const levels = rng.int(2, 4);
      let y = top - 2;
      let w = rng.range(30, 46);
      for (let l = 0; l < levels; l++) {
        // telhado curvo (três degraus)
        p.g.fillStyle = dark;
        p.g.fillRect(x - w / 2, y - 6, w, 4);
        p.g.fillRect(x - w / 2 + 4, y - 2, w - 8, 3);
        p.g.fillStyle = lit;
        p.g.fillRect(x - w / 2, y - 6, w, 1);
        p.g.fillRect(x - w / 2 + 4, y - 2, w - 8, 1);
        p.g.fillStyle = dark;
        p.g.fillRect(x - w / 2 + 5, y + 1, w - 10, 11);
        // janelas acesas
        p.g.fillStyle = alpha(pal.accent, 0.9);
        for (let k = 0; k < 2; k++) p.g.fillRect(x - 7 + k * 9, y + 4, 4, 5);
        p.g.fillStyle = alpha(pal.accent, 0.25);
        p.g.fillRect(x - 9 + 0, y + 3, 20, 7);
        y -= 16;
        w *= 0.76;
      }
      p.g.fillStyle = lit;
      p.g.fillRect(x - 1, y - 8, 2, 10);
      p.g.fillStyle = alpha(pal.accent, 0.85);
      p.g.fillRect(x - 1, y - 9, 2, 2);
    } else if (kind === 'tower') {
      const h = rng.range(20, 38);
      const w = rng.range(7, 12);
      p.g.fillRect(x - w / 2, top - h, w, h + 8);
      p.g.fillStyle = alpha(lit, 0.5);
      p.g.fillRect(x - w / 2, top - h, 1, h);
      p.g.fillStyle = alpha(pal.accent, 0.9);
      p.g.fillRect(x - 2, top - h * 0.72, 4, 6);
      p.g.fillStyle = dark;
      p.g.fillRect(x - w / 2 - 3, top - h - 4, w + 6, 4);
      p.g.fillRect(x - 2, top - h - 9, 4, 6);
    } else if (kind === 'torii') {
      const h = rng.range(26, 46);
      const w = rng.range(26, 40);
      p.g.fillStyle = dark;
      p.g.fillRect(x - w / 2, top - h, 3, h + 8);
      p.g.fillRect(x + w / 2 - 3, top - h, 3, h + 8);
      p.g.fillRect(x - w / 2 - 5, top - h - 1, w + 10, 4);
      p.g.fillStyle = lit;
      p.g.fillRect(x - w / 2 - 5, top - h - 1, w + 10, 1);
    } else {
      const n = rng.int(2, 4);
      for (let k = 0; k < n; k++) {
        const px2 = x + k * rng.range(12, 20) - 16;
        const ph = rng.range(16, 44);
        p.g.fillStyle = dark;
        p.g.fillRect(px2, top - ph, rng.range(4, 9), ph + 8);
        p.g.fillStyle = alpha(lit, 0.55);
        p.g.fillRect(px2, top - ph, 1, ph);
      }
    }
  }
}

function drawFloatingIslands(p, W, H, rng, pal, cols) {
  const count = Math.max(2, Math.round(W / 300));
  for (let i = 0; i < count; i++) {
    const cx = rng.range(W * 0.06, W * 0.94);
    const cy = rng.range(H * 0.2, H * 0.6);
    const s = rng.range(0.7, 1.6);
    const w = 30 * s;
    const grass = mix(pal.terrain.top, pal.atmos.color, 0.25 + cols.hazeT * 0.2);
    p.ellipse(cx, cy, w, 5 * s, cols.cDark);
    p.ellipse(cx, cy - 1.5, w * 0.98, 4 * s, cols.cMid);
    p.ellipse(cx - w * 0.12, cy - 3, w * 0.8, 2.6 * s, grass);
    for (let k = 0; k < 22; k++) {
      const t = k / 22;
      const hw = w * (1 - t) * 0.92;
      p.rect(cx - hw, cy + 4 + t * 24 * s, hw * 2, 2, t < 0.35 ? cols.cMid : cols.cDark);
    }
    for (let k = 0; k < 4; k++) {
      const tx = cx - w * 0.62 + rng.range(0, w * 1.2);
      p.vline(tx, cy - 8 * s, 7 * s, pal.trunk[0]);
      celBlob(p, tx, cy - 11 * s, 5.5 * s, 4.2 * s, [
        mix(pal.foliage[0], pal.atmos.color, 0.3),
        mix(pal.foliage[1], pal.atmos.color, 0.25),
        mix(pal.foliage[2], pal.atmos.color, 0.2),
      ]);
    }
  }
}

/* ------------------------------- árvores ------------------------------- */
// haze: quanto a névoa come a cor (longe) · dark: quanto o preto come a cor (perto)
function treePalette(pal, haze, dark) {
  const ink = '#07030d';
  const h = pal.atmos.color;
  const t = (c, extraDark = 0) => mix(mix(c, h, haze), ink, Math.min(0.92, dark + extraDark));
  return {
    leaf: [
      t(pal.foliage[0]),
      t(pal.foliage[1]),
      t(mix(pal.foliage[1], pal.foliage[2], 0.6)),
      t(pal.foliage[2], -0.08),
      mix(t(pal.foliage[3] || pal.foliage[2]), '#ffffff', 0.08),
    ],
    trunk: [t(pal.trunk[0], 0.05), t(pal.trunk[1]), t(pal.trunk[2], -0.1)],
    ink: t(pal.trunk[0], 0.25),
  };
}

function pineTree(p, x, baseY, s, cols, rng) {
  const height = 46 * s;
  const width = 15 * s;
  const tiers = 4 + Math.floor(rng.next() * 2);
  p.rect(x - 2 * s, baseY - height * 0.3, 4 * s, height * 0.3, cols.trunk[0]);
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const y = baseY - height * 0.18 - t * height * 0.78;
    const w = width * (1 - t * 0.72);
    const hh = height * 0.26 * (1 - t * 0.3);
    for (let k = 0; k < hh; k++) {
      const ww = w * (k / hh);
      p.rect(x - ww, y - k, ww * 2, 1, k > hh * 0.6 ? cols.leaf[1] : cols.leaf[0]);
      p.rect(x - ww, y - k, Math.max(1, ww * 0.4), 1, cols.leaf[2]);
    }
    p.dot(x, y - hh, cols.leaf[3]);
  }
}

function broadTree(p, x, baseY, s, cols, rng, blossom = 0.5) {
  const trunkH = 40 * s;
  const trunkW = Math.max(2, 6.5 * s);
  treeTrunk(p, x, baseY, trunkH, trunkW, cols.trunk, rng, x * 0.013);
  // galhos
  const branchY = baseY - trunkH * 0.6;
  p.line(x, branchY, x - 11 * s, branchY - 8 * s, cols.trunk[1]);
  p.line(x, branchY + 4, x + 12 * s, branchY - 6 * s, cols.trunk[1]);
  p.line(x - 11 * s, branchY - 8 * s, x - 15 * s, branchY - 13 * s, cols.trunk[0]);

  const cy = baseY - trunkH - 6 * s;
  // silhueta geral (sombra) + cachos menores por cima = copa "pintada"
  const crown = rng.range(8, 12) * s;
  // miolo escuro (sombra) e depois cachos iluminados por cima
  p.ellipse(x, cy + 2 * s, crown * 0.85, crown * 0.5, cols.leaf[0]);
  const blobs = [];
  const n = 8 + Math.floor(rng.next() * 4);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rng.range(-0.3, 0.3);
    blobs.push([
      x + Math.cos(a) * rng.range(2, crown * 0.78) * 0.8,
      cy + Math.sin(a) * rng.range(2, crown * 0.5),
      rng.range(3.4, 6) * s,
      rng.range(2.8, 4.8) * s,
    ]);
  }
  for (const [bx, by, rx, ry] of blobs) leafMass(p, bx, by, rx, ry, cols.leaf, rng);
  // flores / pétalas (pontinhos claros)
  if (blossom > 0) {
    for (const [bx, by, rx, ry] of blobs) {
      const cnt = Math.max(1, Math.floor((rx * ry) / 26 * blossom));
      for (let k = 0; k < cnt; k++) {
        const px = bx + rng.range(-rx * 0.75, rx * 0.75);
        const py = by + rng.range(-ry * 0.7, ry * 0.5);
        p.dot(px, py, cols.leaf[4]);
        if (rng.chance(0.4)) p.dot(px + 1, py, cols.leaf[3]);
      }
    }
  }
}

function bareTree(p, x, baseY, s, cols, rng) {
  const trunkH = 48 * s;
  treeTrunk(p, x, baseY, trunkH, Math.max(2, 5 * s), cols.trunk, rng, x * 0.02);
  for (let i = 0; i < 5; i++) {
    const t = rng.range(0.45, 1);
    const by = baseY - trunkH * t;
    const dir = rng.chance(0.5) ? -1 : 1;
    const len = rng.range(6, 16) * s;
    const ang = dir * rng.range(0.5, 1.1);
    let px = x;
    let py = by;
    for (let k = 0; k < len; k++) {
      px += Math.cos(ang) * dir;
      py -= Math.sin(ang) * 1.1;
      p.rect(px, py, 2, 1, cols.trunk[1]);
      if (k === Math.floor(len * 0.6)) {
        for (let j = 0; j < len * 0.4; j++) p.rect(px + j * dir * 0.7, py - j * 0.8, 1, 1, cols.trunk[0]);
      }
    }
  }
}

function shrub(p, x, baseY, s, cols, rng) {
  for (let i = 0; i < 3; i++) {
    const bx = x + rng.range(-11, 11) * s;
    const by = baseY - rng.range(2, 8) * s;
    leafMass(p, bx, by, rng.range(4.5, 8) * s, rng.range(3, 5) * s, cols.leaf, rng);
  }
  if (rng.chance(0.5)) {
    p.dot(x - 6 * s, baseY - 10 * s, cols.leaf[4]);
    p.dot(x + 4 * s, baseY - 12 * s, cols.leaf[4]);
  }
}

export function buildForest(pal, W, H, rng) {
  const p = new Px(W, H);
  const rows = [
    { haze: 0.52, dark: 0.1, scale: 0.7, spacing: 34, base: 0.7, type: 'broad' },
    { haze: 0.24, dark: 0.46, scale: 1.05, spacing: 26, base: 0.84, type: 'mix' },
    { haze: 0.02, dark: 0.84, scale: 1.6, spacing: 30, base: 0.96, type: 'mix' },
  ];
  for (const row of rows) {
    const cols = treePalette(pal, row.haze, row.dark);
    const baseY = H * row.base;
    const count = Math.max(3, Math.round(W / row.spacing));
    for (let i = 0; i < count; i++) {
      const x = rng.range(-40, W + 40);
      const sc = row.scale * rng.range(0.8, 1.3);
      const y = baseY + rng.range(0, 14);
      const kind = row.type === 'broad' ? 'broad' : rng.weighted([['broad', 5], ['pine', 3], ['bare', 1]]);
      for (const dx of wrapX(x, W)) {
        if (kind === 'pine') pineTree(p, dx, y, sc, cols, rng);
        else if (kind === 'bare') bareTree(p, dx, y, sc, cols, rng);
        else broadTree(p, dx, y, sc, cols, rng, 0.4 + row.haze);
      }
    }
    // arbustos da fileira
    for (let i = 0; i < count * 0.9; i++) {
      const x = rng.range(0, W);
      for (const dx of wrapX(x, W)) shrub(p, dx, baseY + 6 + rng.range(0, 14), row.scale * rng.range(0.7, 1.2), cols, rng);
    }
  }
  // base sólida (terra) para a mata se assentar
  for (let x = 0; x < W; x++) {
    const hh = 8 + Math.round(Math.abs(Math.sin(x * 0.045)) * 7);
    p.rect(x, H - hh, 1, hh, mix(pal.near.shadow, '#05020a', 0.55));
  }
  // faixa de névoa fina só na base
  for (let y = Math.round(H * 0.86); y < H; y += 3) {
    const t = (y - H * 0.86) / (H * 0.14);
    p.dots(0, y, W, 3, alpha(pal.atmos.color, 0.6), 3, Math.min(0.24, t * 0.3));
  }
  return p.canvas;
}

export function buildNearProps(pal, W, H, rng) {
  const p = new Px(W, H);
  const cols = treePalette(pal, 0.0, 0.55);
  const colsDeep = treePalette(pal, 0.0, 0.72);

  // enquadramento: troncos gigantes nas duas bordas
  for (let i = 0; i < 2; i++) {
    const x = i === 0 ? rng.range(-4, W * 0.035) : rng.range(W * 0.965, W + 4);
    for (const dx of wrapX(x, W)) {
      const s = rng.range(4.2, 5.6);
      treeTrunk(p, dx, H * 1.05, H * 1.15, 4.6 * s, colsDeep.trunk, rng, 0.4);
      // galhos saindo do tronco
      for (let k = 0; k < 3; k++) {
        const by = H - rng.range(60, 220);
        const dir = i === 0 ? 1 : -1;
        p.line(dx, by, dx + dir * rng.range(30, 70), by - rng.range(12, 40), colsDeep.trunk[1]);
      }
      // copa: núcleo + cachos pequenos em volta (silhueta de folhas)
      const cx0 = dx + (i === 0 ? 46 : -46);
      leafMass(p, cx0, 6, rng.range(12, 16), rng.range(8, 11), cols.leaf, rng);
      for (let k = 0; k < 7; k++) {
        leafMass(p, cx0 + rng.range(-30, 30), rng.range(-8, 34), rng.range(5, 9), rng.range(4, 7), cols.leaf, rng);
      }
    }
  }

  // ---- dossel: teto de folhas que atravessa o quadro todo ----
  // silhueta com duas ondas de frequências diferentes + ruído suave
  const edge = new Float32Array(W + 2);
  const ph1 = rng.range(0, 6.28);
  const ph2 = rng.range(0, 6.28);
  for (let x = 0; x <= W; x++) {
    edge[x] =
      H * 0.105 +
      Math.sin(x * 0.0125 + ph1) * H * 0.03 +
      Math.sin(x * 0.041 + ph2) * H * 0.014 +
      Math.sin(x * 0.0031) * H * 0.018;
  }
  // miolo escuro (sombra da copa) preenchendo do topo até a borda
  for (let x = 0; x < W; x++) {
    const b = Math.max(2, Math.round(edge[x] - 7));
    p.rect(x, 0, 1, b, cols.leaf[0]);
  }
  // cachos de folhas formando a borda inferior recortada
  for (let x = -20; x < W + 20; x += 9) {
    const cx = x + rng.range(-5, 5);
    const r = rng.range(8, 17);
    const ry = rng.range(6, 11);
    const cy = edge[Math.max(0, Math.min(W, Math.round(cx)))] - ry * 0.35;
    leafMass(p, cx, cy, r, ry, [colsDeep.leaf[0], colsDeep.leaf[1], cols.leaf[0], cols.leaf[1]], rng);
  }
  // luz quente por baixo (lanternas iluminando a copa)
  for (let x = 0; x < W; x += 2) {
    const b = Math.round(edge[x]);
    if (rng.chance(0.5)) p.rect(x, b + rng.range(-1, 2), rng.range(1, 3), 1, alpha(mix(pal.lantern, '#ffffff', 0.25), 0.55));
    if (rng.chance(0.25)) p.rect(x, b + 2, rng.range(1, 2), 1, alpha(pal.lantern, 0.3));
  }
  // frestas de céu entre as folhas
  for (let i = 0; i < W / 26; i++) {
    const x = rng.range(0, W);
    const b = Math.round(edge[Math.round(x)]);
    if (b > 8) p.ellipse(x, b - rng.range(3, 12), rng.range(1.5, 4), rng.range(1, 2.4), alpha(mix(pal.sky[3], pal.sky[2], 0.4), 0.5));
  }

  // lanternas penduradas + vinhas
  for (let i = 0; i < Math.max(4, W / 170); i++) {
    const x = rng.range(0, W);
    const len = rng.range(40, 130);
    const sway = rng.range(-14, 14);
    for (const dx of wrapX(x, W)) {
      for (let k = 0; k < len; k++) {
        const t = k / len;
        p.rect(dx + Math.sin(t * 2.4) * sway, k + 20, 2, 1, colsDeep.trunk[0]);
      }
      const t = rng.range(0.55, 1);
      const xx = Math.round(dx + Math.sin(t * 2.4) * sway);
      const yy = Math.round(len * t) + 20;
      p.rect(xx - 1, yy, 2, 4, colsDeep.trunk[0]);
      p.rect(xx - 4, yy + 4, 8, 9, mix(pal.metal.dark, '#000000', 0.15));
      p.rect(xx - 3, yy + 5, 6, 7, pal.lantern);
      p.rect(xx - 1, yy + 6, 3, 5, mix(pal.lantern, '#ffffff', 0.55));
      p.disc(xx, yy + 8, 13, alpha(pal.lantern, 0.05));
      p.disc(xx, yy + 8, 7, alpha(pal.lantern, 0.1));
      // folhas na lanterna
      p.dot(xx - 6, yy + 6, cols.leaf[2]);
      p.dot(xx + 6, yy + 8, cols.leaf[2]);
    }
  }
  for (let i = 0; i < 7; i++) {
    const x = rng.chance(0.5) ? rng.range(0, W * 0.08) : rng.range(W * 0.92, W);
    const len = rng.range(H * 0.2, H * 0.7);
    for (let k = 0; k < len; k++) {
      const xx = x + Math.sin(k * 0.05) * 7;
      p.rect(xx, k, 2, 1, colsDeep.trunk[0]);
      if (k % 8 === 0) {
        const dir = rng.chance(0.5) ? 1 : -1;
        p.ellipse(xx + dir * 4, k, 5, 2.6, cols.leaf[1]);
        p.ellipse(xx + dir * 4.6, k - 1, 2.6, 1.4, cols.leaf[2]);
      }
    }
  }
  // arbustos grandes no rodapé
  for (let i = 0; i < W / 60; i++) {
    const x = rng.range(0, W);
    for (const dx of wrapX(x, W)) shrub(p, dx, H - rng.range(0, 40), rng.range(0.7, 1.5), colsDeep, rng);
  }
  fogBand(p, H * 0.66, H, pal.atmos.color, 0.18);
  return p.canvas;
}

export function buildForeground(pal, W, H, rng) {
  const p = new Px(W, H);
  const ink = mix(pal.near.shadow, '#020106', 0.84);
  const body = mix(pal.near.base, '#020106', 0.7);
  const lit = mix(mix(pal.near.rim, pal.atmos.color, 0.35), ink, 0.48);
  const warm = alpha(pal.sun.halo, 0.18);

  // ---- uma folha de capim: afina na ponta e curva ----
  const blade = (x, baseY, h, w, bend, c0, c1) => {
    for (let k = 0; k < h; k++) {
      const t = k / h;
      const xx = x + bend * Math.pow(t, 1.7);
      const ww = Math.max(1, Math.round(w * Math.pow(1 - t, 0.65) + 0.3));
      p.rect(Math.round(xx - ww / 2), Math.round(baseY - k), ww, 1, t < 0.62 ? c0 : c1);
    }
  };
  // ---- folha larga e pontuda (mata) ----
  const leaf = (x, y, len, dir, ang, c, edge) => {
    const tipX = x + dir * len * Math.cos(ang);
    const tipY = y - len * Math.sin(ang);
    const bx = x + dir * len * 0.26;
    const by = y + len * 0.16;
    p.poly([[x, y], [bx, by - 2], [tipX, tipY], [bx, by + 3]], c);
    if (edge) p.line(bx, by - 1, tipX, tipY, edge);
  };

  // ================= capim no rodapé =================
  const clumps = Math.max(9, Math.round(W / 62));
  for (let i = 0; i < clumps; i++) {
    const cx = (i / clumps) * W + rng.range(-30, 30);
    for (const dx of wrapX(cx, W)) {
      const scale = rng.range(0.55, 1.25);
      const n = rng.int(7, 14);
      for (let b = 0; b < n; b++) {
        const bx = dx + rng.range(-46, 46) * scale;
        const bh = rng.range(12, 46) * scale;
        const bend = (bx - dx) * 0.9 + rng.range(-16, 16);
        blade(bx, H * 0.99 + rng.range(-2, 4), bh, rng.range(2.2, 4.5), bend, ink, b % 3 === 0 ? body : ink);
        if (b % 4 === 0) p.rect(Math.round(bx + bend * 0.75), Math.round(H - bh * 0.78), 1, Math.max(2, Math.round(bh * 0.2)), lit);
      }
      // moitas de folhas largas entrando pelo rodapé
      for (let l = 0; l < rng.int(1, 3); l++) {
        const lx = dx + rng.range(-30, 30);
        const ly = H * 0.99 + rng.range(-4, 6);
        const dir = rng.chance(0.5) ? 1 : -1;
        leaf(lx, ly, rng.range(16, 40) * scale, dir, rng.range(0.75, 1.35), ink, null);
        leaf(lx, ly, rng.range(12, 30) * scale, dir, rng.range(0.5, 0.95), body, null);
      }
    }
  }
  // base sólida (chão em silhueta) para o capim nascer de algo
  for (let x = -10; x < W + 10; x += 3) {
    const hh = 12 + Math.round(Math.abs(Math.sin(x * 0.07)) * 8);
    p.rect(x, H * 0.99 - hh, 3, hh + H * 0.02, ink);
  }

  // ================= galhos pendurados do topo =================
  const branches = Math.max(2, Math.round(W / 380));
  for (let i = 0; i < branches; i++) {
    const bx = ((i + 0.5) / branches) * W + rng.range(-70, 70);
    for (const dx of wrapX(bx, W)) {
      const dir = rng.chance(0.5) ? 1 : -1;
      let x = dx;
      let y = -8;
      const len = H * rng.range(0.14, 0.26);
      for (let k = 0; k < len; k++) {
        const t = k / len;
        x += dir * 0.5 + Math.sin(k * 0.05 + i) * 0.5;
        y += 1;
        const ww = Math.max(2, Math.round(11 * (1 - t)));
        p.rect(Math.round(x), Math.round(y), ww, 1, ink);
      }
      // folhagem pendurada no galho
      const clusters = rng.int(3, 6);
      for (let c = 0; c < clusters; c++) {
        const t = rng.range(0.15, 1);
        const fx = dx + dir * 0.5 * len * t + rng.range(-26, 26);
        const fy = -8 + len * t + rng.range(-10, 14);
        const r = rng.range(5, 11);
        p.ellipse(fx, fy, r * 1.2, r * 0.8, ink);
        p.ellipse(fx - r * 0.3, fy - r * 0.35, r * 0.7, r * 0.45, body);
        for (let l = 0; l < 3; l++) {
          leaf(fx + rng.range(-r, r), fy - r * rng.range(0, 0.6), rng.range(9, 20), rng.chance(0.5) ? 1 : -1, rng.range(0.9, 1.5), ink, null);
        }
        p.dot(fx - r * 0.4, fy - r * 0.5, alpha(lit, 0.5));
      }
    }
  }

  // ================= vinheta orgânica nos cantos =================
  p.ellipse(-16, H + 30, 96, 54, ink);
  p.ellipse(W + 16, H + 34, 108, 58, ink);
  // brilho quente rasteiro entre as folhas (luz de lanterna vindo de trás)
  for (let i = 0; i < 6; i++) {
    const x = rng.range(0, W);
    const y = H - rng.range(6, 26);
    p.ellipse(x, y, rng.range(24, 60), rng.range(3, 7), warm);
  }
  return p.canvas;
}

/* ------------------------------- raios de luz ------------------------------- */
export function buildLightShaft(pal, W, H) {
  const p = new Px(W, H);
  const g = p.g;
  const grd = g.createLinearGradient(0, 0, W * 0.3, H);
  grd.addColorStop(0, alpha(pal.sun.color, 0.55));
  grd.addColorStop(0.4, alpha(pal.sun.halo, 0.16));
  grd.addColorStop(1, alpha(pal.sun.halo, 0));
  g.fillStyle = grd;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(W * 0.5, 0);
  g.lineTo(W, H);
  g.lineTo(W * 0.2, H);
  g.closePath();
  g.fill();
  for (let i = 0; i < 6; i++) {
    const x = ((Math.sin(i * 127.1) * 43758.5453) % 1 + 1) % 1 * W;
    g.globalAlpha = 0.08 + (i % 3) * 0.04;
    g.fillStyle = '#ffffff';
    g.fillRect(x, 0, 1 + (i % 2), H);
  }
  g.globalAlpha = 1;
  return p.canvas;
}

export { celBlob };
