// ROSTO CONTÍNUO DA BOLA (pintor)
//
// Lição tirada do projeto "Solve-Me-" (AnimeFacePainter): NÃO trocar bitmaps de
// expressão. Um rosto só, desenhado num canvas, com canais CONTÍNUOS:
//   abertura da pálpebra · arco do olho · inclinação/elevação da sobrancelha ·
//   olhar (pupila) · marcas (suor, lágrima, faísca, veia, espiral, X).
// Trocar imagem inteira faz o olho "pular" de forma inconsistente entre estados;
// animar parâmetros mantém o mesmo desenho e a mesma silhueta.
//
// A arte gerada (olho-base.png) continua sendo a base do olho aberto — o código
// só fecha a pálpebra por cima dela (destination-out) e desenha as sobrancelhas.

export const FACE_W = 512;
export const FACE_H = 320;

// olho base (320x200) posicionado no canvas do rosto
const ART_SCALE = 1.17;
const ART_OX = 69;
const ART_OY = 33;
const EYE_L = 151;
const EYE_R = 360;
const EYE_W = 128 * ART_SCALE;
const EYE_TOP = 102;
const EYE_BOT = 196;
const EYE_CY = (EYE_TOP + EYE_BOT) / 2;
const BROW_Y = EYE_TOP - 46;
const INK = '#1a0a14';
const IRIS = '#2f6ad0';

export const FACE_DEFAULTS = {
  mood: 'calm',
  time: 0,
  lid: 1,        // 1 = aberto, 0 = fechado
  arc: 0,        // curvatura do olho fechado (1 = arco feliz ^, -1 = apertado)
  browAngle: 0,  // -1 preocupado (ponta de dentro sobe) … +1 raiva (desce)
  browLift: 0,   // -1 levantada, +1 baixa
  lookX: 0,
  lookY: 0,
  eyeScale: 1,
  wink: 0,
  sweat: 0,
  tear: 0,
  sparkle: 0,
  vein: 0,
  spiral: 0,
  xEyes: 0,
  gloom: 0,
  squash: 0,
};

function canvas(w = FACE_W, h = FACE_H) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// traço manga que afina nas pontas
function tapered(g, ax, ay, bx, by, w0, w1, bend = 0, color = INK) {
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
    const tx = 2 * mt * (cx - ax) + 2 * t * (bx - cx);
    const ty = 2 * mt * (cy - ay) + 2 * t * (by - cy);
    const tl = Math.hypot(tx, ty) || 1;
    const half = (w0 + (w1 - w0) * t) / 2;
    pts.push([x + (-ty / tl) * half, y + (tx / tl) * half, x - (-ty / tl) * half, y - (tx / tl) * half]);
  }
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (const p of pts) g.lineTo(p[0], p[1]);
  for (let i = pts.length - 1; i >= 0; i--) g.lineTo(pts[i][2], pts[i][3]);
  g.closePath();
  g.fill();
}

// curvas desenhadas como polilinha (funciona em qualquer contexto 2D, inclusive stubs)
function quad(g, ax, ay, cx, cy, bx, by, n = 12) {
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const mt = 1 - t;
    g.lineTo(mt * mt * ax + 2 * mt * t * cx + t * t * bx, mt * mt * ay + 2 * mt * t * cy + t * t * by);
  }
}

function cubic(g, ax, ay, c1x, c1y, c2x, c2y, bx, by, n = 14) {
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const mt = 1 - t;
    g.lineTo(
      mt * mt * mt * ax + 3 * mt * mt * t * c1x + 3 * mt * t * t * c2x + t * t * t * bx,
      mt * mt * mt * ay + 3 * mt * mt * t * c1y + 3 * mt * t * t * c2y + t * t * t * by,
    );
  }
}

function drop(g, x, y, s = 1, color = '#8fd8ff') {
  g.save();
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x, y - 17 * s);
  cubic(g, x, y - 17 * s, x + 12 * s, y + 3 * s, x + 9 * s, y + 17 * s, x, y + 17 * s);
  cubic(g, x, y + 17 * s, x - 9 * s, y + 17 * s, x - 12 * s, y + 3 * s, x, y - 17 * s);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.beginPath();
  g.ellipse(x - 3 * s, y + 5 * s, 2.6 * s, 4.6 * s, -0.3, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function star(g, x, y, r, color = 'rgba(255,238,178,0.95)') {
  g.fillStyle = color;
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    tapered(g, x - Math.cos(a) * r, y - Math.sin(a) * r, x + Math.cos(a) * r, y + Math.sin(a) * r, 6, 1.2, 0, color);
  }
}

export class FacePainter {
  constructor(eyeImage = null) {
    this.canvas = canvas();
    this.g = this.canvas.getContext('2d');
    this.eyeLayer = canvas();          // olhos isolados: apagar pálpebra aqui é seguro
    this.eg = this.eyeLayer.getContext('2d');
    this.eye = eyeImage;
    this.lastKey = '';
    this.draw({ ...FACE_DEFAULTS });
  }

  setEyeImage(img) {
    this.eye = img;
    this.lastKey = '';
  }

  /**
   * Desenha o rosto. Só redesenha quando o estado "quantizado" muda
   * (truque do AnimeFacePainter: chave arredondada evita repintar 60x/s à toa).
   */
  draw(state = {}) {
    const s = { ...FACE_DEFAULTS, ...state };
    const q = (v, n) => Math.round(v * n);
    const key = [
      s.mood, q(s.lid, 14), q(s.arc, 10), q(s.browAngle, 30), q(s.browLift, 20),
      q(s.lookX, 20), q(s.lookY, 20), q(s.eyeScale, 20), q(s.sweat, 8), q(s.tear, 8), q(s.sparkle, 8),
      q(s.vein, 8), q(s.spiral, 8), q(s.xEyes, 8), q(s.gloom, 8), q(s.wink, 8), q(s.squash, 12),
    ].join(':');
    if (key === this.lastKey) return false;
    this.lastKey = key;
    try {
      this.paint(s);
    } catch (err) {
      // nunca deixa o rosto derrubar o jogo: desliga o pintor e segue sem rosto
      if (!this.warned) {
        this.warned = true;
        console.warn('rosto desativado (contexto 2D incompleto):', err?.message || err);
      }
      this.broken = true;
      return false;
    }
    return true;
  }

  paint(s) {

    const g = this.g;
    g.clearRect(0, 0, FACE_W, FACE_H);
    const squashShift = Math.max(-16, Math.min(18, s.squash * 26));
    const cy = EYE_CY + squashShift;
    const lx = s.lookX * 10;
    const ly = s.lookY * 8;


    // ---- olhos (camada própria, depois composta) ----
    const eg = this.eg;
    eg.clearRect(0, 0, FACE_W, FACE_H);
    if (s.xEyes > 0.5) {
      this.drawX(eg, EYE_L, cy);
      this.drawX(eg, EYE_R, cy);
    } else if (s.spiral > 0.5) {
      this.drawSpiral(eg, EYE_L, cy, s.time, 1);
      this.drawSpiral(eg, EYE_R, cy, s.time, -1);
    } else {
      this.drawEyes(eg, cy, s, lx, ly);
    }
    g.drawImage(this.eyeLayer, 0, 0);

    // ---- marcas ----
    if (s.tear > 0.05) {
      drop(g, EYE_L - 78, cy + 16, 0.7 * s.tear);
      drop(g, EYE_R + 78, cy + 16, 0.7 * s.tear);
    }
    if (s.sweat > 0.05) drop(g, EYE_R + 96, cy - 92, 0.85 * s.sweat);
    if (s.sparkle > 0.05) {
      star(g, EYE_R + 84, cy - 84, 22 * s.sparkle);
      star(g, EYE_L - 96, cy - 34, 12 * s.sparkle);
    }
    if (s.vein > 0.05) this.drawVein(g, EYE_L - 104, cy - 96, s.vein);

    // ---- sobrancelhas (por cima de tudo) ----
    this.drawBrow(g, EYE_L, cy - 92 + s.browLift * 18, s.browAngle, -1, s);
    this.drawBrow(g, EYE_R, cy - 92 + s.browLift * 18, s.browAngle, 1, s);
  }

  /* ------------------------------- camadas ------------------------------- */

  drawGloom(g, amt) {
    // vinheta radial (nada de retângulo aparecendo na bola)
    const grad = g.createRadialGradient(FACE_W * 0.5, FACE_H * 0.1, 10, FACE_W * 0.5, FACE_H * 0.1, FACE_W * 0.55);
    grad.addColorStop(0, `rgba(24,12,46,${0.5 * amt})`);
    grad.addColorStop(1, 'rgba(24,12,46,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, FACE_W, FACE_H);
  }

  /** linha da pálpebra superior em função de x (curva do olho) */
  lidCurve(cx, baseY, arc, halfW = EYE_W * 0.52) {
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const x = cx - halfW + t * halfW * 2;
      const bell = Math.sin(t * Math.PI); // 0 nas pontas, 1 no meio
      const y = baseY - arc * 34 * bell;
      pts.push([x, y]);
    }
    return pts;
  }

  /** desenha os dois olhos de uma vez: arte base única + pálpebra por olho */
  drawEyes(g, cy, s, lx, ly) {
    const openL = s.wink > 0.5 ? 0 : Math.max(0, Math.min(1, s.lid));
    const openR = Math.max(0, Math.min(1, s.lid));

    if (this.eye && (openL > 0.02 || openR > 0.02)) {
      const sc = Math.max(0.85, Math.min(1.25, s.eyeScale || 1));
      g.save();
      g.translate(FACE_W * 0.5 + lx, cy + ly);
      g.scale(sc, sc);
      g.translate(-FACE_W * 0.5, -cy);
      g.drawImage(this.eye, ART_OX, ART_OY + (cy - EYE_CY), 320 * ART_SCALE, 200 * ART_SCALE);
      g.restore();
    }
    this.applyLid(g, EYE_L, cy, openL, s);
    this.applyLid(g, EYE_R, cy, openR, s);
  }

  /** pálpebra: fecha o olho (apaga acima da curva) e redesenha a linha do cílio */
  applyLid(g, cx, cy, open, s) {
    const top = EYE_TOP + (cy - EYE_CY);
    const bot = EYE_BOT + (cy - EYE_CY);
    const h = bot - top;

    if (open < 0.35) {
      // olho fechado: um arco só (feliz ^ / apertado v)
      const pts = this.lidCurve(cx, top + h * 0.55, s.arc === 0 ? 0.12 : s.arc, EYE_W * 0.5);
      g.save();
      g.beginPath();
      g.rect(cx - EYE_W * 0.68, 0, EYE_W * 1.36, FACE_H);
      g.clip();
      g.clearRect(cx - EYE_W * 0.68, 0, EYE_W * 1.36, FACE_H);
      g.restore();
      g.save();
      g.strokeStyle = INK;
      g.lineWidth = 15;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(pts[0][0], pts[0][1]);
      for (const p of pts) g.lineTo(p[0], p[1]);
      g.stroke();
      g.restore();
      return;
    }

    if (open > 0.985) {
      // totalmente aberto: nada a apagar (mantém o cílio original da arte)
      this.drawLowerLidLine(g, cx, top, h);
      return;
    }

    const lidY = top - 18 + (1 - open) * (h + 18);
    const pts = this.lidCurve(cx, lidY, (s.arc || 0) * 0.35 + 0.12, EYE_W * 0.55);
    g.save();
    g.beginPath();
    g.moveTo(cx - EYE_W * 0.68, -8);
    g.lineTo(cx + EYE_W * 0.68, -8);
    g.lineTo(cx + EYE_W * 0.68, pts[pts.length - 1][1] + 6);
    for (let i = pts.length - 1; i >= 0; i--) g.lineTo(pts[i][0], pts[i][1] + 6);
    g.lineTo(cx - EYE_W * 0.68, pts[0][1] + 6);
    g.closePath();
    g.globalCompositeOperation = 'destination-out';
    g.fill();
    g.restore();

    g.save();
    g.strokeStyle = INK;
    g.lineWidth = 12;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (const p of pts) g.lineTo(p[0], p[1]);
    g.stroke();
    g.restore();
    this.drawLowerLidLine(g, cx, top, h);
  }

  /** linha clara da pálpebra inferior (dá volume ao olho sem depender da arte) */
  drawLowerLidLine(g, cx, top, h) {
    g.save();
    g.globalAlpha = 0.35;
    g.strokeStyle = '#ffd8e2';
    g.lineWidth = 5;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx - EYE_W * 0.26, top + h * 0.94);
    quad(g, cx - EYE_W * 0.26, top + h * 0.94, cx, top + h * 1.04, cx + EYE_W * 0.26, top + h * 0.94);
    g.stroke();
    g.restore();
  }

  drawBrow(g, cx, y, angle, side, s) {
    const tilt = angle * 26;
    const len = 96;
    const thick = angle > 0.35 ? 16 : 13;
    const inner = { x: cx - side * len * 0.5, y: y + tilt * 0.5 };
    const outer = { x: cx + side * len * 0.5, y: y - tilt * 0.5 };
    tapered(g, inner.x, inner.y, outer.x, outer.y, thick, thick * 0.3, -8);
    tapered(g, inner.x, inner.y, inner.x - side * 18, inner.y + thick * 0.24, thick * 0.9, 2, 2);
  }

  drawX(g, cx, cy) {
    g.save();
    g.strokeStyle = INK;
    g.lineWidth = 12;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx - 34, cy - 30);
    g.lineTo(cx + 34, cy + 30);
    g.moveTo(cx + 34, cy - 30);
    g.lineTo(cx - 34, cy + 30);
    g.stroke();
    g.restore();
  }

  drawSpiral(g, cx, cy, time, dir) {
    g.save();
    g.translate(cx, cy);
    g.rotate(time * 5 * dir);
    g.strokeStyle = '#14203a';
    g.lineWidth = 9;
    g.lineCap = 'round';
    g.beginPath();
    for (let a = 0; a < Math.PI * 4.2; a += 0.24) {
      const r = 3 + a * 3.4;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (a === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.stroke();
    g.restore();
  }

  drawVein(g, x, y, amt) {
    g.save();
    g.globalAlpha = Math.min(1, amt);
    g.strokeStyle = '#ff4d6d';
    g.lineWidth = 7;
    g.lineCap = 'round';
    for (const [dx, dy] of [[0, 0], [16, -6], [-14, -8], [4, 14]]) {
      g.beginPath();
      g.moveTo(x + dx - 10, y + dy - 10);
      g.lineTo(x + dx + 10, y + dy + 10);
      g.stroke();
    }
    g.restore();
  }

  drawFallbackEye(g, cx, cy, open) {
    // usado só se o PNG do olho não carregar: olho simples mas consistente
    g.save();
    g.fillStyle = '#fdf6ff';
    g.strokeStyle = INK;
    g.lineWidth = 10;
    g.beginPath();
    g.ellipse(cx, cy, EYE_W * 0.46, (EYE_BOT - EYE_TOP) * 0.44 * open, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = IRIS;
    g.beginPath();
    g.ellipse(cx, cy, 26 * open, 30 * open, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#101226';
    g.beginPath();
    g.ellipse(cx, cy, 12 * open, 14 * open, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.ellipse(cx - 8, cy - 10 * open, 6, 7, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
}

export { EYE_L, EYE_R, EYE_TOP, EYE_BOT, EYE_CY, BROW_Y, INK };

/** Carrega o olho base gerado. Sem `Image` (testes headless) devolve null. */
export async function loadFaceEye(url) {
  if (typeof Image === 'undefined') return null;
  const src = url || new URL('../assets/olho-base.png', import.meta.url).href;
  return new Promise((resolve) => {
    const img = new Image();
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      resolve(v);
    };
    const timer = setTimeout(() => finish(null), 4000);
    img.onload = () => {
      clearTimeout(timer);
      finish(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      finish(null);
    };
    img.src = src;
  });
}
