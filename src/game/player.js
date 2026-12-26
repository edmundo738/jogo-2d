// Jogador: bola vermelha com física de plataforma, parkour, escalada em vinhas,
// salto duplo, queda pesada e lançamento carregado (mira com o mouse).
import { collide, overlapsRect } from './physics.js';
import { PLAYER_RADIUS } from './levelgen.js';

const SPEED = 7.6;
const ACCEL_GROUND = 78;
const ACCEL_AIR = 52;
const JUMP = 14.4;
const GRAV = 44;
const MAX_FALL = 33;
const COYOTE = 0.12;
const BUFFER = 0.14;
const SLAM_SPEED = 27;

export class Player {
  constructor(ctx) {
    this.ctx = ctx;
    this.r = PLAYER_RADIUS;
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
    this.launchDir = { x: 1, y: 0 };
    this.invuln = 0;
    this.hurtT = 0;
    this.wallDir = 0;
    this.wallTimer = 0;
    this.expr = 'normal';
    this.exprT = 0;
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
  }

  setExpression(name, time = 0.4) {
    this.expr = name;
    this.exprT = time;
  }

  get speed() {
    return Math.hypot(this.vx, this.vy);
  }

  throwLaunch(aimDir, power) {
    const p = (16 + this.charge * 18) * power;
    this.vx = aimDir.x * p;
    this.vy = aimDir.y * p;
    this.launchT = this.launchDuration || 0.34;
    this.charging = false;
    this.charge = 0;
    this.chargeCd = 0.22;
    this.setExpression('focus', 0.6);
    this.ctx.onLaunch(this, aimDir, p);
  }

  update(dt) {
    const ctx = this.ctx;
    const level = ctx.level;
    const input = ctx.input;
    if (this.dead) {
      this.vy = Math.max(this.vy - GRAV * dt, -MAX_FALL);
      this.y += this.vy * dt;
      this.vx *= Math.pow(0.02, dt);
      this.x += this.vx * dt;
      return;
    }

    this.invuln = Math.max(0, this.invuln - dt);
    this.hurtT = Math.max(0, this.hurtT - dt);
    this.exprT = Math.max(0, this.exprT - dt);
    this.launchT = Math.max(0, this.launchT - dt);
    this.chargeCd = Math.max(0, this.chargeCd - dt);
    this.wallTimer = Math.max(0, this.wallTimer - dt);
    this.tapaCd = Math.max(0, this.tapaCd - dt);
    this.tapaT = Math.max(0, this.tapaT - dt);

    const aim = ctx.aimWorld || { x: this.x + 1, y: this.y };
    const adx = aim.x - this.x;
    const ady = aim.y - this.y;
    const alen = Math.hypot(adx, ady) || 1;
    this.aimX = adx / alen;
    this.aimY = ady / alen;

    const canControl = ctx.canControl();

    /* ---------------- modo tapa ---------------- */
    if (canControl && input.wasPressed('tapa') && this.tapaCd <= 0 && !this.climbing && !this.charging) {
      this.tapaSide = Math.sign(this.aimX) || Math.sign(this.vx) || 1;
      this.tapaT = this.TAPA_SWING;
      this.tapaCd = 0.42;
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
    if (!this.climbing && this.jumpBuffer > 0 && canControl) {
      if (this.onGround || this.coyote > 0) {
        this.vy = JUMP * (1 + (this.jumpBonus || 0));
        this.jumpsUsed = 1;
        this.jumpBuffer = 0;
        this.coyote = 0;
        this.onGround = false;
        this.slam = false;
        this.setExpression('shock', 0.35);
        this.vx += dirX * 1.4;
        ctx.sfx('jump');
        ctx.onJump(this);
      } else if (this.jumpsUsed < this.maxJumps) {
        this.vy = JUMP * 0.9 * (1 + (this.jumpBonus || 0));
        this.jumpsUsed = Math.min(this.maxJumps, this.jumpsUsed + 1);
        this.jumpBuffer = 0;
        this.setExpression('happy', 0.4);
        ctx.sfx('doubleJump');
        ctx.onJump(this, true);
      } else if (this.wallDir !== 0 && this.wallTimer > 0) {
        this.vy = JUMP * 0.95 * (1 + (this.jumpBonus || 0));
        this.vx = -this.wallDir * SPEED * 1.05;
        this.jumpsUsed = Math.min(this.maxJumps, this.jumpsUsed + 1);
        this.jumpBuffer = 0;
        this.wallTimer = 0;
        this.setExpression('focus', 0.4);
        ctx.sfx('jump');
        ctx.onWallJump(this);
      }
    }
    if (!jumpHeld && this.vy > 0 && !this.charging) this.vy *= Math.pow(0.02, dt);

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
    const speedScale = this.charging ? 0.45 : this.launchT > 0 ? 1 : 1;
    const target = dirX * SPEED * speedScale;
    if (this.climbing) {
      // sem controle horizontal
    } else if (dirX !== 0) {
      const accel = this.onGround ? ACCEL_GROUND : ACCEL_AIR * (this.airControl || 1);
      this.vx += Math.max(-accel * dt, Math.min(accel * dt, target - this.vx));
    } else {
      const friction = this.onGround ? 11 : 2.4;
      this.vx *= Math.pow(0.001, dt * friction * 0.35);
      if (Math.abs(this.vx) < 0.15) this.vx = 0;
    }
    if (this.launchT > 0) this.vx *= Math.pow(0.6, dt);

    /* ---------------- gravidade ---------------- */
    if (!this.climbing) {
      let g = GRAV;
      if (this.vy > 0 && jumpHeld) g *= 0.8;
      if (this.launchT > 0) g *= 0.42;
      if (this.wallDir !== 0 && this.vy < 0 && ((dirX > 0 && this.wallDir < 0) || (dirX < 0 && this.wallDir > 0))) {
        g *= 0.45;
        this.vy = Math.max(this.vy, -4.2);
      }
      this.vy = Math.max(this.vy - g * dt, -MAX_FALL * (this.fallScale || 1));
    }

    /* ---------------- carregar plataformas móveis ---------------- */
    if (this.groundSolid && this.groundSolid.mover) {
      this.x += this.groundSolid.mover.dx || 0;
      this.y += this.groundSolid.mover.dy || 0;
    }

    /* ---------------- colisão ---------------- */
    const wasGround = this.onGround;
    const prevVy = this.vy;
    if (!this.climbing) {
      collide(this, level.activeSolids, dt, this.contacts);
      this.onGround = this.contacts.ground;
      this.groundSolid = this.contacts.groundSolid;
      if (this.contacts.wall !== 0) {
        this.wallDir = this.contacts.wall;
        this.wallTimer = 0.18;
        if (this.launchT > 0) {
          this.vx = -this.vx * 0.85;
          ctx.onWallBounce(this, this.contacts.impact);
          this.launchT *= 0.7;
        }
      } else {
        this.wallDir = 0;
      }
    } else {
      this.onGround = false;
      this.groundSolid = null;
      this.y += this.vy * dt;
      this.x += this.vx * dt;
    }

    if (this.onGround) {
      this.coyote = COYOTE + (this.coyoteBonus || 0);
      this.jumpsUsed = 0;
      if (!wasGround) ctx.onLand(this, prevVy);
      this.lastGroundY = this.y;
    } else {
      this.coyote = Math.max(0, this.coyote - dt);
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
    const magnet = this.magnet;
    for (const c of level.coins) {
      if (c.taken) continue;
      const dx = c.x - this.x;
      const dy = c.y - this.y;
      const d2 = dx * dx + dy * dy;
      const reach = this.r + 0.42 + magnet;
      if (d2 < reach * reach) {
        if (d2 > (this.r + 0.3) * (this.r + 0.3)) {
          const d = Math.sqrt(d2) || 1;
          c.x += (dx / d) * Math.min(6, 8 * dt);
          c.y += (dy / d) * Math.min(6, 8 * dt);
        }
        if (d2 < (this.r + 0.45) * (this.r + 0.45)) ctx.onCoin(c);
      }
    }

    /* ---------------- manivelas ---------------- */
    for (const c of level.cranks) {
      if (c.active) continue;
      const dx = c.x - this.x;
      const dy = c.y - this.y;
      if (dx * dx + dy * dy < 9) {
        ctx.showHint('↑ / E — girar manivela');
        if (canControl && dx * dx + dy * dy < 6.4 && (input.wasPressed('interact') || input.wasPressed('up'))) {
          ctx.onCrank(c);
        }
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
      const hit = this.launchT > 0 && this.speed > 11;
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

    /* ---------------- expressão ---------------- */
    if (this.exprT <= 0) {
      if (this.hurtT > 0) this.expr = 'hurt';
      else if (this.climbing) this.expr = 'focus';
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
    this.invuln = 1.25;
    this.hurtT = 0.55;
    this.setExpression('hurt', 1.2);
    this.vy = 8.6;
    this.vx = dirFromHazard * 7.2;
    if (this.climbing) this.climbing = false;
    this.charging = false;
    this.charge = 0;
    this.slam = false;
    this.ctx.onHurt(this);
  }
}
