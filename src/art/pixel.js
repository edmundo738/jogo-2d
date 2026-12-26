// Ferramentas de pixel art procedural: nada de assets externos, tudo é desenhado
// pixel a pixel em canvas e enviado para a GPU como textura "nearest".
import * as THREE from 'three/webgpu';

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

export class Px {
  constructor(w, h) {
    this.w = Math.max(1, Math.round(w));
    this.h = Math.max(1, Math.round(h));
    this.canvas = makeCanvas(this.w, this.h);
    this.g = this.canvas.getContext('2d');
    this.g.imageSmoothingEnabled = false;
  }

  fill(color) {
    this.g.fillStyle = color;
    this.g.fillRect(0, 0, this.w, this.h);
    return this;
  }

  rect(x, y, w, h, color) {
    if (w <= 0 || h <= 0) return this;
    this.g.fillStyle = color;
    this.g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    return this;
  }

  dot(x, y, color) {
    return this.rect(x, y, 1, 1, color);
  }

  hline(x, y, w, color) {
    return this.rect(x, y, w, 1, color);
  }

  vline(x, y, h, color) {
    return this.rect(x, y, 1, h, color);
  }

  ellipse(cx, cy, rx, ry, color) {
    const g = this.g;
    g.fillStyle = color;
    for (let y = -ry; y <= ry; y++) {
      const t = 1 - (y * y) / (ry * ry || 1);
      if (t <= 0) continue;
      const half = Math.sqrt(t) * rx;
      const x0 = Math.round(cx - half);
      const x1 = Math.round(cx + half);
      g.fillRect(x0, Math.round(cy + y), Math.max(1, x1 - x0), 1);
    }
    return this;
  }

  disc(cx, cy, r, color) {
    return this.ellipse(cx, cy, r, r, color);
  }

  ring(cx, cy, r, thickness, color) {
    this.g.fillStyle = color;
    for (let y = -r; y <= r; y++) {
      const t = 1 - (y * y) / (r * r || 1);
      if (t <= 0) continue;
      const half = Math.sqrt(t) * r;
      const x0 = cx - half;
      const x1 = cx + half;
      const inner = Math.max(0, r - thickness);
      const ti = 1 - (y * y) / (inner * inner || 1);
      const halfIn = ti > 0 ? Math.sqrt(ti) * inner : 0;
      if (halfIn <= 0.4) {
        this.g.fillRect(Math.round(x0), Math.round(cy + y), Math.max(1, Math.round(x1 - x0)), 1);
      } else {
        this.g.fillRect(Math.round(x0), Math.round(cy + y), Math.max(1, Math.round(cx - halfIn - x0)), 1);
        this.g.fillRect(Math.round(cx + halfIn), Math.round(cy + y), Math.max(1, Math.round(x1 - cx - halfIn)), 1);
      }
    }
    return this;
  }

  line(x0, y0, x1, y1, color) {
    let x = Math.round(x0);
    let y = Math.round(y0);
    const xe = Math.round(x1);
    const ye = Math.round(y1);
    const dx = Math.abs(xe - x);
    const dy = Math.abs(ye - y);
    const sx = x < xe ? 1 : -1;
    const sy = y < ye ? 1 : -1;
    let err = dx - dy;
    this.g.fillStyle = color;
    for (let guard = 0; guard < 4096; guard++) {
      this.g.fillRect(x, y, 1, 1);
      if (x === xe && y === ye) break;
      const e2 = 2 * err;
      if (e2 > -dy) { err -= dy; x += sx; }
      if (e2 < dx) { err += dx; y += sy; }
    }
    return this;
  }

  poly(points, color) {
    const g = this.g;
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) g.lineTo(points[i][0], points[i][1]);
    g.closePath();
    g.fill();
    return this;
  }

  // dither xadrez clássico (transição suave entre duas cores, sem antialias)
  dither(x, y, w, h, colorA, colorB, scale = 1, density = 0.5) {
    this.rect(x, y, w, h, colorA);
    this.g.fillStyle = colorB;
    for (let yy = 0; yy < h; yy += scale) {
      for (let xx = 0; xx < w; xx += scale) {
        const bx = (((Math.floor((x + xx) / scale) % 4) + 4) % 4);
        const by = (((Math.floor((y + yy) / scale) % 4) + 4) % 4);
        if (BAYER4[by][bx] / 16 < density) {
          this.g.fillRect(Math.round(x + xx), Math.round(y + yy), scale, scale);
        }
      }
    }
    return this;
  }

  // só os pontos (névoa, sombra suave) — não apaga o que está embaixo
  dots(x, y, w, h, color, block = 1, density = 0.5) {
    if (density <= 0) return this;
    this.g.fillStyle = color;
    for (let yy = 0; yy < h; yy += block) {
      for (let xx = 0; xx < w; xx += block) {
        const bx = (((Math.floor((x + xx) / block) % 4) + 4) % 4);
        const by = (((Math.floor((y + yy) / block) % 4) + 4) % 4);
        if ((BAYER4[by][bx] + 0.5) / 16 < density) {
          this.g.fillRect(Math.round(x + xx), Math.round(y + yy), block, block);
        }
      }
    }
    return this;
  }

  // gradiente vertical suave com dithering ordenado em blocos (céu anime)
  // faixas de cor nítidas com transição pontilhada só no meio (céu de anime limpo)
  gradient(stops, block = 2, y0 = 0, y1 = this.h) {
    const n = stops.length - 1;
    const hgt = Math.max(1, y1 - y0);
    for (let y = y0; y < y1; y += block) {
      const t = ((y - y0) / hgt) * n;
      const i = Math.max(0, Math.min(n, Math.floor(t)));
      const f = Math.max(0, Math.min(1, t - i));
      const a = stops[i];
      const b = stops[Math.min(n, i + 1)];
      const flat = f < 0.22 ? a : f > 0.78 ? b : null;
      const base = flat || a;
      this.g.fillStyle = base;
      this.g.fillRect(0, y, this.w, block);
      if (!flat) {
        const dens = (f - 0.22) / 0.56;
        this.g.fillStyle = b;
        for (let x = 0; x < this.w; x += block) {
          const bx = Math.floor(x / block) % 4;
          const by = ((Math.floor(y / block) % 4) + 4) % 4;
          if ((BAYER4[by][bx] + 0.5) / 16 < dens) this.g.fillRect(x, y, block, block);
        }
      }
    }
    return this;
  }

  // faixas verticais com dithering entre elas — a base do céu anime
  bands(y0, y1, colors, ditherPx = 3) {
    const total = y1 - y0;
    const n = colors.length;
    const bandH = total / Math.max(1, n - 1);
    for (let i = 0; i < n; i++) {
      const ya = Math.round(y0 + i * bandH);
      const yb = Math.round(y0 + (i + 1) * bandH);
      if (i < n - 1) {
        this.rect(0, ya, this.w, yb - ya, colors[i]);
        if (ditherPx > 0) {
          this.dither(0, yb - ditherPx, this.w, ditherPx * 2, colors[i], colors[i + 1], 1, 0.5);
        }
      } else {
        this.rect(0, ya, this.w, Math.max(1, y1 - ya), colors[i]);
      }
    }
    return this;
  }

  speckle(rng, x, y, w, h, colors, count, size = 1) {
    for (let i = 0; i < count; i++) {
      const px = x + Math.floor(rng.next() * w);
      const py = y + Math.floor(rng.next() * h);
      this.rect(px, py, size, size, colors[Math.floor(rng.next() * colors.length)]);
    }
    return this;
  }

  // sombra dura cel-shading: elipse com 2 tons + brilho
  celBall(cx, cy, r, base, dark, light, shine, lightDir = -0.6) {
    this.disc(cx, cy, r, base);
    // sombra em crescente
    this.g.save();
    this.g.beginPath();
    this.g.arc(cx, cy, r + 0.5, 0, Math.PI * 2);
    this.g.clip();
    this.g.fillStyle = dark;
    const ox = cx + r * 0.45 * (lightDir > 0 ? -1 : 1);
    this.g.beginPath();
    this.g.arc(ox, cy + r * 0.35, r * 1.02, 0, Math.PI * 2);
    this.g.arc(cx, cy, r * 0.62, 0, Math.PI * 2, true);
    this.g.fill();
    this.g.restore();
    if (shine) {
      this.ellipse(cx - r * 0.34 * Math.sign(lightDir || -1), cy - r * 0.42, r * 0.26, r * 0.18, light);
      this.dot(cx - r * 0.5 * Math.sign(lightDir || -1), cy - r * 0.55, shine);
    }
    return this;
  }

  outlineRect(x, y, w, h, color) {
    this.hline(x, y, w, color);
    this.hline(x, y + h - 1, w, color);
    this.vline(x, y, h, color);
    this.vline(x + w - 1, y, h, color);
    return this;
  }

  withClip(x, y, w, h, fn) {
    const g = this.g;
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    fn(this);
    g.restore();
    return this;
  }
}

export function toTexture(canvas, opts = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = opts.mipmaps ? THREE.LinearMipmapLinearFilter : THREE.NearestFilter;
  tex.generateMipmaps = !!opts.mipmaps;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = opts.wrapX === false ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = opts.wrapY ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  if (opts.repeat) tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/* ---------------- cores ---------------- */
export function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const v = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}

export function rgbToHex(r, g, b) {
  const c = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

export function mix(a, b, t) {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

export function shade(hex, amount) {
  // amount negativo escurece, positivo clareia
  const [r, g, b] = hexToRgb(hex);
  if (amount >= 0) return rgbToHex(r + (255 - r) * amount, g + (255 - g) * amount, b + (255 - b) * amount);
  return rgbToHex(r * (1 + amount), g * (1 + amount), b * (1 + amount));
}

export function alpha(hex, a) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}
