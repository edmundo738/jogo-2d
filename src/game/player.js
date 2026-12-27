// Jogador: bola vermelha com física de plataforma, parkour, escalada em vinhas,
// salto duplo, queda pesada e lançamento carregado (mira com o mouse).
import { collide, overlapsRect } from './physics.js';
import { feel } from './feel-profile.js';
import { REFINO } from './refino.js';
import { BallBody } from './ballbody.js';
import { PLAYER_RADIUS } from './levelgen.js';

// Tabela de reações: evento → expressão, duração e prioridade.
// (o "rosto" do jogador é a camada de olhos; aqui decidimos QUANDO ela muda)
export const REACTIONS = {
  coin:       { expr: 'happy',      time: 0.45, pri: 3 },
  combo:      { expr: 'grin',       time: 0.55, pri: 4 },
  hitEnemy:   { expr: 'smug',       time: 0.40, pri: 4 },
  killEnemy:  { expr: 'smug',       time: 0.65, pri: 5 },
  tapa:       { expr: 'focus',      time: 0.22, pri: 2 },
  crank:      { expr: 'happy',      time: 0.55, pri: 4 },
  crankDone:  { expr: 'grin',       time: 0.7,  pri: 5 },
  crankTurn:  { expr: 'determined', time: 0.25, pri: 2 },
  charge:     { expr: 'focus',      time: 0.20, pri: 2 },
  chargeFull: { expr: 'determined', time: 0.30, pri: 3 },
  launch:     { expr: 'shock',      time: 0.45, pri: 6 },
  land:       { expr: 'focus',      time: 0.16, pri: 1 },
  landHard:   { expr: 'shock',      time: 0.18, pri: 2 },
  hurt:       { expr: 'hurt',       time: 0.90, pri: 9 },
  dizzy:      { expr: 'dizzy',      time: 1.10, pri: 8 },
  danger:     { expr: 'nervous',    time: 0.80, pri: 6 },
  boss:       { expr: 'determined', time: 0.6,  pri: 5 },
  dead:       { expr: 'dead',       time: 99,   pri: 99 },
};

const SPEED = 7.6;
const ACCEL_GROUND = 78;
const ACCEL_AIR = 52;
const JUMP = 14.4;
const GRAV = 44;
const MAX_FALL = 33;
const COYOTE = 0.12;
const BUFFER = 0.14;
const SLAM_SPEED = 27;
// FÍSICA DE BOLA: quem resolve colisão, restituição por material, atrito e
// spin é o `BallBody` (src/game/ballbody.js). Aqui só ficam as regras de JOGO
// (combo de ricochete, prêmio de salto, mini-quiques) e os limiares de leitura.
const RICOCHET_MIN = 4.5;   // abaixo disso a parede só te para (encosta/wall jump)
const WALL_HOP = 2.8;       // tchunzinho do chão ao ser lançada de volta pela parede
const SPIN_GRIP = 14;       // aderência chão → giro (rolar sem escorregar)
const MAGNUS_K = 0.02;      // força de Magnus (spin × velocidade = curva no ar)
const MAGNUS_MAX = 10;
const MICRO_MIN_VX = 8.4;   // mini-quiques só a partir desta velocidade
const clampN = (v, a, b) => Math.max(a, Math.min(b, v));

export class Player {
  constructor(ctx) {
    this.ctx = ctx;
    this.r = PLAYER_RADIUS;
    this.body = new BallBody(PLAYER_RADIUS);   // a MATÉRIA da bola (colisão, mola, atrito, giro)
    this.reset(0, 2);
    this.contacts = {};
    this.maxJumps = 1;
    this.maxHp = 3;
    this.magnet = 1.1;
    this.launchPower = 1;
    this.relics = [];
  }

  reset(x, y) {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.onGround = false;
    this.groundSolid = null;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.jumpsUsed = 0;
    this.climbing = false;
    this.vine = null;
    this.slam = false;
    this.charging = false;
    this.charge = 0;
    this.chargeCd = 0;
    this.launchT = 0;
    this.thrown = false;
    this.launchDir = { x: 1, y: 0 };
    this.invuln = 0;
    this.hurtT = 0;          // estado "enjooado": sem controle + cara de tonto
    this.stunT = 0;          // janela de EMPURRÃO: o input não manda, a inércia sim
    this.hitDir = 0;         // de que lado veio a pancada (para o empurrão)
    this.wallDir = 0;
    this.wallTimer = 0;
    this.expr = 'normal';
    this.exprT = 0;
    this.exprPri = 0;        // sem prioridade herdada do 'dead' (99)
    this.dead = false;
    this.respawn = { x, y };
    this.respawnT = 0;
    this.aimX = 1;
    this.aimY = 0;
    // modo tapa: golpe em arco com limites de ângulo (graus)
    this.tapaT = 0;
    this.tapaCd = 0;
    this.tapaSide = 1;
    this.tapaAngle = 0;
    this.TAPA_SWING = 0.26;
    this.TAPA_LIMIT = (55 * Math.PI) / 180;
    this.lastGroundY = y;
    this.groundY = y - 1;
    this.landSquash = 0;
    // game feel
    this.anticip = 0;        // wind-up visual antes de ação forte
    this.cornerKick = 0;     // subiu raspando a quina e foi corrigido
    this.skidT = 0;          // poeira de derrapagem (cooldown)
    this.superBounceT = 0;   // quique ganho ao apertar salto na aterragem
    this.bounceN = 0;        // quantos quiques naturais nesta queda (para o som/dust)
    this.noJumpCut = 0;      // quique NÃO é salto: não sofre o corte de altura
    this.rollBob = 0;        // fase do 'saltitar' visual enquanto rola
    // física de bola
    this.spin = 0;           // velocidade angular (rad/s): positivo = rolando para a frente
    this.ricoT = 0;          // janela do combo de ricochete
    this.ricoN = 0;          // quantos ricochetes encadeados
    this.wallCd = 0;         // respiro entre dois ricochetes na mesma parede
    this.microN = 0;         // mini-quiques seguidos (pingue-pongue)
    this.turnDir = 0;
  }

  setExpression(name, time = 0.4, pri = 1) {
    // prioridade: uma reação fraca não atropela uma forte que ainda está no ar
    if (this.exprT > 0 && pri < (this.exprPri || 0)) return false;
    this.expr = name;
    this.exprT = time;
    this.exprPri = pri;
    this.reactName = name;
    return true;
  }

  /**
   * DIRETOR DE REAÇÕES — game feel / juice / taste.
   * Cada evento do jogo tem uma cara: moeda é alegria, acertar é debochado,
   * carga cheia é determinação, cair no espinho é dor. Prioridade evita que
   * uma reação pequena (pouso) corte uma grande (dano).
   */
  react(name) {
    const r = REACTIONS[name];
    if (!r) return false;
    // não repete a mesma cara em sequência imediata (parece bug, não emoção)
    if (this.lastReact === name && (this.reactCooldown || 0) > 0) return false;
    if (!this.setExpression(r.expr, r.time, r.pri)) return false;
    this.lastReact = name;
    this.reactCooldown = r.time * 0.8;
    this.exprPri = r.pri;
    return true;
  }

  get speed() {
    return Math.hypot(this.vx, this.vy);
  }

  throwLaunch(aimDir, power) {
    const charged = this.charge;
    const p = (12 + charged * 12) * power;
    this.vx = aimDir.x * p;
    this.vy = aimDir.y * p;
    this.launchT = this.launchDuration || 0.34;
    this.thrown = true;
    this.thrownT = 0;
    this.flightT = 1.8;
    this.throwBounces = 0;
    // carga cheia = +1 de dano (recompensa o risco de segurar parado)
    this.throwDmg = 2 + (charged >= 0.98 ? 1 : 0);
    this.aimAngle = Math.atan2(aimDir.y, aimDir.x);
    this.charging = false;
    this.charge = 0;
    this.chargeCd = 0.22;
    this.anticip = 0.14;     // estica na hora do disparo (o wind-up foi a carga)
    this.setExpression('focus', 0.6);
    this.ctx.onLaunch(this, aimDir, p);
  }

  /** encerra o estado de projétil; hop dá aquele "pulinho" ao recuperar o controle */
  endThrow(hop = true) {
    if (!this.thrown && this.launchT <= 0) return;
    this.thrown = false;
    this.launchT = 0;
    this.chargeCd = 0.2;
    if (hop && this.onGround) this.vy = Math.max(this.vy, 6.4);
  }

  update(dt) {
    const ctx = this.ctx;
    const level = ctx.level;
    const input = ctx.input;
    // perfil de sensação activo (1..5) — lido por quadro para as teclas 1..5
    // poderem trocar a bola em tempo real
    this.feel = feel();
    if (this.dead) {
      this.vy = Math.max(this.vy - GRAV * dt, -MAX_FALL);
      this.y += this.vy * dt;
      this.vx *= Math.pow(0.02, dt);
      this.x += this.vx * dt;
      return;
    }

    this.invuln = Math.max(0, this.invuln - dt);
    this.hurtT = Math.max(0, this.hurtT - dt);
    this.stunT = Math.max(0, this.stunT - dt);
    this.exprT = Math.max(0, this.exprT - dt);
    this.launchT = Math.max(0, this.launchT - dt);
    this.chargeCd = Math.max(0, this.chargeCd - dt);
    this.wallTimer = Math.max(0, this.wallTimer - dt);
    this.tapaCd = Math.max(0, this.tapaCd - dt);
    this.tapaT = Math.max(0, this.tapaT - dt);
    this.flightT = Math.max(0, (this.flightT || 0) - dt);
    this.reactCooldown = Math.max(0, (this.reactCooldown || 0) - dt);
    this.anticip = Math.max(0, this.anticip - dt);
    this.skidT = Math.max(0, this.skidT - dt);
    this.cornerKick = Math.max(0, this.cornerKick - dt * 4);
    this.superBounceT = Math.max(0, this.superBounceT - dt);
    this.noJumpCut = Math.max(0, (this.noJumpCut || 0) - dt);
    if (this.thrown) {
      this.thrownT = (this.thrownT || 0) + dt;
      if (this.thrownT > 2.2) this.endThrow(true);
    }

    const aim = ctx.aimWorld || { x: this.x + 1, y: this.y };
    const adx = aim.x - this.x;
    const ady = aim.y - this.y;
    const alen = Math.hypot(adx, ady) || 1;
    this.aimX = adx / alen;
    this.aimY = ady / alen;

    // STUN: logo depois da pancada o input não manda (o empurrão manda).
    const canControl = ctx.canControl() && this.stunT <= 0;

    /* ---------------- modo tapa ---------------- */
    if (canControl && input.wasPressed('tapa') && this.tapaCd <= 0 && !this.climbing && !this.charging) {
      this.tapaSide = Math.sign(this.aimX) || Math.sign(this.vx) || 1;
      this.tapaT = this.TAPA_SWING;
      this.tapaCd = 0.42;
      this.anticip = 0.1;    // estica na direção do golpe
      // empurrão: no chão desliza, no ar vira mini-dash, e se estiver voando redireciona
      if (this.thrown) {
        const sp = Math.max(14, this.speed);
        this.vx = this.aimX * sp;
        this.vy = this.aimY * sp;
        this.flightT = Math.max(this.flightT || 0, 0.9);
        this.throwBounces = 0;
      } else if (!this.onGround) {
        const sp = Math.max(9, Math.abs(this.vx));
        this.vx = this.tapaSide * sp * 1.12;
        this.vy = Math.max(this.vy, -2.2);
      } else {
        this.vx += this.tapaSide * 4.4;
      }
      ctx.onTapa(this, this.tapaSide);
    }
    // varredura do arco dentro dos limites de graus
    if (this.tapaT > 0) {
      const k = 1 - this.tapaT / this.TAPA_SWING;
      this.tapaAngle = (-this.TAPA_LIMIT + 2 * this.TAPA_LIMIT * k) * this.tapaSide;
    } else {
      this.tapaAngle = 0;
    }

    /* ---------------- carregar lançamento ---------------- */
    const launchHeld = canControl && input.isDown('launch');
    if (launchHeld && this.chargeCd <= 0 && !this.climbing) {
      if (!this.charging) {
        this.charging = true;
        ctx.sfx('charge');
      }
      this.charge = Math.min(1, this.charge + dt / 0.7);
      // a cara acompanha a carga: foco no começo, determinação na carga cheia
      if (this.charge >= 0.985) this.react('chargeFull');
      else this.react('charge');
    } else if (this.charging && !canControl) {
      this.charging = false;
      this.charge = 0;
    } else if (this.charging) {
      const dirLen = Math.hypot(this.aimX, this.aimY) || 1;
      let dir = { x: this.aimX / dirLen, y: this.aimY / dirLen };
      // mira limitada a ±58° em relação à horizontal (nada de tiro reto pra baixo/cima)
      const AIM_LIMIT = (58 * Math.PI) / 180;
      const horiz = dir.x >= 0 ? 0 : Math.PI;
      let diff = Math.atan2(Math.sin(Math.atan2(dir.y, dir.x) - horiz), Math.cos(Math.atan2(dir.y, dir.x) - horiz));
      diff = Math.max(-AIM_LIMIT, Math.min(AIM_LIMIT, diff));
      const ang = horiz + diff;
      dir = { x: Math.cos(ang), y: Math.sin(ang) };
      if (dir.y < -0.9) dir.y = -0.9;
      this.throwLaunch(dir, this.launchPower);
    }

    /* ---------------- entrada ---------------- */
    let dirX = 0;
    if (canControl) {
      if (input.isDown('left')) dirX -= 1;
      if (input.isDown('right')) dirX += 1;
    }

    const jumpPressed = canControl && (input.wasPressed('jump') || input.wasPressed('up'));
    const jumpHeld = canControl && (input.isDown('jump') || input.isDown('up'));
    const downHeld = canControl && input.isDown('down');

    if (jumpPressed) this.jumpBuffer = BUFFER;
    else this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);

    /* ---------------- vinhas / escalada ---------------- */
    let onVine = null;
    for (const v of level.vines) {
      if (this.x + this.r > v.x - 0.1 && this.x - this.r < v.x + v.w + 0.1 && this.y + this.r > v.y && this.y - this.r < v.y + v.h + 0.4) {
        onVine = v;
        break;
      }
    }
    if (onVine && canControl && (jumpHeld && (input.isDown('up') || input.isDown('down')))) {
      this.climbing = true;
      this.vine = onVine;
    }
    if (this.climbing) {
      if (!onVine || Math.abs(this.y - onVine.y - onVine.h * 0.5) > onVine.h) this.climbing = false;
      else {
        const targetX = onVine.x + onVine.w * 0.5;
        this.x += (targetX - this.x) * Math.min(1, dt * 12);
        this.vx = 0;
        this.vy = 0;
        if (canControl) {
          if (input.isDown('up')) this.vy = 3.6;
          else if (input.isDown('down')) this.vy = -3.8;
        }
        this.jumpsUsed = 1;
        this.groundSolid = null;
        if (this.jumpBuffer > 0) {
          this.climbing = false;
          this.jumpBuffer = 0;
          this.vy = JUMP * 0.82;
          this.jumpsUsed = 2;
          ctx.sfx('jump');
          ctx.onJump(this);
        }
      }
    }

    /* ---------------- salto ---------------- */
    // perto de uma manivela, ↑ vira "girar", não "pular"
    let crankGrab = false;
    if (canControl) {
      for (const c of level.cranks) {
        if (c.active) continue;
        const cdx = c.x - this.x;
        const cdy = c.y - this.y;
        if (cdx * cdx + cdy * cdy < 6.4 && (input.isDown('up') || input.isDown('interact'))) crankGrab = true;
      }
    }
    if (crankGrab) this.jumpBuffer = 0;
    if (!this.climbing && this.jumpBuffer > 0 && canControl && !crankGrab) {
      if (this.onGround || this.coyote > 0) {
        // SALTO SOBRE RAMPA: em piso horizontal isto vale 0 e o resultado é o
        // mesmo de sempre. Inclinado, a bola já vinha a subir com a rampa —
        // jogar essa subida fora era perder o impulso que o jogador construiu.
        const apoioNy = (this.contacts && this.contacts.groundNy != null) ? this.contacts.groundNy : 1;
        const apoioInclinado = Math.abs(apoioNy) < 0.96;
        const subida = apoioInclinado && REFINO.jumpKeepRise > 0 ? Math.max(0, this.vy) * REFINO.jumpKeepRise : 0;
        this.vy = JUMP * (1 + (this.jumpBonus || 0)) + subida;
        this.jumpsUsed = 1;
        this.jumpBuffer = 0;
        this.coyote = 0;
        this.onGround = false;
        this.slam = false;
        this.react('launch');
        this.vx += dirX * 1.4;
        ctx.sfx('jump');
        ctx.onJump(this);
      } else if (this.jumpsUsed < this.maxJumps) {
        this.vy = JUMP * 0.9 * (1 + (this.jumpBonus || 0));
        this.jumpsUsed = Math.min(this.maxJumps, this.jumpsUsed + 1);
        this.jumpBuffer = 0;
        this.react('coin');
        ctx.sfx('doubleJump');
        ctx.onJump(this, true);
      } else if (this.wallDir !== 0 && this.wallTimer > 0) {
        this.vy = JUMP * 0.95 * (1 + (this.jumpBonus || 0));
        this.vx = -this.wallDir * SPEED * 1.05;
        this.jumpsUsed = Math.min(this.maxJumps, this.jumpsUsed + 1);
        this.jumpBuffer = 0;
        this.wallTimer = 0;
        this.setExpression('focus', 0.4, 2);
        ctx.sfx('jump');
        ctx.onWallJump(this);
      }
    }
    // altura de salto variável — mas a bola ARREMESSADA não sofre isso (é projétil)
    if (!jumpHeld && this.vy > 0 && !this.charging && !this.thrown && this.noJumpCut <= 0) this.vy *= Math.pow(0.02, dt);

    /* ---------------- queda pesada ---------------- */
    if (downHeld && !this.onGround && !this.slam && this.vy < 6) {
      this.slam = true;
      this.vy = -SLAM_SPEED;
      this.setExpression('focus', 0.5);
      ctx.sfx('launch');
      ctx.onSlamStart(this);
    }
    if (this.slam && this.vy > -6) this.slam = false;

    /* ---------------- movimento horizontal ---------------- */
    const flying = this.thrown || (this.flightT || 0) > 0;
    const speedScale = this.charging ? 0.45 : 1;
    const target = dirX * SPEED * speedScale;
    // piso inclinado? (normal do chão longe de (0,1)) — lido do contacto real
    const gny = this.contacts && this.contacts.groundNy != null ? this.contacts.groundNy : 1;
    const inclinado = this.onGround && Math.abs(gny) < 0.985;
    if (this.climbing) {
      // sem controle horizontal
    } else if (flying) {
      // bola em voo: mantém a inércia (só um arrasto suave); direção se muda com o TAPA
      this.vx *= Math.pow(0.55, dt);
    } else if (dirX !== 0) {
      // derrapagem: inverter a direção em velocidade levanta poeira (game taste)
      if (
        this.onGround && this.skidT <= 0 && Math.abs(this.vx) > 4.6 &&
        Math.sign(this.vx) !== 0 && Math.sign(this.vx) !== Math.sign(dirX)
      ) {
        this.skidT = 0.26;
        this.turnDir = Math.sign(dirX);
        if (ctx.onSkid) ctx.onSkid(this, Math.sign(dirX));
      }
      // rampa e travagem vêm do PERFIL de sensação (1..5): a mesma física,
      // outro temperamento (ver src/game/feel-profile.js)
      const pf = this.feel || feel();
      const aBase = this.onGround ? ACCEL_GROUND : ACCEL_AIR * (this.airControl || 1);
      // no ar, empurrar CONTRA o movimento é mais fraco que empurrar A FAVOR:
      // dá para corrigir e travar, mas o momento não se apaga instantaneamente
      const contra = !this.onGround && target !== 0 && Math.sign(target) !== Math.sign(this.vx) && Math.abs(this.vx) > 1.5;
      const aMul = (target !== 0 && Math.sign(target) === Math.sign(this.vx) ? pf.accel : pf.brake)
        * (contra ? REFINO.airReverseMul : 1);
      const accel = aBase * aMul;
      this.vx += Math.max(-accel * dt, Math.min(accel * dt, target - this.vx));
    } else if (this.onGround && inclinado) {
      // RAMPA sem input: quem manda é a gravidade. A travagem do jogador aqui
      // matava o impulso ao longo da inclinação (e o Momentum morria na descida).
      // Só uma resistência de rolamento leve, para não acelerar para sempre.
      this.vx *= Math.pow(0.5, dt * 0.25);
      this.slideT = 0;
    } else if (this.onGround) {
      // no chão, sem input. `slide` do perfil = segundos de derrapagem antes de
      // a travagem morder (0 = trava em seco, 0.4 = desliza como bola de praia)
      const pf = this.feel || feel();
      if (this.slideT == null) this.slideT = 0;
      // o deslize começa no INSTANTE em que se larga a tecla (borda), não
      // enquanto se anda depressa — senão nunca acabava
      if (Math.abs(this.vx) > 3.2 && pf.slide > 0 && (this.prevDirX || 0) !== 0) this.slideT = pf.slide;
      if (this.slideT > 0) {
        this.slideT = Math.max(0, this.slideT - dt);
        this.vx *= Math.pow(0.5, dt * 1.6);          // derrapagem curta
      } else {
        this.vx *= Math.pow(0.001, dt * 11 * 0.35 * pf.brake);
      }
      if (Math.abs(this.vx) < 0.15) { this.vx = 0; this.slideT = 0; }
    } else {
      // NO AR a bola mantém o embalo: o arrasto antigo (2.4) comia ~90 % da
      // velocidade por segundo e matava ricochete, arremesso e mini-quiques.
      this.vx *= Math.pow(0.5, dt * 0.6);
      if (Math.abs(this.vx) < 0.1) this.vx = 0;
    }

    this.prevDirX = dirX;

    /* ---------------- gravidade (quem integra é o corpo) ---------------- */
    let grav = 0;
    if (!this.climbing) {
      let g = GRAV;
      if (this.vy > 0 && jumpHeld) g *= 0.8;
      // "hang time": perto do topo do salto a gravidade afrouxa (feel de Mario)
      if (!this.onGround && Math.abs(this.vy) < 3.2) g *= 0.62;
      // queda rápida ao segurar ↓
      if (downHeld && this.vy < 0) g *= 1.35;
      if (this.thrown) g *= 0.92;
      if (this.wallDir !== 0 && this.vy < 0 && ((dirX > 0 && this.wallDir < 0) || (dirX < 0 && this.wallDir > 0))) {
        g *= 0.45;
        this.vy = Math.max(this.vy, -4.2);
      }
      // EFEITO MAGNUS: a bola girando curva o voo (topspin mergulha, backspin
      // flutua). Só no ar e com giro de verdade — no chão quem manda é o atrito.
      grav = g;   // o corpo de bola aplica (integra) a gravidade e o Magnus
    }

    /* ---------------- carregar plataformas móveis ---------------- */
    if (this.groundSolid && this.groundSolid.mover) {
      this.x += this.groundSolid.mover.dx || 0;
      this.y += this.groundSolid.mover.dy || 0;
    }

    /* ---------------- FÍSICA: UM corpo de bola resolve TUDO ----------------
     * Chão, teto, parede e QUINA passam pela mesma lei (`BallBody`):
     *   normal verdadeira (ponto mais próximo do retângulo) →
     *   impulso normal com a restituição do MATERIAL +
     *   impulso tangencial (Coulomb) acoplado ao spin.
     * Consequência: cair na diagonal quica na diagonal, quina responde como
     * quina, e cada material tem a sua mola — em vez de um "se" por caso.
     */
    const wasGround = this.onGround;
    const prevVy = this.vy;
    const preVx = this.vx;
    const body = this.body;
    body.r = this.r;
    // plataforma móvel carrega a bola antes do passo
    if (this.groundSolid && this.groundSolid.mover) {
      this.x += this.groundSolid.mover.dx || 0;
      this.y += this.groundSolid.mover.dy || 0;
    }
    if (!this.climbing) {
      body.x = this.x;
      body.y = this.y;
      body.vx = this.vx;
      body.vy = this.vy;
      body.spin = this.spin;
      body.beginFrame();
      body.step(dt, {
        solids: level.activeSolids,
        gravity: grav,
        magnus: !this.onGround && Math.abs(this.spin) > 0.6,
        magnusK: MAGNUS_K,
        noSleep: this.thrown,
        movingE: this.feel ? this.feel.groundE : undefined,
      });
      // guarda-costas: nenhum número inválido pode envenenar o estado do jogo
      if (!Number.isFinite(body.vx) || !Number.isFinite(body.vy) || !Number.isFinite(body.spin)) {
        body.vx = Number.isFinite(body.vx) ? body.vx : 0;
        body.vy = Number.isFinite(body.vy) ? body.vy : 0;
        body.spin = Number.isFinite(body.spin) ? body.spin : 0;
      }
      this.x = body.x;
      this.y = body.y;
      this.vx = body.vx;
      this.vy = body.vy;
      this.spin = body.spin;
      this.contacts = body.contacts;
      this.onGround = body.contacts.ground;
      this.groundSolid = body.contacts.groundSolid;
    } else {
      this.onGround = false;
      this.groundSolid = null;
      this.y += this.vy * dt;
      this.x += this.vx * dt;
    }

    // o contato mais forte de cada tipo (o corpo já refletiu; aqui é o jogo reagindo)
    let groundHit = null;
    let wallHit = null;
    let ceilHit = null;
    for (const h of body.hits) {
      if (h.from === 'ground') {
        if (!groundHit || h.impact > groundHit.impact) groundHit = h;
      } else if (h.from === 'wall') {
        if (!wallHit || h.impact > wallHit.impact) wallHit = h;
      } else if (h.from === 'ceiling') {
        if (!ceilHit || h.impact > ceilHit.impact) ceilHit = h;
      }
    }

    // CORNER CORRECTION: subir raspando a quina empurra a bola para o lado livre
    const ceil = this.contacts.ceilingSolid;
    if (this.contacts.ceiling && ceil && prevVy > 0 && !this.thrown) {
      const penLeft = this.x + this.r - ceil.x;
      const penRight = ceil.x + ceil.w - (this.x - this.r);
      const pen = Math.min(penLeft, penRight);
      if (pen > 0 && pen < this.r * 0.95) {
        const side = penLeft < penRight ? -1 : 1;
        this.x += side * (pen + 0.08);
        this.vy = prevVy * 0.9;
        this.contacts.ceiling = false;
        this.cornerKick = 1;
        if (ctx.onCornerCorrect) ctx.onCornerCorrect(this, side);
      }
    }

    /* ---------------- TETO ---------------- */
    if (ceilHit && !this.thrown && ceilHit.impact > 2.2 && ctx.onCeilingBounce) {
      ctx.onCeilingBounce(this, ceilHit.impact);
    }

    /* ---------------- PAREDE ---------------- */
    if (this.contacts.wall !== 0) {
      this.wallDir = this.contacts.wall;
      this.wallTimer = 0.18;
      const hitSpeed = wallHit ? wallHit.impact : 0;
      const rough = wallHit ? wallHit.rough : false;
      if (this.thrown && wallHit) {
        ctx.onWallBounce(this, hitSpeed);
        this.throwBounces = Math.min(2, (this.throwBounces || 0) + 1);
      } else if (wallHit && hitSpeed > RICOCHET_MIN && this.wallCd <= 0 && !this.climbing && !this.charging) {
        // o corpo já devolveu a velocidade com a mola do material; aqui entra o
        // "tchun" de mola, o combo e o prêmio (recupera o salto aéreo)
        if (this.onGround && hitSpeed > 9) {
          // só pancada FORTE no chão dá o tchun de mola: raspar a parede a 7 u/s
          // não pode virar trampolim (atrapalhava escalada e plataformas)
          const hop = Math.max(WALL_HOP, Math.min(5.2, hitSpeed * 0.42));
          this.vy = Math.max(this.vy, hop);
          this.onGround = false;
          this.groundSolid = null;
        }
        this.vy += clampN(this.spin * (this.r || 0.42) * (rough ? 0.3 : 0.16), -4.5, 4.5);
        this.ricoN = this.ricoT > 0 ? this.ricoN + 1 : 1;
        this.ricoT = 0.9;
        this.wallCd = 0.16;
        this.jumpsUsed = 0;
        this.microN = 0;
        this.react('focus');
        if (ctx.onRicochet) ctx.onRicochet(this, hitSpeed, this.ricoN, this.contacts.wall, rough);
      }
    } else {
      this.wallDir = 0;
    }

    /* ---------------- QUIQUES DA BOLA ARREMESSADA ---------------- */
    if (this.thrown) {
      const bounces = this.throwBounces || 0;
      if (ceilHit && bounces < 2) {
        this.throwBounces = bounces + 1;
        ctx.onBallBounce(this, 'ceiling', ceilHit.impact);
      } else if (this.onGround && !wasGround) {
        if (groundHit && groundHit.impact > 6 && bounces < 2) {
          this.y += 0.02;
          this.onGround = false;
          this.throwsBounced = true;
          this.throwBounces = bounces + 1;
          ctx.onBallBounce(this, 'ground', groundHit.impact);
        } else {
          this.endThrow(true);
        }
      }
    }

    /* ---------------- CHÃO: aterragem, mola e mini-quiques ---------------- */
    if (this.onGround) {
      const impact = groundHit ? groundHit.impact : Math.abs(prevVy);
      const landed = !wasGround;
      // RESISTITUTION CONTROL (Mario): apertar salto na aterragem dá super quique;
      // segurar sem apertar absorve o impacto (amassa e fica).
      // Numa RAMPA o impulso da normal não é uma pancada: é a própria
      // inclinação a segurar a bola. Sem esta guarda, cada quadro em contacto
      // virava "quique natural" e a bola voava pela rampa acima (medido: vy 2.6
      // constante e `onGround` falso todo o caminho).
      // a normal tem de ser a DESTE contacto (groundHit). Usar a do quadro
      // anterior fazia o quique natural disparar em quadros alternados na rampa
      // (a bola nunca ficava "no chão" e não conseguia saltar de lá)
      const noPlano = groundHit ? Math.abs(groundHit.ny) > 0.96 : Math.abs(gny) > 0.96;
      const canBounce = landed && noPlano && !this.thrown && impact > 7 && this.jumpBuffer > 0;
      const absorbed = landed && noPlano && !canBounce && !this.thrown && (jumpHeld || downHeld) && impact > 5;
      this.coyote = COYOTE + (this.coyoteBonus || 0);
      this.jumpsUsed = 0;
      if (landed) ctx.onLand(this, -impact, { canBounce, absorbed, impact });
      if (canBounce) {
        this.vy = Math.min(impact * 0.72, JUMP);
        this.onGround = false;
        this.jumpBuffer = 0;
        this.jumpsUsed = 1;
        this.superBounceT = 0.3;
        this.noJumpCut = 0.5;
        this.bounceN = 0;
        this.react('launch');
        ctx.sfx('jump');
        if (ctx.onSuperBounce) ctx.onSuperBounce(this, impact);
      } else if (absorbed) {
        this.vy = 0;
        // assenta NA superfície: o corpo pode ter subido um resto de sub-passo
        if (groundHit) this.y = groundHit.py + groundHit.ny * this.r;
        this.onGround = true;
        this.contacts.ground = true;
        this.contacts.groundSolid = groundHit ? groundHit.solid : this.groundSolid;
        this.groundSolid = this.contacts.groundSolid;
        if (ctx.onAbsorb) ctx.onAbsorb(this, impact);
      } else if (noPlano && groundHit && groundHit.impact > 1.0 && this.vy > 0.7 && !this.thrown) {
        // (impact > 1: o "vy positivo" tem de vir do CHÃO, não do empurrão
        // tangencial de um ricochete de parede — senão o quique do chão era
        // contado duas vezes e comia a velocidade do ricochete)
        // QUIQUE NATURAL: a velocidade de retorno veio da mola do material.
        // Aqui só conta o combo, transfere giro e protege o salto do corte.
        this.y += 0.02;
        this.onGround = false;
        this.contacts.ground = false;
        this.jumpsUsed = 0;
        this.bounceN = Math.min(6, (this.bounceN || 0) + 1);
        this.microN = 0;
        this.vx += (this.spin * (this.r || 0.42) - this.vx) * 0.12;
        this.noJumpCut = 0.5;
        if (ctx.onBounce) ctx.onBounce(this, impact, this.bounceN);
      } else if (
        noPlano && groundHit && !this.thrown && this.microN < 4 &&
        Math.abs(preVx) > MICRO_MIN_VX && impact > 1.2 && impact < 4.6
      ) {
        // MINI-QUIQUES (pingue-pongue na mesa): chegou rápido e rasante →
        // uma sequência rápida e decrescente de saltinhos
        this.vy = Math.min(impact * 0.6 + 1.1, 5.2);
        this.y += 0.02;
        this.onGround = false;
        this.contacts.ground = false;
        this.jumpsUsed = 0;
        this.noJumpCut = 0.22;
        this.microN++;
        this.bounceN = Math.min(6, (this.bounceN || 0) + 1);
        if (ctx.onMicroBounce) ctx.onMicroBounce(this, impact, this.microN);
      } else if (wasGround) {
        this.bounceN = 0;
        this.microN = 0;
      }
      this.lastGroundY = this.y;
    } else {
      this.coyote = Math.max(0, this.coyote - dt);
    }

    /* ---------------- giro (spin) ---------------- */
    // No chão o atrito prende o giro ao deslocamento (rolar sem escorregar);
    // no ar o giro continua por inércia e é o que faz o ricochete "agarrar".
    {
      const rr = this.r || 0.42;
      if (this.onGround) {
        this.spin += (this.vx / rr - this.spin) * Math.min(1, dt * SPIN_GRIP);
      } else {
        this.spin *= Math.pow(0.5, dt);
      }
      if (this.ricoT > 0) this.ricoT = Math.max(0, this.ricoT - dt);
      if (this.onGround) this.ricoN = 0;
    }

    /* ---------------- chão para a sombra ---------------- */
    let gy = this.y - 3;
    for (const s of level.activeSolids) {
      if (s.oneway || s.tag === 'crate') continue;
      const top = s.y + s.h;
      if (this.x + this.r * 0.6 > s.x && this.x - this.r * 0.6 < s.x + s.w && top <= this.y + 0.05 && top > gy) gy = top;
    }
    this.groundY = gy;

    /* ---------------- perigos ---------------- */
    if (this.invuln <= 0) {
      for (const h of level.hazards) {
        if (!h.active) continue;
        if (overlapsRect(this, h)) {
          this.hurt(this.x < h.x + h.w * 0.5 ? -1 : 1);
          break;
        }
      }
    }

    /* ---------------- moedas ---------------- */
    // O imã TRAVA na moeda: ao entrar no raio, ela voa até a bola fechando a
    // distância mais rápido do que o jogador corre. Antes o puxão (8 u/s) era
    // mais lento que a corrida (7.6 u/s): a moeda ficava sendo empurrada/arrastada
    // ao lado da bola e nunca era recolhida. Se não der tempo, ela volta pro lugar.
    const magnet = Math.max(0, this.magnet || 0);
    const pullR = this.r + 0.5 + magnet;
    const grabR = this.r + 0.5;
    const runSpeed = Math.hypot(this.vx, this.vy);
    for (const c of level.coins) {
      if (c.taken) continue;
      if (c.hx === undefined) {
        c.hx = c.x;
        c.hy = c.y;
      }
      const dx = c.x - this.x;
      const dy = c.y - this.y;
      const d2 = dx * dx + dy * dy;
      if (c.homing && (this.dead || Math.sqrt(d2) > pullR * 1.75)) {
        // jogador morreu/teleportou (respawn): solta na hora e a moeda volta sozinha
        c.homing = false;
        c.homeT = 0;
      }
      if (c.homing) {
        const d = Math.sqrt(d2) || 1e-4;
        const sp = 13 + runSpeed * 1.2;
        const step = Math.min(d, sp * dt);
        c.x -= (dx / d) * step;
        c.y -= (dy / d) * step;
        c.homeT = (c.homeT || 0) + dt;
        if (d - step <= grabR) {
          ctx.onCoin(c);
        } else if (c.homeT > 1.1) {
          // jogador fugiu: solta e a moeda volta pra origem
          c.homing = false;
          c.homeT = 0;
        }
      } else if (d2 < pullR * pullR) {
        c.homing = true;
        c.homeT = 0;
      } else if (c.x !== c.hx || c.y !== c.hy) {
        const bx = c.hx - c.x;
        const by = c.hy - c.y;
        const bd = Math.hypot(bx, by);
        if (bd < 0.04) {
          c.x = c.hx;
          c.y = c.hy;
        } else {
          const st = Math.min(bd, 9 * dt);
          c.x += (bx / bd) * st;
          c.y += (by / bd) * st;
        }
      }
    }

    /* ---------------- manivelas ---------------- */
    // manivela: SEGURAR para girar (progresso 0→1 em ~0,8 s), soltar volta
    for (const c of level.cranks) {
      if (c.active) continue;
      const dx = c.x - this.x;
      const dy = c.y - this.y;
      const d2 = dx * dx + dy * dy;
      const close = d2 < 6.4;
      if (d2 < 9) {
        if (close && canControl && (input.isDown('interact') || input.isDown('up'))) {
          c.progress = Math.min(1, (c.progress || 0) + dt / 0.8);
          c.clicks = (c.clicks || 0) + dt;
          if (c.clicks > 0.11) {
            c.clicks = 0;
            ctx.sfx('crankClick');
            ctx.particles.burst('spark', c.x, c.y + 0.6, 1, {
              color: this.ctx.level.biome.accent,
              spread: 0.8,
              life: 0.25,
              directionless: true,
            });
          }
          this.react('crankTurn');
          ctx.showHint(`girando a manivela… ${Math.round(c.progress * 100)}%`);
          if (c.progress >= 1) ctx.onCrank(c);
        } else {
          if (!close) ctx.showHint('↑ / E — segure para girar');
          c.progress = Math.max(0, (c.progress || 0) - dt * 1.8);
        }
      } else if (c.progress) {
        c.progress = Math.max(0, c.progress - dt * 2.4);
      }
    }

    /* ---------------- caixotes (queda pesada) ---------------- */
    if (this.slam) {
      for (const crate of level.crates) {
        if (crate.broken) continue;
        if (
          Math.abs(this.x - (crate.x + crate.w / 2)) < 1.15 &&
          this.y - this.r < crate.y + crate.h + 0.3 &&
          this.y > crate.y - 0.2
        ) {
          ctx.onCrateBreak(crate, this);
          this.vy = 8;
          this.slam = false;
        }
      }
    }

    /* ---------------- inimigos ---------------- */
    for (const e of level.enemies) {
      if (e.dead) continue;
      const hit = (this.thrown || this.launchT > 0) && this.speed > 11;
      if (this.overlapsEnemy(e)) {
        if (hit) {
          ctx.onEnemyHit(e, 3, Math.sign(this.vx) || 1, 'launch');
          this.vx *= 0.72;
        } else if (this.slam && this.vy < -10) {
          ctx.onEnemyHit(e, 3, Math.sign(this.vx) || 1, 'slam');
          this.vy = 9;
          this.slam = false;
        } else if (this.invuln <= 0) {
          this.hurt(this.x < e.x ? -1 : 1);
        }
      }
    }

    /* ---------------- portal ---------------- */
    if (level.exit.ready && overlapsRect(this, level.exit)) ctx.onExit();

    /* ---------------- checkpoint seguro ---------------- */
    this.respawnT -= dt;
    if (this.onGround && this.respawnT <= 0 && this.groundSolid && !this.groundSolid.mover && this.y > -8) {
      const dangerous = level.hazards.some(
        (h) => h.active && Math.abs(h.x + h.w * 0.5 - this.x) < h.w * 0.5 + 1.4 && Math.abs(h.y + h.h - this.y) < 2,
      );
      if (!dangerous) {
        this.respawn.x = this.x;
        this.respawn.y = this.y + 0.4;
        this.respawnT = 0.5;
      }
    }

    /* ---------------- expressão ----------------
     * UMA ordem só, do mais forte para o mais fraco (o resto do jogo pede
     * eventos por `react()`, que usa `exprT`; aqui ficam os estados contínuos):
     *
     *   1. morto.............. 'dead'   (X nos olhos)
     *   2. pancada (0.4 s).... 'hurt'   (>< apertado + lágrima)
     *   3. enjooado (0.22 s).. 'dizzy'  (espirais: acabou de levar o empurrão)
     *   4. escalada/carga..... 'focus'
     *   5. voo rápido/queda... 'shock'
     *   6. resto.............. 'normal' (e 'focused' a rolar, pelo FaceController)
     */
    if (this.dead) {
      this.expr = 'dead';                                  // terminal
    } else if (this.hurtT > 0.34) {
      this.expr = 'hurt';                                  // impacto: ><
    } else if (this.hurtT > 0) {
      this.expr = 'dizzy';                                 // enjooado: espirais
    } else if (this.exprT <= 0) {
      if (this.climbing) this.expr = 'focus';
      else if (this.charging || this.slam) this.expr = 'focus';
      else if (this.speed > 15) this.expr = 'shock';
      else if (!this.onGround && this.vy < -12) this.expr = 'shock';
      else this.expr = 'normal';
    }
  }

  overlapsEnemy(e) {
    const halfW = (e.w || 1.3) * 0.5;
    const halfH = (e.h || 1.3) * 0.5;
    return (
      this.x + this.r > e.x - halfW &&
      this.x - this.r < e.x + halfW &&
      this.y + this.r > e.y - halfH &&
      this.y - this.r < e.y + halfH
    );
  }

  hurt(dirFromHazard = 0) {
    if (this.invuln > 0 || this.dead) return;
    this.invuln = 1.3;
    this.hurtT = 0.62;          // 0.34 s de >< + 0.28 s de espirais
    this.stunT = 0.20;          // empurrão: sem controle por 0.2 s
    this.hitDir = dirFromHazard || 0;
    this.exprT = 0;             // o >< entra na hora (nada de esperar "land" antigo)
    this.exprPri = 1;
    this.vy = 8.6;              // sobe (perde o chão)
    this.vx = (dirFromHazard || 1) * 9.0;   // QUICK para trás, mais forte que o andar (7.6)
    if (this.climbing) this.climbing = false;
    this.charging = false;
    this.charge = 0;
    this.slam = false;
    this.ctx.onHurt(this);
  }
}
