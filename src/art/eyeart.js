// CAMADA DE OLHOS / EXPRESSÕES (asset separado do corpo da bola)
//
// Os olhos vêm de 5 imagens geradas (base, feliz, dor, tonto, choque), recortadas
// com fundo transparente. Aqui elas viram um CONJUNTO DE EXPRESSÕES do jogo:
// cada expressão é um canvas 320x200 com as sobrancelhas, pálpebras e marcas
// desenhadas por código (tinta manga: traço fino nas pontas, grosso no meio).
//
// Isso deixa a sobrancelha — que é o que mais carrega emoção no manga — animável
// e consistente entre todas as expressões, enquanto o desenho do olho continua
// sendo arte de verdade.
//
// Padrões tirados do estudo das folhas de referência:
//   sobrancelha reta            → neutro
//   sobrancelha descendo ao centro (V) → raiva / foco
//   sobrancelha subindo ao centro (Λ)  → tristeza / preocupação
//   sobrancelha alta e arqueada        → surpresa
//   pálpebra superior baixa e reta     → smug / cansaço
//   pálpebra apertada em V             → dor
//   olho fechado em arco ^             → feliz
//   pupila mínima                      → choque
//   espiral                            → tonto

const SRC = {
  base: 'base',
  happy: 'feliz',
  pain: 'dor',
  dizzy: 'tonto',
  shock: 'choque',
};

const eyeUrl = (name) => new URL(`../assets/olho-${SRC[name] || 'base'}.png`, import.meta.url).href;

export const EYE_URLS = {
  base: eyeUrl('base'),
  happy: eyeUrl('happy'),
  pain: eyeUrl('pain'),
  dizzy: eyeUrl('dizzy'),
  shock: eyeUrl('shock'),
};

export const EYE_W = 320;
export const EYE_H = 200;

const INK = '#1a0a14';
const INK_SOFT = 'rgba(26,10,20,0.72)';
const TEAR = '#8fd8ff';

/* --------------------------------- helpers --------------------------------- */

function canvas(w = EYE_W, h = EYE_H) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// traço manga afinando nas pontas (polígono em curva quadrática)
function tapered(g, ax, ay, bx, by, w0, w1, bend = 0) {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const cx = (ax + bx) / 2 + nx * bend;
  const cy = (ay + by) / 2 + ny * bend;
  const N = 14;
  const pts = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const mt = 1 - t;
    const x = mt * mt * ax + 2 * mt * t * cx + t * t * bx;
    const y = mt * mt * ay + 2 * mt * t * cy + t * t * by;
    // tangente
    const tx = 2 * mt * (cx - ax) + 2 * t * (bx - cx);
    const ty = 2 * mt * (cy - ay) + 2 * t * (by - cy);
    const tl = Math.hypot(tx, ty) || 1;
    const half = (w0 + (w1 - w0) * t) / 2;
    pts.push({ x: x + (-ty / tl) * half, y: y + (tx / tl) * half, x2: x - (-ty / tl) * half, y2: y - (tx / tl) * half });
  }
  g.beginPath();
  g.moveTo(pts[0].x, pts[0].y);
  for (const p of pts) g.lineTo(p.x, p.y);
  for (let i = pts.length - 1; i >= 0; i--) g.lineTo(pts[i].x2, pts[i].y2);
  g.closePath();
  g.fill();
}

/**
 * Sobrancelha: `tilt` negativo desce a ponta de fora (raiva),
 * positivo levanta (tristeza/preocupação). `y` é o centro vertical.
 */
function brow(g, side, x, y, len = 78, thick = 14, tilt = 0, lift = 0, color = INK, arch = -9) {
  // tilt > 0 = ponta de dentro desce (raiva/foco); tilt < 0 = ponta de dentro sobe (preocupação)
  const dir = side === 'l' ? -1 : 1; // ponta externa
  const inner = { x: x - dir * len * 0.5, y: y + lift + tilt * 0.5 };
  const outer = { x: x + dir * len * 0.5, y: y + lift - tilt * 0.5 };
  g.fillStyle = color;
  tapered(g, inner.x, inner.y, outer.x, outer.y, thick, thick * 0.32, arch);
  // tufinho da ponta interna (dá o peso manga)
  tapered(g, inner.x, inner.y, inner.x - dir * len * 0.2, inner.y + thick * 0.25, thick * 0.95, 2, tilt * 0.2);
}

function tearDrop(g, x, y, s = 1) {
  g.save();
  g.fillStyle = TEAR;
  g.beginPath();
  g.moveTo(x, y - 16 * s);
  g.bezierCurveTo(x + 11 * s, y + 2 * s, x + 8 * s, y + 16 * s, x, y + 16 * s);
  g.bezierCurveTo(x - 8 * s, y + 16 * s, x - 11 * s, y + 2 * s, x, y - 16 * s);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.beginPath();
  g.ellipse(x - 3 * s, y + 5 * s, 2.6 * s, 4.4 * s, -0.3, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function crossEyes(g) {
  g.strokeStyle = INK;
  g.lineCap = 'round';
  g.lineWidth = 13;
  for (const cx of [88, 232]) {
    g.beginPath();
    g.moveTo(cx - 34, 62);
    g.lineTo(cx + 34, 128);
    g.moveTo(cx + 34, 62);
    g.lineTo(cx - 34, 128);
    g.stroke();
  }
}

function sweat(g, x = 258, y = 52, s = 1) {
  g.save();
  g.globalAlpha = 0.95;
  tearDrop(g, x, y, s * 1.15);
  g.restore();
}

/* ------------------------------ montagem do set ------------------------------ */

// posições reais dos olhos dentro do canvas 320x200 (medidas dos assets)
const EYE = { lx: 70, rx: 249, cy: 100, top: 59, bot: 139, w: 128 };
const BROW_Y = 50;

function drawBase(g, img) {
  if (img) g.drawImage(img, 0, 0, EYE_W, EYE_H);
}

function brows(g, { y = BROW_Y, len = 106, thick = 13, tiltL = -4, tiltR = -4, lift = 0, color = INK } = {}) {
  brow(g, 'l', EYE.lx - 2, y, len, thick, tiltL, lift, color);
  brow(g, 'r', EYE.rx + 2, y, len, thick, tiltR, lift, color);
}

// apaga a metade de cima do olho e desenha a pálpebra (smug/cansado)
function lidHalf(g, cx, keep = 100) {
  g.save();
  g.beginPath();
  g.rect(cx - EYE.w / 2 - 6, 0, EYE.w + 12, keep);
  g.clip();
  g.clearRect(cx - EYE.w / 2 - 8, 0, EYE.w + 16, keep);
  g.restore();
  g.fillStyle = INK;
  tapered(g, cx - 60, keep, cx + 60, keep, 9, 9, -13);
  tapered(g, cx - 60, keep, cx - 74, keep - 14, 6, 1.5, 0);
  tapered(g, cx + 60, keep, cx + 74, keep - 14, 6, 1.5, 0);
}

// fecha o olho direito com um arco (piscadinha)
function coverRight(g) {
  g.save();
  g.beginPath();
  g.rect(168, 0, EYE_W - 168, EYE_H);
  g.clip();
  g.clearRect(164, 0, EYE_W - 164, EYE_H);
  g.restore();
  g.fillStyle = INK;
  const cx = EYE.rx;
  tapered(g, cx - 56, EYE.cy + 6, cx + 56, EYE.cy + 6, 14, 14, -28);
  tapered(g, cx - 56, EYE.cy + 6, cx - 72, EYE.cy - 10, 7, 1.5, 0);
  tapered(g, cx + 56, EYE.cy + 6, cx + 74, EYE.cy - 12, 7, 1.5, 0);
  // cílios
  tapered(g, cx + 58, EYE.cy - 2, cx + 78, EYE.cy - 22, 5, 1, 4);
  tapered(g, cx + 40, EYE.cy - 8, cx + 52, EYE.cy - 28, 4, 1, 4);
}

/**
 * Constrói o conjunto de expressões. `imgs` = { base, happy, pain, dizzy, shock }.
 * Todas as expressões saem no mesmo canvas 320x200, alinhadas, prontas para
 * virar textura (o resto do código só troca a textura).
 */
export function makeEyeSetArt(imgs = {}) {
  const set = {};
  const mk = (fn) => {
    const c = canvas();
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = true;
    fn(g, c);
    return c;
  };
  const squash = (g, sy) => {
    g.translate(0, EYE_H * 0.5);
    g.scale(1, sy);
    g.translate(0, -EYE_H * 0.5);
  };

  // ---------- neutro
  set.normal = mk((g) => {
    drawBase(g, imgs.base);
    brows(g, { y: 46, tiltL: 0, tiltR: 0 });
  });

  // ---------- piscar: arte base achatada + linha da pálpebra
  set.blink = mk((g) => {
    g.save();
    squash(g, 0.15);
    drawBase(g, imgs.base);
    g.restore();
    g.fillStyle = INK;
    tapered(g, EYE.lx - 58, EYE.cy, EYE.lx + 58, EYE.cy, 10, 10, -12);
    tapered(g, EYE.rx - 58, EYE.cy, EYE.rx + 58, EYE.cy, 10, 10, -12);
    tapered(g, EYE.lx + 58, EYE.cy, EYE.lx + 72, EYE.cy - 12, 6, 1.5, 0);
    tapered(g, EYE.rx + 58, EYE.cy, EYE.rx + 72, EYE.cy - 12, 6, 1.5, 0);
    brows(g, { y: 44, tiltL: 1, tiltR: 1 });
  });

  // ---------- foco (mirando/carregando): olho apertado + sobrancelha em V
  set.focus = mk((g) => {
    g.save();
    squash(g, 0.84);
    drawBase(g, imgs.base);
    g.restore();
    brows(g, { y: 47, thick: 15, tiltL: 16, tiltR: 16 });
  });

  // ---------- decidido (carga cheia): sobrancelha colada no olho + faísca
  set.determined = mk((g) => {
    g.save();
    squash(g, 0.86);
    drawBase(g, imgs.base);
    g.restore();
    brows(g, { y: 49, len: 84, thick: 18, tiltL: 22, tiltR: 22 });
    g.fillStyle = 'rgba(255,236,170,0.95)';
    tapered(g, 296, 62, 314, 44, 7, 1, 0);
    tapered(g, 296, 62, 310, 72, 6, 1, 0);
  });

  // ---------- feliz: arcos ^ ^ da arte + sobrancelha levantada
  set.happy = mk((g) => {
    drawBase(g, imgs.happy);
    brows(g, { y: 42, len: 76, thick: 12, tiltL: -9, tiltR: -9 });
  });

  // ---------- gargalhada (combo): olhos felizes + brilhos
  set.grin = mk((g) => {
    drawBase(g, imgs.happy);
    brows(g, { y: 38, len: 78, thick: 13, tiltL: -11, tiltR: -11 });
    g.fillStyle = 'rgba(255,240,180,0.95)';
    for (const [x, y, sc] of [[34, 64, 1], [292, 70, 0.85], [278, 148, 0.6]]) {
      tapered(g, x - 12 * sc, y, x + 12 * sc, y, 5 * sc, 1, 0);
      tapered(g, x, y - 12 * sc, x, y + 12 * sc, 5 * sc, 1, 0);
    }
  });

  // ---------- dor: olho apertado da arte + sobrancelha subindo ao centro
  set.hurt = mk((g) => {
    drawBase(g, imgs.pain);
    brows(g, { y: 48, thick: 13, tiltL: -15, tiltR: -15 });
    tearDrop(g, 300, EYE.cy + 6, 0.8);
  });

  // ---------- choque: olho enorme, pupila mínima, sobrancelha no céu
  set.shock = mk((g) => {
    drawBase(g, imgs.shock);
    brows(g, { y: 34, len: 74, thick: 11, tiltL: -2, tiltR: -2 });
  });

  // ---------- tonto: espirais + sobrancelha mole
  set.dizzy = mk((g) => {
    drawBase(g, imgs.dizzy);
    brows(g, { y: 46, thick: 12, tiltL: 7, tiltR: -5, color: INK_SOFT });
  });

  // ---------- smug (acertou em cheio): pálpebra baixa
  set.smug = mk((g) => {
    drawBase(g, imgs.base);
    lidHalf(g, EYE.lx, EYE.cy);
    lidHalf(g, EYE.rx, EYE.cy);
    brows(g, { y: 42, thick: 13, tiltL: 4, tiltR: -8 });
  });

  // ---------- nervoso (vida baixa): olho arregalado + gota de suor
  set.nervous = mk((g) => {
    g.save();
    squash(g, 0.95);
    drawBase(g, imgs.base);
    g.restore();
    brows(g, { y: 46, thick: 13, tiltL: -16, tiltR: -16 });
    sweat(g, 268, 40, 0.85);
  });

  // ---------- piscadinha
  set.wink = mk((g) => {
    drawBase(g, imgs.base);
    coverRight(g);
    brows(g, { y: 44, tiltL: 0, tiltR: -7 });
  });

  // ---------- morto: X nos olhos
  set.dead = mk((g) => {
    g.save();
    g.beginPath();
    g.rect(EYE.lx - 74, EYE.cy - 46, 148, 92);
    g.rect(EYE.rx - 74, EYE.cy - 46, 148, 92);
    g.clip();
    g.clearRect(0, 0, EYE_W, EYE_H);
    g.restore();
    g.save();
    g.globalAlpha = 0.92;
    g.strokeStyle = '#2b0714';
    g.lineCap = 'round';
    g.lineWidth = 12;
    for (const cx of [EYE.lx, EYE.rx]) {
      g.beginPath();
      g.moveTo(cx - 30, EYE.cy - 26);
      g.lineTo(cx + 30, EYE.cy + 26);
      g.moveTo(cx + 30, EYE.cy - 26);
      g.lineTo(cx - 30, EYE.cy + 26);
      g.stroke();
    }
    g.restore();
    brows(g, { y: 46, thick: 12, tiltL: 8, tiltR: -8, color: INK_SOFT });
  });

  return set;
}

/** Carrega as 5 imagens de olho. Em ambiente sem `Image` devolve null (usa o procedural). */
export async function loadEyeArt(timeout = 4000) {
  if (typeof Image === 'undefined') return null;
  const wait = (url) =>
    new Promise((resolve, reject) => {
      const img = new Image();
      let done = false;
      const finish = (fn, v) => {
        if (done) return;
        done = true;
        fn(v);
      };
      const timer = setTimeout(() => finish(reject, new Error(`olhos: tempo esgotado ${url}`)), timeout);
      img.onload = () => {
        clearTimeout(timer);
        finish(resolve, img);
      };
      img.onerror = () => {
        clearTimeout(timer);
        finish(reject, new Error(`olhos: falhou ${url}`));
      };
      img.src = url;
    });
  try {
    const [base, happy, pain, dizzy, shock] = await Promise.all(Object.values(EYE_URLS).map(wait));
    return makeEyeSetArt({ base, happy, pain, dizzy, shock });
  } catch (err) {
    console.warn('camada de olhos indisponível, usando pixel art:', err?.message || err);
    return null;
  }
}

/** Lista canônica — usada pelos testes para garantir que nada falta. */
export const EXPRESSIONS = [
  'normal', 'blink', 'happy', 'grin', 'focus', 'determined', 'smug',
  'hurt', 'shock', 'dizzy', 'nervous', 'wink', 'dead',
];
