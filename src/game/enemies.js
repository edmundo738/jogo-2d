// Inimigos: blocos vivos pontiagudos, espinhos voadores, projéteis do chefe e o
// Rei Espinho (chefe do último andar).
import { collide, overlapsRect } from './physics.js';

export function updateEnemies(level, ctx, dt) {
  const player = ctx.player;
  for (const e of level.enemies) {
    if (e.dead) {
      e.deathT = (e.deathT || 0) + dt;
      continue;
    }
    e.t = (e.t || 0) + dt;
    e.hurt = Math.max(0, (e.hurt || 0) - dt);
    if (e.type === 'block') updateBlock(e, level, ctx, dt, player);
    else if (e.type === 'flyer') updateFlyer(e, ctx, dt, player);
    else if (e.type === 'spike') updateSpike(e, level, ctx, dt);
  }
  // remove projéteis mortos há muito tempo
  level.enemies = level.enemies.filter((e) => !(e.type === 'spike' && (e.deathT || 0) > 0.4));
}

function updateBlock(e, level, ctx, dt, player) {
  e.r = 0.62;
  e.w = 1.3;
  e.h = 1.3;
  e.vy = Math.max(e.vy - 42 * dt, -24);
  e.stun = Math.max(0, (e.stun || 0) - dt);
  const stunned = e.stun > 0;
  const dxp = player.x - e.x;
  const dist = Math.abs(dxp);
  // máquina de estados: patrulha → carrega (telegrafia) → investe → volta
  e.state = e.state || 'patrol';
  e.stateT = (e.stateT || 0) - dt;
  if (stunned) {
    e.state = 'patrol';
    e.stateT = 0.6;
    e.vx *= 0.88;
  } else if (e.state === 'patrol') {
    if (e.onGround) {
      e.vx = e.dir * 1.25;
      if (dist < 8.5 && e.stateT <= 0 && player.y < e.y + 3) {
        e.state = 'wind';
        e.stateT = 0.42;
        e.dir = Math.sign(dxp) || e.dir;
        e.windFrom = { x: e.x, y: e.y };
        ctx.sfx('charge');
        ctx.particles.burst('spark', e.x, e.y + 0.4, 6, {
          color: ctx.biome.hazard.glow,
          spread: 1.8,
          life: 0.3,
          directionless: true,
        });
      }
    }
  } else if (e.state === 'wind') {
    // tremendo no lugar: o jogador vê de onde vem o ataque
    e.vx = Math.sin(e.stateT * 60) * 0.9;
    e.x = (e.windFrom ? e.windFrom.x : e.x) + Math.sin(e.stateT * 60) * 0.05;
    if (e.stateT <= 0) {
      const d = Math.hypot(dxp, player.y - e.y) || 1;
      e.vx = (dxp / d) * 8.6;
      if (player.y > e.y + 0.5) e.vy = Math.max(e.vy, 3.4);
      e.state = 'dash';
      e.stateT = 0.34;
      ctx.sfx('launch');
    }
  } else if (e.state === 'dash') {
    if (Math.random() < dt * 26) {
      ctx.particles.burst('dust', e.x, e.y, 1, {
        color: ctx.biome.metal.light,
        spread: 0.7,
        life: 0.3,
        directionless: true,
      });
    }
    if (e.stateT <= 0) {
      e.state = 'recover';
      e.stateT = 0.75;
      e.vx *= 0.3;
    }
  } else if (e.state === 'recover') {
    e.vx *= Math.pow(0.02, dt);
    if (e.stateT <= 0) {
      e.state = 'patrol';
      e.stateT = 0.9;
    }
  }
  const contacts = {};
  collide(e, level.activeSolids, dt, contacts);
  e.onGround = contacts.ground;
  if (contacts.wall) e.dir = -e.dir;
  if (contacts.ground) e.vx *= 0.82;
  // inclinação com limite de graus (o bloco se dobra ao levar tapa)
  const LEAN_MAX = (32 * Math.PI) / 180;
  const target = stunned ? Math.sin(e.stun * 15) * LEAN_MAX : 0;
  e.lean = (e.lean || 0) + (target - (e.lean || 0)) * Math.min(1, dt * 16);
  e.lean = Math.max(-LEAN_MAX, Math.min(LEAN_MAX, e.lean));
  // cai fora do mapa
  if (e.y < level.deathY) e.dead = true, (e.deathT = 0.001);
}

function updateFlyer(e, ctx, dt, player) {
  e.w = 1.1;
  e.h = 1.1;
  if (e.home === undefined) {
    e.home = { x: e.x, y: e.y };
  }
  const range = e.range || 2.4;
  // base: voo em oito preguiçoso ao redor do ninho
  const baseX = e.home.x + Math.sin(e.t * 0.85 + 1.2) * range;
  const baseY = e.home.y + Math.sin(e.t * 1.6) * 0.7;
  // se o jogador chega perto, ele "gruda" de leve (perseguição com velocidade limitada)
  const dpx = player.x - e.x;
  const dpy = player.y + 0.5 - e.y;
  const dp = Math.hypot(dpx, dpy);
  let tx = baseX;
  let ty = baseY;
  if (dp < 6.5) {
    const k = 1 - dp / 6.5;
    tx = baseX + (dpx - (baseX - e.x)) * 0.55 * k;
    ty = baseY + (dpy - (baseY - e.y)) * 0.5 * k;
  }
  const maxStep = (1.9 + (e.aggro || 0) * 0.8) * dt;
  e.x += Math.max(-maxStep, Math.min(maxStep, tx - e.x));
  e.y += Math.max(-maxStep, Math.min(maxStep, ty - e.y));
  e.home.x += (tx - e.home.x) * Math.min(1, dt * 0.5);
  if (Math.random() < dt * 2) {
    ctx.particles.burst('spark', e.x, e.y, 1, {
      color: ctx.biome.accent,
      spread: 0.4,
      life: 0.5,
      grav: -1,
      jitter: 0.4,
    });
  }
}

function updateSpike(e, level, ctx, dt) {
  e.vy = Math.max(e.vy - 34 * dt, -26);
  e.x += e.vx * dt;
  e.y += e.vy * dt;
  e.t += dt;
  e.life = (e.life || 3) - dt;
  if (e.life <= 0) e.dead = true, (e.deathT = 0.001);
  for (const s of level.activeSolids) {
    if (s.oneway) continue;
    if (e.x > s.x && e.x < s.x + s.w && e.y - 0.4 < s.y + s.h && e.y + 0.4 > s.y) {
      e.dead = true;
      e.deathT = 0.001;
      ctx.particles.burst('spark', e.x, e.y, 8, { color: ctx.biome.hazard.glow, spread: 4, life: 0.5, directionless: true });
      break;
    }
  }
  if (e.y < level.deathY) e.dead = true, (e.deathT = 0.001);
}

export function spawnBossProjectile(level, ctx, x, y, vx, vy) {
  level.enemies.push({
    type: 'spike',
    x,
    y,
    vx,
    vy,
    w: 0.9,
    h: 0.9,
    hp: 1,
    dead: false,
    hurt: 0,
    t: 0,
    life: 3.5,
    dir: Math.sign(vx) || 1,
  });
}

export function updateBoss(level, ctx, dt) {
  const b = level.boss;
  if (!b || b.defeated) {
    if (b && b.defeated) {
      b.t += dt;
      b.timer -= dt;
      if (b.timer < -1.2 && !b.exploded) {
        b.exploded = true;
        ctx.particles.burst('spark', b.x, b.y, 60, {
          color: ctx.biome.accent,
          spread: 12,
          life: 1.4,
          directionless: true,
          grav: 4,
        });
        ctx.particles.ring(b.x, b.y, 8, ctx.biome.accent2, 1.1);
        ctx.shake(1.1);
        ctx.sfx('break');
      }
    }
    return;
  }
  const player = ctx.player;
  b.t += dt;
  b.hurt = Math.max(0, b.hurt - dt);
  b.stun = Math.max(0, b.stun - dt);
  b.vy = Math.max(b.vy - 40 * dt, -30);
  b.timer -= dt;
  const dxp = player.x - b.x;
  b.facing = Math.sign(dxp) || b.facing;
  const arena = b.arena;

  if (b.stun > 0) {
    b.state = 'stun';
    b.vx *= 0.9;
  } else if (b.state === 'idle') {
    b.vx *= Math.pow(0.02, dt);
    if (b.timer <= 0) {
      const roll = Math.random();
      if (b.hp < b.maxHp * 0.55 && roll < 0.34) b.state = 'barrage';
      else if (roll < 0.55) b.state = 'charge';
      else if (roll < 0.8) b.state = 'slam';
      else b.state = 'hop';
      b.timer = b.state === 'barrage' ? 1.6 : b.state === 'charge' ? 1.3 : 2.4;
      b.sub = 0;
      ctx.sfx('boss');
    }
  } else if (b.state === 'hop' || b.state === 'slam') {
    const big = b.state === 'slam';
    if (b.onGround && b.timer > 0) {
      b.vy = big ? 25 : 14;
      b.vx = Math.max(-9, Math.min(9, dxp * (big ? 0.75 : 0.45)));
      b.onGround = false;
      ctx.particles.burst('dust', b.x, b.y - 1.4, 12, { color: ctx.biome.metal.light, spread: 4, life: 0.6, directionless: true });
    }
    if (b.timer <= 0) {
      b.state = 'idle';
      b.timer = 1.4;
    }
  } else if (b.state === 'charge') {
    b.vx = b.facing * 12;
    if (b.wallHit) b.stun = Math.max(b.stun, 0.8);
    if (b.timer <= 0) {
      b.state = 'idle';
      b.timer = 1.6;
      b.vx = 0;
    }
    if (Math.random() < dt * 20) {
      ctx.particles.burst('dust', b.x - b.facing * 1.4, b.y - 1.2, 2, {
        color: ctx.biome.terrain.bodyDark,
        spread: 2,
        life: 0.4,
      });
    }
  } else if (b.state === 'barrage') {
    b.vx *= 0.9;
    b.sub = (b.sub || 0) + dt;
    if (b.sub > 0.4) {
      b.sub = 0;
      const n = 3;
      for (let i = 0; i < n; i++) {
        const vy = 4 + i * 3.4;
        spawnBossProjectile(level, ctx, b.x + b.facing * 1.2, b.y + 0.4, b.facing * (7 + i * 1.3), vy);
      }
      ctx.sfx('launch');
      ctx.shake(0.18);
    }
    if (b.timer <= 0) {
      b.state = 'idle';
      b.timer = 1.5;
    }
  } else if (b.state === 'stun') {
    b.vx *= 0.85;
    if (b.stun <= 0) {
      b.state = 'idle';
      b.timer = 1.1;
    }
  }

  const wasAir = !b.onGround;
  const vyBefore = b.vy;
  const contacts = {};
  const body = { x: b.x, y: b.y, r: b.w * 0.42, vx: b.vx, vy: b.vy };
  collide(body, level.activeSolids, dt, contacts);
  b.x = body.x;
  b.y = body.y;
  b.vx = body.vx;
  b.vy = body.vy;
  b.onGround = contacts.ground;
  if (contacts.wall) {
    b.vx = -b.vx * 0.4;
    b.wallHit = b.state === 'charge';
  } else {
    b.wallHit = false;
  }
  b.x = Math.max(arena.x0, Math.min(arena.x1, b.x));

  // impacto no chão: onda de choque + atordoamento (janela de dano)
  if (contacts.ground && wasAir && vyBefore < -20) {
    ctx.shake(0.55);
    ctx.sfx('stomp');
    ctx.particles.ring(b.x, b.y - b.h * 0.45, 7, ctx.biome.hazard.glow, 0.7);
    ctx.particles.burst('dust', b.x, b.y - 1.4, 24, {
      color: ctx.biome.terrain.topShadow,
      spread: 9,
      up: 2,
      life: 0.8,
      directionless: true,
    });
    b.stun = 1.7;
    b.state = 'stun';
    // onda que viaja pelo chão
    for (const dir of [-1, 1]) {
      level.hazards.push({
        x: b.x + dir * 1.6,
        y: b.y - b.h * 0.5,
        w: 1.2,
        h: 1.1,
        kind: 'shock',
        active: true,
        dir,
        life: 1.1,
        speed: 9,
        bossWave: true,
      });
    }
  }
}

export function updateShockwaves(level, ctx, dt) {
  for (const h of level.hazards) {
    if (h.kind !== 'shock') continue;
    h.life -= dt;
    h.x += h.dir * h.speed * dt;
    h.y = (ctx.player.groundY ?? 0) * 0 + h.y;
    if (Math.random() < dt * 24) {
      ctx.particles.burst('spark', h.x, h.y + 0.4, 2, {
        color: ctx.biome.hazard.glow,
        spread: 2,
        life: 0.35,
        grav: 3,
      });
    }
    if (h.life <= 0) h.active = false;
  }
  level.hazards = level.hazards.filter((h) => h.kind !== 'shock' || h.life > 0);
}
