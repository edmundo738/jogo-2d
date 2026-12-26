// Camadas e assets de imagem (pixel art gerada) — carregados uma vez e
// recoloridos por bioma (hue/sat/luz) para que o mesmo cenário sirva aos 5 mundos.
import * as THREE from 'three/webgpu';


// `new URL(..., import.meta.url)` deixa o Vite empacotar o PNG e continua
// funcionando em Node puro (usado pelos testes headless).
const asset = (name) => new URL(`../assets/${name}.png`, import.meta.url).href;

export const URLS = {
  sky: asset('sky'),
  far: asset('far'),
  mid: asset('mid'),
  forest: asset('forest'),
  near: asset('near'),
  fore: asset('fore'),
  terrain: asset('terrain'),
  rough: asset('rough'),
};

// ---------- utilidades de cor ----------
function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;
  return [h, s, l];
}

function hslToRgb(h, s, l) {
  h = ((h % 1) + 1) % 1;
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue = (t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [Math.round(hue(h + 1 / 3) * 255), Math.round(hue(h) * 255), Math.round(hue(h - 1 / 3) * 255)];
}

/**
 * Recolore um canvas de camada no lugar.
 * opts: { hue (0..1 deslocamento), sat (multiplicador), light (multiplicador),
 *         haze: { color:[r,g,b], amount } para perspectiva aérea, contrast }
 */
export function recolorCanvas(canvas, opts = {}) {
  const g = canvas.getContext('2d');
  const d = g.getImageData(0, 0, canvas.width, canvas.height);
  const a = d.data;
  const hue = opts.hue || 0;
  const sat = opts.sat ?? 1;
  const light = opts.light ?? 1;
  const contrast = opts.contrast ?? 1;
  const haze = opts.haze || null;
  const cache = new Map();
  for (let i = 0; i < a.length; i += 4) {
    if (a[i + 3] === 0) continue;
    const key = (a[i] >> 2 << 12) | (a[i + 1] >> 2 << 6) | (a[i + 2] >> 2);
    let c = cache.get(key);
    if (!c) {
      const [h0, s0, l0] = rgbToHsl(a[i], a[i + 1], a[i + 2]);
      let l = Math.min(1, Math.max(0, (l0 - 0.5) * contrast + 0.5) * light);
      const s = Math.min(1, s0 * sat);
      let [r, gg, b] = hslToRgb(h0 + hue, s, l);
      if (haze) {
        const k = haze.amount;
        r = r * (1 - k) + haze.color[0] * k;
        gg = gg * (1 - k) + haze.color[1] * k;
        b = b * (1 - k) + haze.color[2] * k;
      }
      c = [r, gg, b];
      cache.set(key, c);
    }
    a[i] = c[0];
    a[i + 1] = c[1];
    a[i + 2] = c[2];
  }
  g.putImageData(d, 0, 0);
  return canvas;
}

/**
 * Gradiente de perspectiva aérea: quanto mais alto na imagem (fundo), mais névoa.
 * Simula profundidade dentro da própria camada.
 */
export function depthHaze(canvas, color, strength = 0.35) {
  const g = canvas.getContext('2d');
  const h = canvas.height;
  const d = g.getImageData(0, 0, canvas.width, h);
  const a = d.data;
  for (let y = 0; y < h; y++) {
    const k = strength * Math.max(0, 1 - y / (h * 0.9));
    if (k <= 0.001) continue;
    for (let x = 0; x < canvas.width; x++) {
      const i = (y * canvas.width + x) * 4;
      if (a[i + 3] === 0) continue;
      a[i] = a[i] * (1 - k) + color[0] * k;
      a[i + 1] = a[i + 1] * (1 - k) + color[1] * k;
      a[i + 2] = a[i + 2] * (1 - k) + color[2] * k;
    }
  }
  g.putImageData(d, 0, 0);
  return canvas;
}

/** escurece as colunas das pontas do bloco: dá volume em vez de corte reto */
function edgeShade(canvas, px = 3, k = 0.62) {
  const g = canvas.getContext('2d');
  const d = g.getImageData(0, 0, canvas.width, canvas.height);
  const a = d.data;
  const w = canvas.width;
  for (let y = 0; y < canvas.height; y++) {
    for (let i = 0; i < px; i++) {
      const f = k + (1 - k) * (i / Math.max(1, px)); // 0.62, 0.74, 0.87...
      for (const x of [i, w - 1 - i]) {
        const p = (y * w + x) * 4;
        a[p] *= f;
        a[p + 1] *= f;
        a[p + 2] *= f;
      }
    }
  }
  g.putImageData(d, 0, 0);
  return canvas;
}

/** esmaece as bordas horizontais (alpha) para as placas emendarem sem corte reto */
function featherEdges(canvas, px) {
  const g = canvas.getContext('2d');
  const grad = g.createLinearGradient(0, 0, canvas.width, 0);
  const k = Math.max(1, px) / canvas.width;
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(k, 'rgba(0,0,0,1)');
  grad.addColorStop(1 - k, 'rgba(0,0,0,1)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.globalCompositeOperation = 'destination-in';
  g.fillStyle = grad;
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.globalCompositeOperation = 'source-over';
  return canvas;
}

function hexToRgbArr(hex) {
  const v = hex.replace('#', '');
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}

// ---------- carregamento ----------
function loadImage(url, timeout = 4000) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    let done = false;
    const finish = (fn, v) => {
      if (done) return;
      done = true;
      fn(v);
    };
    // nunca deixa o boot travado por causa de um asset
    const timer = setTimeout(() => finish(reject, new Error(`tempo esgotado: ${url}`)), timeout);
    img.onload = () => {
      clearTimeout(timer);
      finish(resolve, img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      finish(reject, new Error(`falhou ao carregar ${url}`));
    };
    img.src = url;
  });
}

function toCanvas(img) {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.drawImage(img, 0, 0);
  return c;
}

export class Imagery {
  constructor() {
    this.ready = false;
    this.raw = new Map(); // key -> canvas original
    this.tinted = new Map(); // `${key}|${biomeId}` -> canvas recolorido
    this.roughCanvas = null;
  }

  async load() {
    const keys = Object.keys(URLS);
    const imgs = await Promise.all(keys.map((k) => loadImage(URLS[k]).catch(() => null)));
    // (cada imagem tem timeout próprio; se nada carregar, o Stage cai na arte procedural)
    keys.forEach((k, i) => {
      if (imgs[i]) this.raw.set(k, toCanvas(imgs[i]));
    });
    this.roughCanvas = this.raw.get('rough') || null;
    this.ready = this.raw.has('sky');
    return this.ready;
  }

  /** devolve um canvas recolorido para a camada/bioma (com cache) */
  layer(key, biome) {
    const src = this.raw.get(key);
    if (!src) return null;
    const id = biome ? biome.id : 'base';
    const cacheKey = `${key}|${id}`;
    if (this.tinted.has(cacheKey)) return this.tinted.get(cacheKey);
    const c = document.createElement('canvas');
    c.width = src.width;
    c.height = src.height;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(src, 0, 0);
    if (biome && key !== 'rough') gradeCanvas(c, biome, gradesFor(key, biome));
    this.tinted.set(cacheKey, c);
    return c;
  }

  /**
   * Sprite do terreno montado em 3 faixas da tira original:
   *   topo  = musgo (linhas 0–18, 1:1)
   *   corpo = só rocha limpa (linhas 26–46, repetida)
   *   base  = rocha profunda (linhas 52–72) — nunca repete o musgo nem as raízes
   */
  terrainCanvas(wPx, hPx, seed = 0, biome = null) {
    const src = (biome && this.layer('terrain', biome)) || this.raw.get('terrain');
    if (!src) return null;
    const w = Math.max(4, Math.round(wPx));
    const h = Math.max(4, Math.round(hPx));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    const S = src.height / 85; // tira original tem 85 linhas
    const TOP = Math.max(6, Math.round(18 * S));
    const ROCK0 = Math.round(26 * S);
    const ROCK1 = Math.round(46 * S);
    const DEEP0 = Math.round(52 * S);
    const DEEP1 = Math.round(72 * S);
    const rockH = Math.max(1, ROCK1 - ROCK0);
    const deepH = Math.max(1, DEEP1 - DEEP0);
    const off = Math.abs(Math.round(seed)) % Math.max(1, src.width);
    const rowRun = (sy, dy) => {
      for (let x = 0; x < w; x += 1) {
        g.drawImage(src, (off + x) % src.width, sy, 1, 1, x, dy, 1, 1);
      }
    };
    if (h <= Math.round(26 * S)) {
      // plataforma fina: musgo + uma lasca de rocha, direto da tira
      for (let y = 0; y < h; y++) rowRun(Math.min(src.height - 1, y), y);
      return edgeShade(c, 3, 0.66);
    }
    // topo (musgo com 1:1 de pixels)
    for (let y = 0; y < TOP; y++) rowRun(Math.min(src.height - 1, y), y);
    // base profunda: só as últimas linhas escuras
    const deepPx = Math.min(Math.round(h * 0.22), Math.round(deepH * 1.6));
    const bodyEnd = h - deepPx;
    for (let y = TOP; y < bodyEnd; y++) rowRun(ROCK0 + ((y - TOP) % rockH), y);
    for (let y = bodyEnd; y < h; y++) rowRun(DEEP0 + ((y - bodyEnd) % deepH), y);
    return edgeShade(c, 3, 0.66);
  }

  texture(canvas, { wrapX = false, mirrored = false } = {}) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = wrapX ? (mirrored ? THREE.MirroredRepeatWrapping : THREE.RepeatWrapping) : THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }
}

/**
 * Grade único de cor/luz para TODA a arte (camadas + terreno + props).
 * A cena é crepúsculo: sombras puxam para o violeta da atmosfera, as luzes
 * para o calor do sol. Assim nada fica "de dia" no meio de uma cena noturna.
 */
function gradeCanvas(canvas, biome, p) {
  const g = canvas.getContext('2d');
  const d = g.getImageData(0, 0, canvas.width, canvas.height);
  const a = d.data;
  const shadow = hexToRgbArr(p.shadow || shadeHex(biome.atmos.color, 0.55));
  const hi = hexToRgbArr(p.hi || biome.accent || '#ffc46b');
  const sat = p.sat ?? 1;
  const exposure = p.exposure ?? 1;
  const shadowAmt = p.shadowAmt ?? 0.34;
  const hiAmt = p.hiAmt ?? 0.16;
  const contrast = p.contrast ?? 1;
  const hue = p.hue || 0;
  const cache = new Map();
  const smooth = (e0, e1, x) => {
    const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  for (let i = 0; i < a.length; i += 4) {
    if (a[i + 3] === 0) continue;
    const key = ((a[i] >> 2) << 12) | ((a[i + 1] >> 2) << 6) | (a[i + 2] >> 2);
    let c = cache.get(key);
    if (!c) {
      let [h, s, l] = rgbToHsl(a[i], a[i + 1], a[i + 2]);
      l = Math.min(1, Math.max(0, (l - 0.5) * contrast + 0.5));
      const [r0, g0, b0] = hslToRgb(h + hue, Math.min(1, s * sat), l);
      const lum = (0.299 * r0 + 0.587 * g0 + 0.114 * b0) / 255;
      const kSh = (1 - smooth(0.06, 0.52, lum)) * shadowAmt;
      const kHi = smooth(0.52, 0.96, lum) * hiAmt;
      let r = r0 * (1 - kSh) + shadow[0] * kSh;
      let gg = g0 * (1 - kSh) + shadow[1] * kSh;
      let b = b0 * (1 - kSh) + shadow[2] * kSh;
      r = r * (1 - kHi) + hi[0] * kHi;
      gg = gg * (1 - kHi) + hi[1] * kHi;
      b = b * (1 - kHi) + hi[2] * kHi;
      c = [Math.min(255, r * exposure), Math.min(255, gg * exposure), Math.min(255, b * exposure)];
      cache.set(key, c);
    }
    a[i] = c[0];
    a[i + 1] = c[1];
    a[i + 2] = c[2];
  }
  g.putImageData(d, 0, 0);
  return canvas;
}

function shadeHex(hex, k) {
  const [r, g, b] = hexToRgbArr(hex);
  const f = (v) => Math.round(v * k).toString(16).padStart(2, '0');
  return `#${f(r)}${f(g)}${f(b)}`;
}

/** parâmetros por camada: fundo mais lavado, frente mais escura e contrastada */
function gradesFor(key, biome) {
  const hue = biome.art ? biome.art.hue : 0;
  const base = { hue, contrast: 1.04 };
  switch (key) {
    case 'sky':
      return { ...base, sat: 1.0, exposure: 1.0, shadowAmt: 0.14, hiAmt: 0.1 };
    case 'far':
      return { ...base, sat: 0.66, exposure: 0.97, shadowAmt: 0.3, hiAmt: 0.14, contrast: 0.96 };
    case 'mid':
      return { ...base, sat: 0.78, exposure: 0.94, shadowAmt: 0.34, hiAmt: 0.14 };
    case 'forest':
      return { ...base, sat: 0.86, exposure: 0.9, shadowAmt: 0.38, hiAmt: 0.12 };
    case 'near':
      return { ...base, sat: 0.92, exposure: 0.84, shadowAmt: 0.42, hiAmt: 0.1, contrast: 1.08 };
    case 'fore':
      return { ...base, sat: 0.9, exposure: 0.74, shadowAmt: 0.46, hiAmt: 0.08, contrast: 1.1 };
    case 'terrain':
      return { ...base, sat: 0.74, exposure: 0.9, shadowAmt: 0.4, hiAmt: 0.18, contrast: 1.06 };
    default:
      return base;
  }
}

// instância compartilhada (o Stage e a bola usam a mesma coleção de assets)
export const imagery = new Imagery();
