// CONTROLADOR DE ROSTO — o "diretor de emoção" da bola.
//
// Aprendizados aplicados do projeto "Solve-Me-" (FacialController):
//  1) PRIORIDADE em camadas: impacto (1) > ação (2) > perigo (3) > base (4).
//  2) HISTERESE + tempo mínimo de permanência: a cara não fica piscando entre
//     dois estados por causa de um frame de física.
//  3) PONTE DE ALÍVIO: sair de um estado de estresse (dor/choque) passa por um
//     "suspiro" antes de voltar ao normal.
//  4) CAMADAS COM VELOCIDADES DIFERENTES: pálpebra e olhar rápidos, sobrancelha
//     com mola (easeOutBack ~0.11 s), marcas com fade próprio.
//  5) PISCAR IRREGULAR com chance de piscada dupla — nunca em intervalo fixo.
//  6) OLHOS SEMIFEIXADOS ao correr (o corpo "esforça", o rosto acompanha).

import { FACE_DEFAULTS } from '../art/face.js';

export const MOODS = {
  calm: { lid: 1, arc: 0, browAngle: 0, browLift: 0, eyeScale: 1 },
  focused: { lid: 0.88, arc: 0, browAngle: 0.55, browLift: 0.2, eyeScale: 1, lookLead: 1 },
  determined: { lid: 0.8, arc: 0, browAngle: 0.85, browLift: 0.35, sparkle: 0.35 },
  happy: { lid: 0, arc: 1, browAngle: -0.35, browLift: -0.45, sparkle: 0.15 },
  grin: { lid: 0, arc: 1, browAngle: -0.5, browLift: -0.7, sparkle: 0.6 },
  smug: { lid: 0.45, arc: 0, browAngle: 0.12, browLift: 0.15 },
  hurt: { lid: 0, arc: -0.75, browAngle: -0.8, browLift: 0.1, tear: 1 },
  shock: { lid: 1, arc: 0, browAngle: -0.1, browLift: -0.9, eyeScale: 1.14 },
  dizzy: { lid: 1, arc: 0, spiral: 1, browAngle: -0.2, browLift: 0.1 },
  nervous: { lid: 0.94, arc: 0, browAngle: -0.7, browLift: 0.05, sweat: 1 },
  wink: { lid: 1, arc: 0, wink: 1, browAngle: -0.2, browLift: -0.2 },
  dead: { lid: 0, arc: 0, xEyes: 1, browAngle: 0.3, browLift: 0.2 },
};

// prioridade e tempo mínimo por humor (o "impacto" manda mais que a "base")
const MOOD_PRI = {
  hurt: [1, 0.5],
  shock: [1, 0.22],
  dizzy: [1, 0.42],
  dead: [1, 99],
  happy: [2, 0.28],
  grin: [2, 0.32],
  determined: [2, 0.25],
  smug: [2, 0.3],
  focused: [2, 0.15],
  nervous: [3, 0.4],
  wink: [3, 0.3],
  calm: [4, 0.08],
};

const ALIAS = { normal: 'calm', land: 'focused', landHard: 'shock', focus: 'focused', dead: 'dead' };

const easeOutBack = (t) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
const damp = (a, b, lambda, dt) => a + (b - a) * (1 - Math.exp(-lambda * dt));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class FaceController {
  constructor() {
    this.reset();
  }

  reset() {
    this.mood = 'calm';
    this.pri = 4;
    this.hold = 0;
    this.relief = 0;
    this.state = { ...FACE_DEFAULTS };
    this.lid = 1;
    this.arc = 0;
    this.eyeScale = 1;
    this.brow = { a: 0, l: 0 };
    this.browTarget = { a: 0, l: 0 };
    this.browFrom = { a: 0, l: 0 };
    this.browT = 1;
    this.marks = { sweat: 0, tear: 0, sparkle: 0, vein: 0, spiral: 0, xEyes: 0, wink: 0 };
    this.blinkWait = 1.6 + Math.random() * 2;
    this.blinkP = -1;
    this.doubleBlink = false;
    this.locoClose = 0;
    this.look = { x: 0, y: 0 };
    this.time = 0;
    this.lastMood = 'calm';
  }

  /** pede uma emoção (evento do jogo). Prioridade alta vence; baixa espera. */
  set(moodName, priority = 2) {
    const mood = ALIAS[moodName] || moodName;
    if (!MOODS[mood]) return false;
    const [moodPri, minHold] = MOOD_PRI[mood] || [2, 0.2];
    const pri = Math.min(moodPri, priority || moodPri);
    const canOverride = pri < this.pri || this.hold <= 0;
    if (!canOverride) return false;
    if (mood === this.mood) {
      this.hold = Math.max(this.hold, minHold * 0.5);
      return false;
    }
    // ponte de alívio ao sair de um estado de estresse
    const stress = this.mood === 'hurt' || this.mood === 'shock' || this.mood === 'dizzy' || this.mood === 'nervous';
    if (stress && pri >= 4) {
      this.relief = 0.4;
    }
    this.mood = mood;
    this.pri = pri;
    this.hold = (this.relief > 0 ? Math.max(minHold, 0.2) : minHold) || 0.2;
    this.applyTargets();
    return true;
  }

  applyTargets() {
    const p = MOODS[this.mood] || MOODS.calm;
    this.browFrom = { ...this.brow };
    this.browTarget = { a: p.browAngle ?? 0, l: p.browLift ?? 0 };
    this.browT = 0;
    this.target = p;
  }

  /** estado do jogo → rosto. `ctx` traz o que o jogador está fazendo. */
  update(dt, ctx = {}) {
    this.time += dt;
    if (this.hold > 0) this.hold = Math.max(0, this.hold - dt);
    if (this.relief > 0) {
      this.relief = Math.max(0, this.relief - dt);
      if (this.relief <= 0 && this.pri >= 4) this.mood = 'calm';
    }

    // voltar ao normal quando o evento expira
    if (this.hold <= 0 && this.mood !== 'calm' && this.mood !== 'dead') {
      const base = (ctx.speed || 0) > 1.2 ? 'focused' : 'calm';
      if (this.mood !== base) {
        this.mood = base;
        this.pri = MOOD_PRI[base][0];
        this.applyTargets();
      }
    }

    const p = MOODS[this.mood] || MOODS.calm;

    // --- pálpebra e arco: rápidos (0.05–0.08 s) ---
    this.lid = damp(this.lid, p.lid ?? 1, 26, dt);
    this.arc = damp(this.arc, p.arc ?? 0, 20, dt);
    this.eyeScale = damp(this.eyeScale, p.eyeScale ?? 1, 18, dt);

    // --- sobrancelha: mola easeOutBack (0.11 s) ---
    if (this.browT < 1) {
      this.browT = Math.min(1, this.browT + dt / 0.11);
      const e = easeOutBack(this.browT);
      this.brow.a = this.browFrom.a + (this.browTarget.a - this.browFrom.a) * e;
      this.brow.l = this.browFrom.l + (this.browTarget.l - this.browFrom.l) * e;
    }

    // --- marcas: fade próprio ---
    for (const k of ['sweat', 'tear', 'sparkle', 'vein', 'spiral', 'xEyes', 'wink']) {
      const target = p[k] ?? 0;
      this.marks[k] = damp(this.marks[k], target, target > this.marks[k] ? 16 : 9, dt);
    }

    // --- piscar irregular (com piscada dupla ocasional) ---
    let blink = 0;
    if (this.blinkP >= 0 && !this.blinksLocked()) {
      this.blinkP += dt * 8.2;
      if (this.blinkP >= 1) {
        if (this.doubleBlink) {
          this.doubleBlink = false;
          this.blinkP = 0;
        } else {
          this.blinkP = -1;
          this.blinkWait = 1.6 + Math.random() * 3.2;
        }
      } else {
        blink = Math.sin(this.blinkP * Math.PI);
      }
    } else if (!this.blinksLocked()) {
      this.blinkWait -= dt;
      if (this.blinkWait <= 0) {
        this.blinkP = 0;
        this.doubleBlink = Math.random() < 0.22;
      }
    }

    // --- olhos semifeixados correndo (o corpo esforça, o rosto acompanha) ---
    const locoWanted = (ctx.grounded ?? true) && (ctx.speed || 0) > 5.6 && this.mood !== 'happy' && this.mood !== 'grin' && this.mood !== 'dead';
    this.locoClose = damp(this.locoClose, locoWanted ? 0.32 : 0, 11, dt);

    // --- olhar: rápido (0.08 s), olha antes de o corpo virar ---
    this.look.x = damp(this.look.x, clamp(ctx.lookX || 0, -1, 1), 30, dt);
    this.look.y = damp(this.look.y, clamp(ctx.lookY || 0, -1, 1), 30, dt);

    const lid = clamp(this.lid - Math.max(blink, this.locoClose), 0, 1);
    this.state = {
      mood: this.mood,
      time: this.time,
      lid,
      arc: this.arc,
      browAngle: this.brow.a,
      browLift: this.brow.l,
      lookX: this.look.x,
      lookY: this.look.y,
      eyeScale: this.eyeScale,
      sweat: this.marks.sweat,
      tear: this.marks.tear,
      sparkle: this.marks.sparkle,
      vein: this.marks.vein,
      spiral: this.marks.spiral,
      xEyes: this.marks.xEyes,
      wink: this.marks.wink,
      squash: ctx.squash || 0,
    };
    return this.state;
  }

  /** olhos fechados de propósito: sem piscar por cima */
  blinksLocked() {
    return this.mood === 'happy' || this.mood === 'grin' || this.mood === 'hurt' || this.mood === 'dead' || this.mood === 'dizzy' || this.mood === 'wink';
  }
}
