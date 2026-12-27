// CONTROLADOR DE ROSTO — o "diretor de emoção" da bola.
//
// Porte conceitual do FacialController do projeto "Solve-Me-":
//  1) PRIORIDADE em camadas: impacto (1) > ação (2) > perigo (3) > base (4).
//  2) HISTERESE + tempo mínimo: a cara não fica piscando por um frame de física.
//  3) PONTE DE ALÍVIO: sair de estresse passa por um "suspiro" antes do normal.
//  4) CAMADAS EM VELOCIDADES DIFERENTES: pupila 0.08 s, sobrancelha com mola
//     (easeOutBack ~0.11 s), pálpebra rápida.
//  5) PISCAR IRREGULAR com 22 % de chance de piscada dupla.
//  6) OLHOS SEMIFEIXADOS ao correr.
//
// Ele NÃO desenha nada: devolve números que o FacePainter (art/face.js) pinta.
// A convenção de sobrancelha é a do original: negativo = raiva (ponta de dentro
// desce), positivo = preocupação; `browLift` em pixels, positivo = desce.

export const MOODS = {
  calm: { browAngle: -0.07, browLift: 6 },
  focused: { browAngle: -0.3, browLift: 10 },
  determined: { browAngle: -0.4, browLift: 8 },
  happy: { browAngle: 0.14, browLift: -6, sparkle: 0.18 },
  grin: { browAngle: 0.2, browLift: -9, sparkle: 0.6 },
  smug: { browAngle: 0.02, browLift: 12 },
  hurt: { browAngle: 0.34, browLift: 14, tear: 1 },
  shock: { browAngle: 0.26, browLift: -16 },
  dizzy: { browAngle: 0.25, browLift: -4 },
  nervous: { browAngle: 0.42, browLift: -12, sweat: 1 },
  wink: { browAngle: -0.1, browLift: -4 },
  dead: { browAngle: 0.16, browLift: 8 },
};

// humor → [prioridade, tempo mínimo]. Menor prioridade VENCE (0 = manda em tudo).
// Ordem pensada para a seqüência de dano: dead(0) > enjoo(0.5) > pancada(0.8) > choque(1) > ...
const MOOD_PRI = {
  dead: [0, 99],
  dizzy: [0.5, 0.42],
  hurt: [0.8, 0.3],
  shock: [1, 0.22],
  happy: [2, 0.28],
  grin: [2, 0.32],
  determined: [2, 0.25],
  smug: [2, 0.3],
  focused: [2, 0.15],
  nervous: [3, 0.4],
  wink: [3, 0.3],
  calm: [4, 0.08],
};

// nomes que o resto do jogo usa → humor do rosto
const ALIAS = {
  normal: 'calm',
  focus: 'focused',
  focused: 'focused',
  land: 'focused',
  landHard: 'shock',
  charge: 'focused',
  chargeFull: 'determined',
  crankTurn: 'focused',
  hitEnemy: 'smug',
  killEnemy: 'smug',
  combo: 'grin',
  coin: 'happy',
  crankDone: 'grin',
  launch: 'shock',
  danger: 'nervous',
  dead: 'dead',
  tapa: 'focused',
  boss: 'determined',
};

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
    this.brow = { a: MOODS.calm.browAngle, l: MOODS.calm.browLift };
    this.browFrom = { ...this.brow };
    this.browTarget = { ...this.brow };
    this.browT = 1;
    this.marks = { sweat: 0, tear: 0, sparkle: 0, vein: 0 };
    this.blinkWait = 1.1 + Math.random() * 2.1;
    this.blinkP = -1;
    this.doubleBlink = false;
    this.locoClose = 0;
    this.winceT = 0;
    this.winceAmt = 0;
    this.look = { x: 0, y: 0 };
    this.time = 0;
    this.blink = 0;
    // ---- ROSTO QUE SE ESCONDE (Bounce Tales) ----
    // A bola rola: o rosto desvanece. Os dois caminhos coexistem:
    //   · ROTAÇÃO — gira depressa, não se distingue a marca (some já a correr)
    //   · TEMPO   — rola há mais de X segundos (some mesmo a rolar devagar)
    // Volta suave quando para: espera `returnDelay` e sobe com `returnRate`.
    this.faceAlpha = 1;      // 1 = rosto todo, 0 = bola lisa
    this.rollT = 0;          // segundos a rolar sem parar
    this.faceReturnT = 0;    // espera antes de reaparecer
    this.airT = 0;           // tempo FORA do chão (um quique não conta como salto)
  }

  /** pede uma emoção (evento do jogo). Prioridade alta vence; baixa espera a vez. */
  set(moodName, priority = 2) {
    const mood = ALIAS[moodName] || moodName;
    if (!MOODS[mood]) return false;
    // MORTO é terminal, mas NÃO é uma prisão: `dead` tem hold 99 s e prioridade
    // 1, então qualquer pedido seguinte era recusado e a bola renascia de olho X
    // (bug). Renascer/reiniciar SEMPRE vence o X.
    if (this.mood === 'dead' && mood !== 'dead') {
      const [p2, hold2] = MOOD_PRI[mood] || [2, 0.2];
      this.mood = mood;
      this.pri = Math.min(p2, priority || p2);
      this.hold = hold2;
      this.applyTargets('dead');
      return true;
    }
    const [moodPri, minHold] = MOOD_PRI[mood] || [2, 0.2];
    const pri = Math.min(moodPri, priority || moodPri);
    if (!(pri < this.pri || this.hold <= 0)) return false;
    if (mood === this.mood) {
      this.hold = Math.max(this.hold, minHold * 0.5);
      return false;
    }
    const stress = this.mood === 'hurt' || this.mood === 'shock' || this.mood === 'dizzy' || this.mood === 'nervous';
    if (stress && pri >= 4) this.relief = 0.4;
    const prev = this.mood;
    this.mood = mood;
    this.pri = pri;
    this.hold = this.relief > 0 ? Math.max(minHold, 0.2) : minHold;
    this.applyTargets(prev);
    return true;
  }

  /** renascer: limpa humor/segurança do X e volta a respirar */
  revive() {
    this.reset();
    this.blinkWait = 0.35;      // pisca logo depois de voltar (acorda)
    return this;
  }

  /** aperta os olhos (><) por 0.14 s: usado na compressão máxima do impacto */
  wince(strength = 1) {
    this.winceAmt = clamp(strength, 0, 1);
    this.winceT = 0.14;
    return this;
  }

  /** pisca AGORA (impacto, quique, susto) — some no meio da piscada normal */
  forceBlink() {
    if (this.blinksLocked()) return;
    this.blinkP = 0;
    this.doubleBlink = false;
  }

  applyTargets() {
    const p = MOODS[this.mood] || MOODS.calm;
    this.browFrom = { ...this.brow };
    this.browTarget = { a: p.browAngle ?? MOODS.calm.browAngle, l: p.browLift ?? MOODS.calm.browLift };
    this.browT = 0;
    this.target = p;
  }

  /** estado do jogo → números do rosto (o pintor cuida do desenho) */
  update(dt, ctx = {}) {
    this.time += dt;
    if (this.hold > 0) this.hold = Math.max(0, this.hold - dt);
    if (this.relief > 0) {
      this.relief = Math.max(0, this.relief - dt);
      if (this.relief <= 0 && this.pri >= 4) this.mood = 'calm';
    }

    // volta ao normal quando o evento expira
    if (this.hold <= 0 && this.mood !== 'calm' && this.mood !== 'dead') {
      const base = (ctx.speed || 0) > 1.2 ? 'focused' : 'calm';
      if (this.mood !== base) {
        this.mood = base;
        this.pri = MOOD_PRI[base][0];
        this.applyTargets();
      }
    }

    const p = MOODS[this.mood] || MOODS.calm;

    // sobrancelha com mola (easeOutBack ~0.11 s)
    if (this.browT < 1) {
      this.browT = Math.min(1, this.browT + dt / 0.11);
      const e = easeOutBack(this.browT);
      this.brow.a = this.browFrom.a + (this.browTarget.a - this.browFrom.a) * e;
      this.brow.l = this.browFrom.l + (this.browTarget.l - this.browFrom.l) * e;
    }

    // marcas com fade próprio
    for (const k of ['sweat', 'tear', 'sparkle']) {
      const t = p[k] ?? 0;
      this.marks[k] = damp(this.marks[k], t, t > this.marks[k] ? 16 : 9, dt);
    }

    // piscar irregular (piscada dupla em 22 % das vezes)
    let blink = 0;
    const locked = this.blinksLocked();
    if (this.blinkP >= 0 && !locked) {
      this.blinkP += dt * 6.4;   // fecha/abre em ~0.16 s (dá para VER o olho fechado)
      if (this.blinkP >= 1) {
        if (this.doubleBlink) {
          this.doubleBlink = false;
          this.blinkP = 0;
        } else {
          this.blinkP = -1;
          this.blinkWait = 1.1 + Math.random() * 2.6;
        }
      } else {
        blink = Math.sin(this.blinkP * Math.PI);
      }
    } else if (!locked) {
      this.blinkWait -= dt;
      if (this.blinkWait <= 0) {
        this.blinkP = 0;
        this.doubleBlink = Math.random() < 0.22;
      }
    }

    // OLHOS PELA VELOCIDADE (o "vento no rosto"): parado aberto, andando
    // semicerra, correndo fecha. Só no chão — no ar os olhos voltam (dá para ler
    // a reação do salto/quique). Alegria não fecha.
    const sp = ctx.speed || 0;
    const spX = Math.abs(ctx.speedX ?? sp);   // velocidade HORIZONTAL (andar/correr)
    // Expressão manda: alegria e TODO estado de dano (><, espirais, choque,
    // nervoso, X) abrem o olho — senão o "fechado de correr" engolia o ><.
    const noSquint = ['happy', 'grin', 'dead', 'hurt', 'dizzy', 'shock', 'nervous'].includes(this.mood);
    // Não depende do chão: a bola quica enquanto corre e fechar/abrir a cada
    // quique ficava piscando. Quem manda é a velocidade de deslocamento.
    const alvoClose = noSquint ? 0 : clamp((spX - 1.5) / 2.3, 0, 1);   // fechado de vez já a 3.8 u/s
    this.locoClose = damp(this.locoClose, alvoClose, 12, dt);

    // wince: 0.14 s de >< no pico da pancada
    if (this.winceT > 0) this.winceT = Math.max(0, this.winceT - dt);

    // olhar rápido (a pupila chega antes do corpo terminar de girar)
    this.look.x = damp(this.look.x, clamp(ctx.lookX || 0, -1, 1), 30, dt);
    this.look.y = damp(this.look.y, clamp(ctx.lookY || 0, -1, 1), 30, dt);

    this.blink = clamp(Math.max(blink, this.locoClose, this.staticBlink || 0), 0, 1);

    // ---------------- o rosto esconde-se ao rolar ----------------
    this.updateShow(ctx, dt);

    const wince = this.winceT > 0 && this.winceAmt > 0.35 && this.mood !== 'dead';
    return {
      mood: this.mood,
      spin: ctx.spin || 0,      // rolagem: o rosto gira DENTRO do desenho
      eyeMood: wince ? 'hurt' : this.mood,   // 'hurt' = >< (o pintor já sabe)
      wince: wince ? this.winceAmt : 0,
      time: this.time,
      blink: this.blink,
      pupilX: this.look.x,
      pupilY: this.look.y,
      browAngle: this.brow.a,
      browLift: this.brow.l,
      squashY: 1 + (ctx.squash || 0),
      sweat: this.marks.sweat,
      tear: this.marks.tear,
      sparkle: this.marks.sparkle,
      alpha: this.faceAlpha,
    };
  }

  /**
   * Quanto do rosto se vê. Uma conta só para todas as superfícies do jogo:
   * esconder = max(rotação, tempo) e, no ar, o rosto volta (para ler o salto).
   */
  updateShow(ctx, dt) {
    const feel = ctx.feel;
    const foraDoChao = ctx.grounded === false;
    this.airT = foraDoChao ? this.airT + dt : 0;
    // Salto a sério (não um quique rasteiro): só aí o rosto volta. Sem isto a
    // bola a quicar a correr acendia e apagava a cara em cada saltinho.
    const air = foraDoChao && this.airT > 0.14;
    // estados que MANDAM no rosto: dano, morte, tontura e festa mostram a cara
    // sempre — é informação de jogo, não enfeite.
    const forced = ['hurt', 'dead', 'dizzy', 'shock', 'nervous', 'happy', 'grin'].includes(this.mood);

    let hide = 0;
    if (!forced && feel) {
      const roll = Math.abs(ctx.rollVel || 0);          // rad/s da pele
      const spd = Math.abs(ctx.speed || 0);
      const rolando = roll > 1.1 || spd > 1.1;
      this.rollT = rolando ? this.rollT + dt : Math.max(0, this.rollT - dt * 3);

      // (a) rotação: esconde entre 35 % e 100 % do hideSpin do perfil
      const rotHide = clamp((roll - feel.hideSpin * 0.35) / Math.max(0.001, feel.hideSpin * 0.65), 0, 1);
      // (b) tempo: esconde ao fim de hideTime a rolar
      const timeHide = clamp(this.rollT / Math.max(0.05, feel.hideTime), 0, 1);
      hide = Math.max(rotHide, timeHide);

      // no ar o rosto volta (escolha do jogador: ler a reação do salto)
      if (air && feel.airFace) hide *= 0.1;
    }

    const alvo = 1 - hide;
    if (alvo > this.faceAlpha + 0.001) {
      // a VOLTAR: primeiro a espera, depois a subida suave
      // NO AR a espera não se aplica: o salto é um evento, o rosto volta já
      if (this.faceReturnT > 0 && !air) {
        this.faceReturnT -= dt;
      } else {
        const antes = this.faceAlpha;
        const taxa = (feel ? feel.returnRate : 10) * (air ? 1.5 : 1);
        this.faceAlpha = damp(this.faceAlpha, alvo, taxa, dt);
        // pisca ao reaparecer (parece acordar)
        if (feel?.blinkOnReturn && antes < 0.55 && this.faceAlpha >= 0.55 && !this.blinksLocked()) this.blinkP = 0;
        if (alvo - this.faceAlpha < 0.01) this.faceAlpha = alvo;
      }
    } else {
      // a ESCONDER: rápido, mas não instantâneo (nada de "pop")
      this.faceAlpha = damp(this.faceAlpha, alvo, 16, dt);
      if (this.faceAlpha < 0.3 && feel) this.faceReturnT = feel.returnDelay;
    }
    if (this.faceAlpha < 0.02) this.faceAlpha = 0;
  }

  blinksLocked() {
    return this.mood === 'hurt' || this.mood === 'dead' || this.mood === 'dizzy' || this.mood === 'wink';
  }
}
