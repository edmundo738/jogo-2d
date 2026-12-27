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

/** escurece o corpo do bloco de cima para baixo (luz vem do alto) */
function bodyShade(canvas, topPx, shadow, amount = 0.5) {
  const g = canvas.getContext('2d');
  const d = g.getImageData(0, 0, canvas.width, canvas.height);
  const a = d.data;
  const h = canvas.height;
  const span = Math.max(1, h - topPx);
  for (let y = topPx; y < h; y++) {
    const t = Math.min(1, (y - topPx) / span);
    const k = Math.pow(t, 1.35) * amount;
    if (k <= 0.002) continue;
    for (let x = 0; x < canvas.width; x++) {
      const p = (y * canvas.width + x) * 4;
      if (a[p + 3] === 0) continue;
      a[p] = a[p] * (1 - k) + shadow[0] * k;
      a[p + 1] = a[p + 1] * (1 - k) + shadow[1] * k;
      a[p + 2] = a[p + 2] * (1 - k) + shadow[2] * k;
    }
  }
  g.putImageData(d, 0, 0);
  return canvas;
}

/** escurece as colunas das pontas do bloco: dá volume em vez de corte reto */
function edgeShade(canvas, px = 3, k = 0.66) {
  const g = canvas.getContext('2d');
  const d = g.getImageData(0, 0, canvas.width, canvas.height);
  const a = d.data;
  const w = canvas.width;
  for (let y = 0; y < canvas.height; y++) {
    for (let i = 0; i < px; i++) {
      const f = k + (1 - k) * (i / Math.max(1, px));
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
    if (key === 'terrain' && biome) {
      // terreno acompanha a paleta do bioma (musgo/rocha), sem perder o detalhe
      recolorCanvas(c, {
        hue: biome.art ? biome.art.hue : 0,
        sat: 0.9,
        light: 0.88,
        contrast: 1.05,
        haze: { color: hexToRgbArr(biome.accent || biome.atmos.color), amount: 0.1 },
      });
    } else {
      const grade = styleFor(key, biome);
      if (key !== 'rough') recolorCanvas(c, grade);
    }
    // camadas usadas como "moldura" deslizante: suaviza as bordas para não cortar troncos
    if (key === 'near' || key === 'fore') featherEdges(c, Math.round(c.width * 0.085));
    this.tinted.set(cacheKey, c);
    return c;
  }

  /**
   * Bloco de terreno montado com 3 faixas da tira original:
   *   topo  = musgo (0–18)              1:1, nunca repete
   *   miolo = rocha limpa (30–52)       repetida (sem musgo, sem raiz)
   *   base  = raízes penduradas (72–84) desenhada UMA vez, embaixo
   * Variação por plataforma: deslocamento horizontal + espelhamento.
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
    const flip = Math.abs(Math.round(seed)) % 3 === 0;
    if (flip) {
      g.translate(w, 0);
      g.scale(-1, 1);
    }
    const S = src.height / 85;
    const TOP = Math.round(18 * S);
    const ROCK0 = Math.round(30 * S);
    const ROCK1 = Math.round(52 * S);
    const ROOT0 = Math.round(72 * S);
    const rockH = Math.max(1, ROCK1 - ROCK0);
    const rootH = Math.max(1, src.height - ROOT0);
    const off = Math.abs(Math.round(seed * 37)) % Math.max(1, src.width);
    // segundo eixo: sem isto, todos os blocos mostravam as MESMAS camadas de
    // pedra à mesma altura — era a repetição que se notava.
    const offY = Math.abs(Math.round(seed * 53)) % Math.max(1, rockH);
    // uma chamada por LINHA (antes era uma por pixel: ~150 mil chamadas por bloco)
    const col = (sy, dy) => {
      const remain = src.width - off;
      if (remain >= w) g.drawImage(src, off, sy, w, 1, 0, dy, w, 1);
      else {
        g.drawImage(src, off, sy, remain, 1, 0, dy, remain, 1);
        g.drawImage(src, 0, sy, w - remain, 1, remain, dy, w - remain, 1);
      }
    };
    if (h <= Math.round(28 * S)) {
      // fina: musgo + lasca de pedra, direto da tira
      for (let y = 0; y < h; y++) col(Math.min(src.height - 1, y), y);
    } else {
      for (let y = 0; y < TOP; y++) col(Math.min(src.height - 1, y), y);
      // raízes penduradas 1:1 (mantém o alfa: elas ficam soltas sob a pedra)
      const rootPx = Math.min(rootH, Math.round(h * 0.42));
      const bodyEnd = h - rootPx;
      for (let y = TOP; y < bodyEnd; y++) col(ROCK0 + ((y - TOP + offY) % rockH), y);
      for (let y = bodyEnd; y < h; y++) col(src.height - rootPx + (y - bodyEnd), y);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);

    // ---- noite: a pedra que se joga acompanha o cenário escuro ----
    // multiply preserva o alfa, portanto as raízes soltas continuam soltas.
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = NOITE_TINTA;
    g.fillRect(0, 0, w, h);
    // a relva do topo é o verde mais saturado da tira: leva uma segunda tinta
    // fria só nela, senão à noite parece que está iluminada por um holofote
    g.fillStyle = '#8194bb';
    g.fillRect(0, 0, w, Math.min(h, TOP + 2));
    g.globalCompositeOperation = 'source-over';

    // ---- cada bloco é um pedaço de rocha diferente (não um carimbo) ----
    const tom = (Math.abs(Math.round(seed * 91)) % 7) / 6;        // 0..1
    g.globalCompositeOperation = tom > 0.5 ? 'lighter' : 'multiply';
    g.globalAlpha = 0.05 + Math.abs(tom - 0.5) * 0.10;
    g.fillStyle = tom > 0.5 ? '#8fa6d8' : '#1a2236';
    g.fillRect(0, 0, w, h);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';

    // ---- JUNTAS: dois blocos vizinhos nunca se colam sem transição ----
    // fenda escura de 2 px em cada ponta + 1 px de luz por dentro (a pedra
    // "quebra" ali), e o topo perde o brilho na emenda.
    for (const [x0, dir] of [[0, 1], [w - 3, -1]]) {
      const gr = g.createLinearGradient(x0, 0, x0 + 3 * dir, 0);
      gr.addColorStop(0, 'rgba(6,9,16,0.85)');
      gr.addColorStop(0.45, 'rgba(6,9,16,0.35)');
      gr.addColorStop(1, 'rgba(6,9,16,0)');
      g.fillStyle = gr;
      g.fillRect(Math.min(x0, x0 + 3 * dir), 0, 3, h);
      g.fillStyle = 'rgba(190,214,255,0.13)';
      g.fillRect(x0 + (dir > 0 ? 3 : 0), 0, 1, h);
    }

    if (biome) bodyShade(c, TOP, hexToRgbArr(biome.atmos.color), 0.5);
    return edgeShade(c, 3, 0.6);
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

/** grade de cor por camada e bioma — é aqui que as camadas "mudam de cor" */
function styleFor(key, biome) {
  if (!biome) return {};
  const haze = hexToRgbArr(biome.atmos.color);
  // deslocamento de matiz por bioma (0 = arte original, crepúsculo roxo/rosa)
  const hueShift = biome.art && biome.art.hue !== undefined ? biome.art.hue : 0;
  const byDepth = {
    sky: { sat: 1, light: 1, haze: { color: haze, amount: 0 } },
    far: { sat: 0.92, light: 1.02, haze: { color: haze, amount: 0.16 } },
    mid: { sat: 0.98, light: 0.96, haze: { color: haze, amount: 0.1 } },
    forest: { sat: 1.02, light: 0.92, haze: { color: haze, amount: 0.05 } },
    near: { sat: 1.05, light: 0.86, haze: { color: haze, amount: 0 } },
    fore: { sat: 1.05, light: 0.72, haze: { color: haze, amount: 0 } },
  };
  const base = byDepth[key] || {};
  return { hue: hueShift, contrast: 1.05, ...base };
}

// instância compartilhada (o Stage e a bola usam a mesma coleção de assets)
// cor da noite aplicada à pedra jogável (multiply): frio, escuro, mesmo valor
// em todos os biomas para o chão nunca "acender" mais que o céu
const NOITE_TINTA = '#4e6290';

export const imagery = new Imagery();
