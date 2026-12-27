// ROSTO DA BOLA — porte do AnimeFacePainter do projeto "Solve-Me-"
// (src/game/faceRenderer.ts, branch arena/fb6ce274-solve-me), adaptado para JS,
// para as nossas cores (íris azul) e para a bola vermelha.
//
// O que veio de lá, linha por linha de ideia:
//  · olho desenhado por CONTORNO BEZIER (traceEyeContour) preenchido de branco,
//    com clip para íris/pupila/brilho e o cílio grosso refeito por cima
//  · parâmetros por humor: rx, ry, topClip, botClip, pupilScale, slant, olhar fixo
//  · sobrancelha com rotação (grau de raiva) + deslocamento vertical
//  · marcas de ação (sombra sob o olho, risquinhos entre as sobrancelhas)
//  · boca por humor (aqui reduzida e opcional: bola com boca é fofa, mas é gosto)
//  · redesenho só quando a chave quantizada muda
//
// Diferença consciente: íris azul (#2f6ad0) em vez do marrom deles, porque é a
// identidade que a bola já tinha no jogo, e as curvas são amostradas em polilinha
// (funciona em qualquer contexto 2D, inclusive nos testes headless).

export const FACE_W = 512;
export const FACE_H = 320;

const INK = '#1E1612';
const SCLERA = '#FFFDF8';
const IRIS = '#2f6ad0';
const IRIS_DARK = '#16307a';
const PUPIL = '#0d1024';
const LEFT_X = 156;
const RIGHT_X = 356;
const EYE_Y = 132;
// Olhos maiores: tudo do par de olhos (formas, sobrancelhas, marcas) é desenhado
// dentro de um zoom em torno da linha dos olhos. Sem isso a cara vira "pontinho"
// na bola de 6% da altura do ecrã.
const EYE_ZOOM = 1.24;
const EYE_STRETCH = 1.12; // olho mais alto (vertical tem espaço; horizontal esbarra na borda)
const MOUTH_Y = 240;

export const FACE_DEFAULTS = {
  mood: 'calm',
  time: 0,
  blink: 0,
  pupilX: 0,
  pupilY: 0,
  browAngle: 0,
  browLift: 0,
  squashY: 1,
  sweat: 0,
  tear: 0,
  sparkle: 0,
  vein: 0,
  withMouth: true,
  alpha: 1,
};

/* ----------------------------- curvas em polilinha ----------------------------- */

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

function roundRectPath(g, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + rr, y);
  g.lineTo(x + w - rr, y);
  quad(g, x + w - rr, y, x + w, y, x + w, y + rr, 4);
  g.lineTo(x + w, y + h - rr);
  quad(g, x + w, y + h - rr, x + w, y + h, x + w - rr, y + h, 4);
  g.lineTo(x + rr, y + h);
  quad(g, x + rr, y + h, x, y + h, x, y + h - rr, 4);
  g.lineTo(x, y + rr);
  quad(g, x, y + rr, x, y, x + rr, y, 4);
  g.closePath();
}

/** elipse aproximada por polilinha (contextos sem ellipse()) */
function ellipsePath(g, cx, cy, rx, ry, rot = 0) {
  const N = 26;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  g.beginPath();
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    const x = Math.cos(a) * rx;
    const y = Math.sin(a) * ry;
    const px = cx + x * cos - y * sin;
    const py = cy + x * sin + y * cos;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.closePath();
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** aplica o zoom dos olhos em torno da linha dos olhos (centro horizontal do rosto) */
function zoomEyes(g, k = EYE_ZOOM) {
  g.translate(FACE_W / 2, EYE_Y);
  g.scale(k, k);
  g.translate(-FACE_W / 2, -EYE_Y);
}

/* ---------------------------------- pintor ---------------------------------- */

export class FacePainter {
  constructor(opts = {}) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = FACE_W;
    this.canvas.height = FACE_H;
    this.g = this.canvas.getContext('2d');
    this.lastKey = '';
    this.withMouth = opts.withMouth !== false;
    this.broken = false;
    this.mouthScale = opts.mouthScale ?? 0.95;
    this.draw({ ...FACE_DEFAULTS });
  }

  /** só redesenha quando algo visível muda (chave quantizada, como no original) */
  draw(state = {}) {
    const s = { ...FACE_DEFAULTS, ...state };
    const q = (v, n) => Math.round((v || 0) * n);
    const key = [
      s.mood, s.eyeMood || '', q(s.spin || 0, 32), q(s.blink, 14), q(s.pupilX, 18), q(s.pupilY, 18),
      q(s.browAngle, 24), q(s.browLift, 12), q(s.squashY, 16),
      q(s.sweat, 8), q(s.tear, 8), q(s.sparkle, 8), q(s.vein, 8),
      s.withMouth ? 1 : 0,
      q(s.alpha ?? 1, 24),
      (s.mood === 'dizzy' || s.mood === 'nervous') ? Math.floor(s.time * 14) : 0,
    ].join(':');
    if (key === this.lastKey) return false;
    this.lastKey = key;
    try {
      this.paint(s);
      return true;
    } catch (err) {
      if (!this.warned) {
        this.warned = true;
        console.warn('rosto desativado (contexto 2D incompleto):', err?.message || err);
      }
      this.broken = true;
      return false;
    }
  }

  paint(s) {
    const g = this.g;
    const W = FACE_W;
    const H = FACE_H;
    g.clearRect(0, 0, W, H);
    // transparência do rosto inteiro (a bola rola e a cara desvanece)
    this._alpha = clamp(s.alpha ?? 1, 0, 1);
    g.globalAlpha = this._alpha;

    // ROLAGEM: o rosto gira DENTRO do desenho (é uma decalque na bola, não um
    // adesivo flutuando). O canvas tem margem: 360° não corta os olhos.
    const spin = s.spin || 0;
    g.save();
    if (spin) {
      g.translate(W / 2, H / 2);
      g.rotate(spin);
      g.translate(-W / 2, -H / 2);
    }

    const squashShift = clamp((1 - s.squashY) * 26, -12, 14);
    const eyeY = EYE_Y + squashShift;

    this.drawEyePairs(s, eyeY, squashShift);
    if (this.withMouth) this.drawMouth(g, s, squashShift);
    this.drawMarks(g, s, eyeY);
    g.restore();
    g.globalAlpha = 1;
  }

  /** compatibilidade: pinta só o par de olhos */
  drawEyePairs(s, eyeY, squashShift) {
    this.drawEyePair(this.g, s, eyeY, squashShift);
  }

  /* ------------------------------- camadas ------------------------------- */

  drawEyePair(g, s, eyeY, squashShift) {
    g.save();
    zoomEyes(g);
    this._drawEyePair(g, s, eyeY);
    g.restore();
  }

  _drawEyePair(g, s, eyeY) {
    // `eyeMood` deixa o olho reagir (><) sem trocar a boca/sobrancelha do humor
    const mood = s.eyeMood || s.mood;
    const leftX = LEFT_X;
    const rightX = RIGHT_X;
    const blink = clamp(s.blink || 0, 0, 1);

    // ---- OLHO FECHADO (piscada, rolagem, vento) ----
    // Importa a LEGIBILIDADE na escala real do jogo (~46 px de bola): um risco de
    // 13 px no canvas de 512 virava 1 px na tela e ninguém lia "olho fechado".
    // Agora são duas pálpebras grossas + cílios.
    if (blink > 0.72 && mood !== 'land' && mood !== 'hurt' && mood !== 'dead') {
      const vezes = [];
      for (const cx of [leftX, rightX]) {
        vezes.push(cx);
        g.save();
        g.strokeStyle = INK;
        g.lineCap = 'round';
        g.lineJoin = 'round';
        // pálpebra: arco cheio, que fecha por cima do olho
        g.lineWidth = 27;
        g.beginPath();
        g.moveTo(cx - 84, eyeY + 16);
        quad(g, cx - 84, eyeY + 16, cx, eyeY - 40, cx + 84, eyeY + 16);
        g.stroke();
        // cílios nas pontas: o que faz ler "olho fechado" e não "sobrancelha"
        g.lineWidth = 16;
        for (const [ax, ay, bx, by] of [
          [-84, 16, -104, 2],
          [84, 16, 104, 2],
        ]) {
          g.beginPath();
          g.moveTo(cx + ax, eyeY + ay);
          g.lineTo(cx + bx, eyeY + by);
          g.stroke();
        }
        g.restore();
      }
      // brilho baixinho sob a pálpebra (dá volume, não parece olho aberto)
      g.save();
      g.globalAlpha = (this._alpha ?? 1) * 0.5;
      g.strokeStyle = '#ffffff';
      g.lineWidth = 7;
      g.lineCap = 'round';
      for (const cx of vezes) {
        g.beginPath();
        g.moveTo(cx - 54, eyeY - 2);
        quad(g, cx - 54, eyeY - 2, cx, eyeY - 30, cx + 54, eyeY - 2);
        g.stroke();
      }
      g.restore();
      this.drawBrows(g, s.browAngle, s.browLift, leftX, rightX, eyeY - 88);
      return;
    }

    // ---- piscadinha: esquerda aberta, direita fechada
    if (mood === 'wink') {
      g.save();
      g.strokeStyle = INK;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      // olho fechado = mesmo arco da piscada, 4 px mais baixo e com cílios
      g.lineWidth = 20;
      g.beginPath();
      g.moveTo(rightX - 84, eyeY + 22);
      quad(g, rightX - 84, eyeY + 22, rightX - 2, eyeY - 40, rightX + 78, eyeY + 2);
      g.stroke();
      // cílio só na ponta de fora: é o que faz ler "piscadinha" e não "sobrancelha"
      g.lineWidth = 13;
      for (const [ax, ay, bx, by] of [
        [78, 2, 98, -18],
        [70, 12, 92, 18],
      ]) {
        g.beginPath();
        g.moveTo(rightX + ax, eyeY + ay);
        g.lineTo(rightX + bx, eyeY + by);
        g.stroke();
      }
      g.restore();
      this.drawClippedEye(g, leftX, eyeY, 74, 64, 0.2, 0.06, s.pupilX * 10, s.pupilY * 8, 0.95, 0.1, true);
      this.drawBrows(g, -0.12, -6, leftX, rightX, eyeY - 88);
      return;
    }

    // ---- morto: X
    if (mood === 'dead') {
      g.save();
      g.strokeStyle = INK;
      g.lineWidth = 17;
      g.lineCap = 'round';
      for (const cx of [leftX, rightX]) {
        g.beginPath();
        g.moveTo(cx - 46, eyeY - 42);
        g.lineTo(cx + 46, eyeY + 42);
        g.moveTo(cx + 46, eyeY - 42);
        g.lineTo(cx - 46, eyeY + 42);
        g.stroke();
      }
      g.restore();
      this.drawBrows(g, 0.16, 8, leftX, rightX, eyeY - 88);
      return;
    }

    // ---- dor: olhos apertados "> <" (do original: mood 'land')
    if (mood === 'hurt') {
      g.save();
      g.strokeStyle = INK;
      g.lineWidth = 19;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(leftX - 64, eyeY - 44);
      g.lineTo(leftX + 54, eyeY + 2);
      g.lineTo(leftX - 64, eyeY + 44);
      g.stroke();
      g.beginPath();
      g.moveTo(rightX + 64, eyeY - 44);
      g.lineTo(rightX - 54, eyeY + 2);
      g.lineTo(rightX + 64, eyeY + 44);
      g.stroke();
      g.restore();
      this.drawBrows(g, -0.34, 14, leftX, rightX, eyeY - 82);
      return;
    }

    // ---- tonto: espirais girando
    if (mood === 'dizzy') {
      for (const [i, cx] of [leftX, rightX].entries()) {
        g.save();
        g.fillStyle = SCLERA;
        g.strokeStyle = INK;
        g.lineWidth = 13;
        ellipsePath(g, cx, eyeY, 74, 74);
        g.fill();
        g.stroke();
        g.translate(cx, eyeY);
        g.rotate(s.time * 7 * (i === 0 ? 1 : -1));
        g.strokeStyle = INK;
        g.lineWidth = 11;
        g.lineCap = 'round';
        g.beginPath();
        for (let a = 0; a < Math.PI * 4.2; a += 0.2) {
          const r = 4 + a * 3.6;
          const px = Math.cos(a) * r;
          const py = Math.sin(a) * r;
          if (a === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.stroke();
        g.restore();
      }
      this.drawBrows(g, -0.06, 4, leftX, rightX, eyeY - 88);
      return;
    }

    // ---- força/raiva contida: os dois olhos apertados (parâmetros 'angry' do original)
    //      (o "> <" fica só para a dor, senão as duas caras ficam iguais)
    if (mood === 'determined') {
      const sc = Math.max(0.15, 1 - blink * 0.85);
      for (const [i, cx] of [leftX, rightX].entries()) {
        this.drawClippedEye(g, cx, eyeY, 76, 70 * sc, 0.34, 0.04, s.pupilX * 14, s.pupilY * 10, 0.82, i === 0 ? 0.36 : -0.36, true);
      }
      this.drawActionAccents(g, 'effort', leftX, rightX, eyeY);
      this.drawBrows(g, -0.4, 8, leftX, rightX, eyeY - 88);
      return;
    }

    // ---- olhos geométricos normais (calm / focused / happy / smug / shock / nervous)
    const scaleY = Math.max(0.15, 1 - blink * 0.85);
    let rx = 76;
    let ry = 66 * scaleY;
    let topClip = 0.22;
    let botClip = 0.06;
    let pupilScale = 0.94;
    let slant = 0.1;
    let jx = s.pupilX * 20;
    let jy = s.pupilY * 14 + 2;
    let showLowerCatch = true;

    if (mood === 'laugh' || mood === 'happy' || mood === 'grin') {
      rx = 76;
      ry = 74 * scaleY;
      topClip = 0;
      botClip = 0.2;
      pupilScale = 1.08;
      slant = 0.06;
      jy = s.pupilY * 10;
    } else if (mood === 'smug') {
      rx = 74;
      ry = 64 * scaleY;
      topClip = 0.44;
      botClip = 0.02;
      slant = 0;
      pupilScale = 0.88;
      jx = Math.sin(s.time * 0.85) * 20;
      jy = 6;
    } else if (mood === 'shock') {
      rx = 80;
      ry = 80 * scaleY;
      topClip = 0;
      botClip = 0;
      pupilScale = 0.42;
      slant = 0.06;
      showLowerCatch = false;
    } else if (mood === 'nervous') {
      rx = 80;
      ry = 78 * scaleY;
      topClip = 0.02;
      botClip = 0;
      pupilScale = 0.36;
      jx = s.pupilX * 12 + Math.sin(s.time * 40) * 6;
      jy = s.pupilY * 10 + Math.cos(s.time * 33) * 5;
      showLowerCatch = false;
    } else if (mood === 'focused') {
      rx = 76;
      ry = 62 * scaleY;
      topClip = 0.28;
      botClip = 0.08;
      slant = 0.24;
      pupilScale = 0.88;
    }

    this.drawClippedEye(g, leftX, eyeY, rx, ry, topClip, botClip, jx, jy, pupilScale, slant, showLowerCatch);
    this.drawClippedEye(g, rightX, eyeY, rx, ry, topClip, botClip, jx, jy, pupilScale, -slant, showLowerCatch);

    this.drawActionAccents(g, mood, leftX, rightX, eyeY);
    this.drawBrows(g, s.browAngle, s.browLift, leftX, rightX, eyeY - 88);
  }

  drawActionAccents(g, mood, leftX, rightX, eyeY) {
    const isIntense = mood === 'effort' || mood === 'determined' || mood === 'hurt';
    const isMild = mood === 'focused' || mood === 'shock';
    if (!isIntense && !isMild) return;
    g.save();
    g.strokeStyle = isIntense ? 'rgba(38, 22, 16, 0.24)' : 'rgba(38, 22, 16, 0.14)';
    g.lineWidth = 9;
    g.lineCap = 'round';
    for (const cx of [leftX, rightX]) {
      g.beginPath();
      g.moveTo(cx - 38, eyeY + 70);
      quad(g, cx - 38, eyeY + 70, cx, eyeY + 80, cx + 38, eyeY + 70);
      g.stroke();
    }
    if (isIntense || mood === 'focused') {
      g.strokeStyle = INK;
      g.lineWidth = isIntense ? 7.5 : 6;
      g.beginPath();
      g.moveTo(243, eyeY - 56);
      g.lineTo(246, eyeY - 34);
      g.moveTo(269, eyeY - 56);
      g.lineTo(266, eyeY - 34);
      g.stroke();
    }
    g.restore();
  }

  traceEyeContour(g, cx, midY, rx, topY, botY, tiltOffset) {
    g.beginPath();
    g.moveTo(cx - rx, midY - tiltOffset * 0.45);
    cubic(g, cx - rx, midY - tiltOffset * 0.45, cx - rx * 0.55, topY - tiltOffset, cx + rx * 0.55, topY + tiltOffset, cx + rx, midY + tiltOffset * 0.45);
    cubic(g, cx + rx, midY + tiltOffset * 0.45, cx + rx * 0.55, botY, cx - rx * 0.55, botY, cx - rx, midY - tiltOffset * 0.45);
    g.closePath();
  }

  drawClippedEye(g, cx, cy, rx, ry0, topClip, botClip, px, py, pupilScale, slant, showLowerCatch) {
    g.save();
    const ry = ry0 * EYE_STRETCH;
    const topY = cy - ry + topClip * ry * 2;
    const botY = cy + ry - botClip * ry * 2;
    const midY = (topY + botY) * 0.5;
    const tiltOffset = Math.sin(slant) * clamp((botY - topY) * 0.25, 4, 22);

    this.traceEyeContour(g, cx, midY, rx, topY, botY, tiltOffset);
    g.fillStyle = SCLERA;
    g.fill();

    g.save();
    g.clip();

    const irisRx = 44 * pupilScale;
    const irisRy = Math.min(46 * pupilScale, Math.max(26, (botY - topY) * 0.46));
    const ix = cx + px;
    const iy = clamp(cy + py, topY + irisRy * 0.35, botY - irisRy * 0.35);

    // íris azul: borda escura, miolo claro (leitura anime em tamanho pequeno)
    g.fillStyle = IRIS_DARK;
    ellipsePath(g, ix, iy, irisRx, irisRy);
    g.fill();
    g.fillStyle = IRIS;
    ellipsePath(g, ix, iy - irisRy * 0.1, irisRx * 0.82, irisRy * 0.82);
    g.fill();
    g.fillStyle = PUPIL;
    ellipsePath(g, ix, iy + 1, irisRx * 0.5, irisRy * 0.58);
    g.fill();
    g.fillStyle = '#FFFFFF';
    ellipsePath(g, ix - irisRx * 0.34, iy - irisRy * 0.34, Math.max(5.5, irisRx * 0.34), Math.max(5.5, irisRy * 0.32), -0.25);
    g.fill();
    if (showLowerCatch) {
      ellipsePath(g, ix + irisRx * 0.32, iy + irisRy * 0.34, Math.max(3.5, irisRx * 0.17), Math.max(3.5, irisRx * 0.17));
      g.fill();
    }
    g.restore();

    this.traceEyeContour(g, cx, midY, rx, topY, botY, tiltOffset);
    g.strokeStyle = INK;
    g.lineWidth = 13;
    g.lineJoin = 'round';
    g.stroke();

    // cílio grosso em cima + rabo na ponta externa
    g.lineWidth = 19;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx - rx - 4, midY - tiltOffset * 0.45);
    cubic(g, cx - rx - 4, midY - tiltOffset * 0.45, cx - rx * 0.55, topY - tiltOffset - 2, cx + rx * 0.55, topY + tiltOffset - 2, cx + rx + 4, midY + tiltOffset * 0.45);
    g.stroke();
    g.restore();
  }

  drawBrows(g, angle, yOff, leftX, rightX, baseY) {
    const thickness = angle < -0.25 ? 21 : 18;
    g.save();
    g.strokeStyle = INK;
    g.lineWidth = thickness;
    g.lineCap = 'round';

    g.save();
    g.translate(leftX, baseY + yOff);
    g.rotate(-angle);
    g.beginPath();
    g.moveTo(-52, 5);
    quad(g, -52, 5, 0, -8, 52, 3);
    g.stroke();
    g.restore();

    g.save();
    g.translate(rightX, baseY + yOff);
    g.rotate(angle);
    g.beginPath();
    g.moveTo(-52, 3);
    quad(g, -52, 3, 0, -8, 52, 5);
    g.stroke();
    g.restore();

    g.restore();
  }

  drawMouth(g, s, squashShift) {
    const mx = FACE_W / 2;
    const my = MOUTH_Y + squashShift * 0.7;
    const mood = s.mood;
    g.save();
    g.strokeStyle = INK;
    g.fillStyle = INK;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.translate(mx, my);
    g.scale(this.mouthScale, this.mouthScale);
    g.translate(-mx, -my);

    if (mood === 'happy' || mood === 'grin') {
      // sorriso aberto: o controlo do bezier é ~1.34x a altura para a barriga da
      // boca chegar mesmo onde se quer (bezier NÃO passa nos pontos de controlo)
      const w = mood === 'grin' ? 70 : 62;
      const openH = mood === 'grin' ? 54 : 44;
      const k = 1.34 * openH;
      const smile = () => {
        g.beginPath();
        g.moveTo(mx - w, my - 12);
        quad(g, mx - w, my - 12, mx, my - 4, mx + w, my - 12);
        cubic(g, mx + w, my - 12, mx + w * 0.96, my + k, mx - w * 0.96, my + k, mx - w, my - 12);
        g.closePath();
      };
      smile();
      g.fillStyle = '#4B1D1A';
      g.fill();
      g.save();
      g.clip();
      g.fillStyle = SCLERA;
      g.fillRect(mx - w - 10, my - 22, (w + 10) * 2, 22); // dentes, só o alto
      g.fillStyle = '#E86A72';
      ellipsePath(g, mx, my + openH - 6, w * 0.62, 19);
      g.fill();
      g.restore();
      smile(); // restore() não repõe o caminho: re-traça antes do contorno
      g.lineWidth = 9;
      g.stroke();
    } else if (mood === 'hurt') {
      g.lineWidth = 11;
      g.beginPath();
      g.moveTo(mx - 50, my + 18);
      quad(g, mx - 50, my + 18, mx, my - 16, mx + 50, my + 18);
      g.stroke();
    } else if (mood === 'shock') {
      ellipsePath(g, mx, my + 8, 26, 32);
      g.fillStyle = '#3B1516';
      g.fill();
      g.lineWidth = 8.5;
      g.stroke();
    } else if (mood === 'nervous') {
      const wob = Math.sin(s.time * 24) * 3;
      g.beginPath();
      g.moveTo(mx - 54, my + 10);
      cubic(g, mx - 54, my + 10, mx - 26, my - 20 + wob, mx + 26, my - 20 - wob, mx + 54, my + 10);
      g.lineWidth = 9.5;
      g.stroke();
    } else if (mood === 'determined' || mood === 'focused') {
      g.lineWidth = 11;
      g.beginPath();
      g.moveTo(mx - 48, my + 10);
      quad(g, mx - 48, my + 10, mx, my - 4, mx + 48, my + 10);
      g.stroke();
    } else if (mood === 'dizzy') {
      g.lineWidth = 9.5;
      g.beginPath();
      g.moveTo(mx - 48, my + 6);
      cubic(g, mx - 48, my + 6, mx - 16, my - 16, mx + 16, my + 28, mx + 48, my + 6);
      g.stroke();
    } else if (mood === 'smug') {
      g.lineWidth = 10;
      g.beginPath();
      g.moveTo(mx - 30, my + 6);
      quad(g, mx - 30, my + 6, mx + 4, my + 14, mx + 36, my - 2);
      g.stroke();
    } else if (mood === 'dead' || mood === 'wink') {
      // sem boca
    } else {
      g.lineWidth = 9.5;
      g.beginPath();
      g.moveTo(mx - 32, my + 2);
      quad(g, mx - 32, my + 2, mx + 2, my + 12, mx + 36, my - 3);
      g.stroke();
    }
    g.restore();
  }

  drawMarks(g, s, eyeY) {
    g.save();
    zoomEyes(g);
    this._drawMarks(g, s, eyeY);
    g.restore();
  }

  _drawMarks(g, s, eyeY) {
    if (s.tear > 0.05) {
      for (const [cx, dir] of [[LEFT_X - 62, -1], [RIGHT_X + 62, 1]]) {
        const x = cx + dir * 8;
        const y = eyeY + 46;
        g.save();
        g.fillStyle = '#8fd8ff';
        g.globalAlpha = (this._alpha ?? 1) * Math.min(1, s.tear);
        g.beginPath();
        g.moveTo(x, y - 16);
        cubic(g, x, y - 16, x + 11, y + 3, x + 8, y + 16, x, y + 16);
        cubic(g, x, y + 16, x - 8, y + 16, x - 11, y + 3, x, y - 16);
        g.fill();
        g.restore();
      }
    }
    if (s.sweat > 0.05) {
      const x = RIGHT_X + 108;
      const y = eyeY - 74;
      g.save();
      g.fillStyle = '#8fd8ff';
      g.globalAlpha = (this._alpha ?? 1) * Math.min(1, s.sweat);
      g.beginPath();
      g.moveTo(x, y - 18);
      cubic(g, x, y - 18, x + 12, y + 2, x + 9, y + 18, x, y + 18);
      cubic(g, x, y + 18, x - 9, y + 18, x - 12, y + 2, x, y - 18);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.85)';
      ellipsePath(g, x - 3, y + 5, 2.6, 4.6, -0.3);
      g.fill();
      g.restore();
    }
    if (s.sparkle > 0.05) {
      const amt = Math.min(1, s.sparkle);
      for (const [x, y, r] of [[RIGHT_X + 96, eyeY - 92, 20], [LEFT_X - 104, eyeY - 40, 12]]) {
        g.save();
        g.globalAlpha = (this._alpha ?? 1) * amt;
        g.fillStyle = 'rgba(255,240,178,0.95)';
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2;
          const dx = Math.cos(a) * r;
          const dy = Math.sin(a) * r;
          g.beginPath();
          g.moveTo(x - dx, y - dy);
          g.lineTo(x + dy * 0.12, y - dx * 0.12);
          g.lineTo(x + dx, y + dy);
          g.lineTo(x - dy * 0.12, y + dx * 0.12);
          g.closePath();
          g.fill();
        }
        g.restore();
      }
    }
    if (s.vein > 0.05) {
      const x = LEFT_X - 120;
      const y = eyeY - 96;
      g.save();
      g.globalAlpha = (this._alpha ?? 1) * Math.min(1, s.vein);
      g.strokeStyle = '#ff4d6d';
      g.lineWidth = 7;
      g.lineCap = 'round';
      for (const [dx, dy] of [[0, 0], [16, -8], [-14, -6], [4, 14]]) {
        g.beginPath();
        g.moveTo(x + dx - 9, y + dy - 9);
        g.lineTo(x + dx + 9, y + dy + 9);
        g.stroke();
      }
      g.restore();
    }
  }
}

export { INK, IRIS, LEFT_X, RIGHT_X, EYE_Y };
