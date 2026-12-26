// Geração procedural dos andares — roguelite com garantia de percurso:
// cada vão é saltável, cada subida é alcançável, cada mecanismo tem sua manivela antes.
import { RNG } from '../core/rng.js';
import { biomeForFloor, BIOMES } from '../art/palette.js';

export const PLAYER_RADIUS = 0.42;
export const FLOORS = 5;

const CHUNK_TABLE = (depth) => [
  ['flat', 3],
  ['gap', 3],
  ['stairs', depth > 0 ? 2 : 1],
  ['floating', 2],
  ['moving', depth > 0 ? 2 : 1],
  ['spikes', 2],
  ['vine', depth > 0 ? 2 : 1],
  ['saw', depth > 1 ? 2 : 1],
  ['arena', 2],
  ['gate', 2],
  ['bridge', depth > 0 ? 2 : 1],
  ['crates', 2],
];

class Builder {
  constructor(floor, rng) {
    this.floor = floor;
    this.rng = rng;
    this.solids = [];
    this.hazards = [];
    this.coins = [];
    this.crates = [];
    this.enemies = [];
    this.cranks = [];
    this.movers = [];
    this.vines = [];
    this.decor = [];
    this.bridges = [];
    this.gates = [];
    this.x = 0;
    this.top = 0;
    this.groundStart = 0;
    this.spawn = { x: 3, y: 1.2 };
    this.safeUntil = 0;
    this.crankId = 0;
    this.lastGround = { x: 7, top: 0 };
  }

  ground(w, top = this.top, opts = {}) {
    const depth = opts.depth ?? 9;
    const solid = {
      x: this.x,
      y: top - depth,
      w,
      h: depth,
      type: opts.type || 'terrain',
      tag: 'ground',
    };
    this.solids.push(solid);
    this.lastGround = { x: this.x, top };
    this.top = top;
    this.x += w;
    if (!opts.silent) this.decorateGround(solid);
    return solid;
  }

  platform(x, w, top, opts = {}) {
    const h = opts.h ?? 0.85;
    const solid = {
      x,
      y: top - h,
      w,
      h,
      type: opts.type || 'terrain',
      oneway: !!opts.oneway,
      tag: 'platform',
    };
    this.solids.push(solid);
    return solid;
  }

  decorateGround(solid) {
    const rng = this.rng;
    const n = Math.max(1, Math.floor(solid.w / 5));
    for (let i = 0; i < n; i++) {
      if (rng.chance(0.55)) {
        this.decor.push({
          kind: rng.weighted([
            ['lantern', 3],
            ['mushroom', 2],
            ['flower', 3],
            ['sign', 1],
            ['crystal', 1],
          ]),
          x: solid.x + rng.range(1, solid.w - 1),
          y: solid.y + solid.h,
        });
      }
    }
    if (rng.chance(0.3) && solid.w > 7) {
      this.decor.push({ kind: 'torii', x: solid.x + solid.w * 0.5, y: solid.y + solid.h });
    }
  }

  addCoins(x, y, n, spacing = 0.85, arc = 0) {
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0.5 : i / (n - 1);
      this.coins.push({
        x: x + i * spacing,
        y: y + Math.sin(t * Math.PI) * arc,
        taken: false,
        phase: this.rng.range(0, 6.28),
      });
    }
  }

  coinArcOverGap(x0, span, y0) {
    const n = Math.max(2, Math.round(span / 0.9));
    this.addCoins(x0 + 0.4, y0 + 1.4, n, span / Math.max(1, n - 1), 1.5);
  }

  addHazard(x, y, w, h, kind = 'spike', extra = {}) {
    this.hazards.push({ x, y, w, h, kind, active: true, ...extra });
  }

  addEnemy(type, x, y, extra = {}) {
    this.enemies.push({
      type,
      x,
      y,
      dir: this.rng.chance(0.5) ? -1 : 1,
      vy: 0,
      hp: type === 'block' ? 2 : 1,
      dead: false,
      hurt: 0,
      t: this.rng.range(0, 6.28),
      range: 2.4,
      ...extra,
    });
  }

  addCrank(x, y, mechanism) {
    const id = this.crankId++;
    this.cranks.push({
      id,
      x,
      y,
      active: false,
      angle: 0,
      target: 0,
      mechanism,
      pulse: 0,
    });
    return id;
  }

  /* ---------------------- blocos de nível ---------------------- */

  flat() {
    const rng = this.rng;
    const w = rng.range(8, 14);
    this.ground(w, this.top);
    if (rng.chance(0.7)) this.addCoins(this.x - w + 1.5, this.top + 1.1, rng.int(3, 6));
    if (rng.chance(0.6) && this.floor > 0) this.addEnemy('block', this.x - w * 0.5, this.top + 1);
    if (rng.chance(0.4)) this.addCrateStack(this.x - w * 0.75, this.top);
  }

  gap() {
    const rng = this.rng;
    const span = Math.min(3.2, rng.range(1.9, 2.6 + this.floor * 0.12));
    const dy = rng.pick([0, 0, 1, -1, 1]);
    this.coinArcOverGap(this.x, span, this.top);
    this.x += span;
    this.ground(rng.range(6, 11), this.top + dy);
  }

  stairs() {
    const rng = this.rng;
    const steps = rng.int(3, 5);
    const dir = rng.chance(0.6) ? 1 : -1;
    for (let i = 0; i < steps; i++) {
      const top = this.top + dir * 0.85;
      this.ground(rng.range(2.4, 3.6), Math.max(-3, Math.min(7, top)), { silent: i > 0 });
    }
    this.addCoins(this.x - 3, this.top + 1.1, 3);
    if (rng.chance(0.5)) this.addEnemy('block', this.x - 2, this.top + 0.8);
  }

  floating() {
    const rng = this.rng;
    const base = this.top;
    const span = rng.range(5, 8);
    this.coinArcOverGap(this.x, span, base);
    const pads = rng.int(2, 3);
    for (let i = 0; i < pads; i++) {
      const px = this.x + (i + 0.5) * (span / pads);
      const top = base + rng.range(0.6, 2.2);
      this.platform(px - 1.3, rng.range(2.2, 3.2), top, { oneway: rng.chance(0.35) });
      if (rng.chance(0.7)) this.addCoins(px - 0.8, top + 1.2, 2, 0.8);
    }
    this.x += span;
    this.ground(rng.range(6, 10), base + rng.pick([0, 0, 1]));
  }

  moving() {
    const rng = this.rng;
    const span = rng.range(4.5, 6.5);
    const startX = this.x + 0.4;
    const y = this.top + 0.4;
    const mover = {
      x: startX,
      y: y - 0.8,
      w: 3,
      h: 0.8,
      ax: startX,
      ay: y - 0.8,
      bx: startX + span - 1.2,
      by: y - 0.8,
      t: 0,
      speed: rng.range(0.22, 0.38),
      phase: rng.range(0, 1),
      vertical: false,
      solid: null,
      dx: 0,
      dy: 0,
      type: 'metal',
    };
    mover.solid = { x: mover.x, y: mover.y, w: mover.w, h: mover.h, type: 'metal', tag: 'mover', mover };
    this.movers.push(mover);
    this.coinArcOverGap(this.x, span, this.top);
    this.x += span;
    this.ground(rng.range(6, 10), this.top + rng.pick([0, 0, 1]));
  }

  spikes() {
    const rng = this.rng;
    const w = rng.range(7, 10);
    const x0 = this.x;
    this.ground(w, this.top);
    const spikesW = Math.min(w - 2.5, rng.range(2.5, 4.5));
    this.addHazard(x0 + (w - spikesW) / 2, this.top, spikesW, 0.8, 'spike');
    this.addCoins(x0 + w * 0.5 - 1, this.top + 2.2, 3, 0.9, 0.4);
    // plataformas para atravessar por cima
    this.platform(x0 + 0.6, 2.2, this.top + 1.8, { oneway: true });
    this.platform(x0 + w - 2.8, 2.2, this.top + 1.8, { oneway: true });
    if (rng.chance(0.5)) this.addEnemy('flyer', x0 + w * 0.5, this.top + 3.2, { range: 2.5 });
  }

  vine() {
    const rng = this.rng;
    const w = rng.range(7, 10);
    const x0 = this.x;
    this.ground(w, this.top);
    const climbH = rng.range(3, 5);
    this.vines.push({
      x: x0 + w * 0.5 - 0.55,
      y: this.top,
      w: 1.1,
      h: climbH,
    });
    // ledge no topo com recompensa
    const ledgeTop = this.top + climbH + 0.2;
    this.platform(x0 + w * 0.5 - 2.2, 4.4, ledgeTop, { oneway: true });
    this.addCoins(x0 + w * 0.5 - 1.4, ledgeTop + 1.1, 4, 0.9);
    if (rng.chance(0.45)) this.decor.push({ kind: 'lantern', x: x0 + w * 0.5 + 1.4, y: ledgeTop });
    if (rng.chance(0.4)) this.addEnemy('block', x0 + 1.5, this.top + 1);
  }

  saw() {
    const rng = this.rng;
    const w = rng.range(8, 11);
    const x0 = this.x;
    this.ground(w, this.top);
    const cx = x0 + w * 0.5;
    this.addHazard(cx - 0.9, this.top - 3.2, 1.8, 1.8, 'saw', {
      rail: { x: cx - 0.9, y0: this.top - 3.2, y1: this.top + 2.6 },
      t: rng.range(0, 6.28),
      spin: rng.range(2, 4),
      axis: rng.chance(0.4) ? 'x' : 'y',
    });
    this.addCoins(cx + 2, this.top + 1.1, 3);
    if (rng.chance(0.5)) this.addEnemy('flyer', x0 + w - 2, this.top + 2.5, { range: 2 });
  }

  arena() {
    const rng = this.rng;
    const w = rng.range(11, 14);
    const x0 = this.x;
    this.ground(w, this.top);
    this.addCoins(x0 + 2, this.top + 1.1, 4, 1);
    const n = Math.min(3, 1 + this.floor);
    for (let i = 0; i < n; i++) {
      const type = rng.chance(0.65) ? 'block' : 'flyer';
      this.addEnemy(type, x0 + 3 + i * (w / (n + 1)), this.top + (type === 'flyer' ? 2.6 : 1), {
        range: rng.range(1.5, 3),
      });
    }
  }

  crateRoom() {
    const rng = this.rng;
    const w = rng.range(8, 11);
    const x0 = this.x;
    this.ground(w, this.top);
    this.addCrateStack(x0 + 2, this.top);
    if (rng.chance(0.6)) this.addCrateStack(x0 + w - 3, this.top);
    if (rng.chance(0.5)) this.addEnemy('block', x0 + w * 0.5, this.top + 1);
  }

  addCrateStack(x, top) {
    const rng = this.rng;
    // no máximo 2 caixotes: acima disso o caminho vira parede intransponível
    const n = rng.int(1, 2);
    for (let i = 0; i < n; i++) {
      this.crates.push({
        x: x + (i % 2) * 1.05,
        y: top + i * 1.05,
        w: 1,
        h: 1,
        hp: 1,
        broken: false,
        shake: 0,
        coins: rng.int(1, 3),
      });
    }
  }

  gate() {
    const rng = this.rng;
    // área plana, manivela em plataforma lateral, portão bloqueando
    const w = 9;
    const x0 = this.x;
    this.ground(w, this.top);
    const gateX = x0 + w - 2.2;
    const gateH = 4.2;
    const gate = {
      x: gateX,
      y: this.top,
      w: 1.1,
      h: gateH,
      open: 0,
      opening: false,
      crankId: this.crankId,
      solid: { x: gateX, y: this.top, w: 1.1, h: gateH, type: 'metal', tag: 'gate' },
      glow: 0,
    };
    this.gates.push(gate);
    // manivela sobre um pilarzinho antes do portão
    const crankX = x0 + 2.2;
    const pillarTop = this.top + rng.range(1.3, 1.85);
    this.platform(crankX - 1, 2.2, pillarTop, { type: 'metal' });
    this.addCrank(crankX, pillarTop + 0.15, { type: 'gate', gate });
    this.addCoins(crankX - 0.5, pillarTop + 1.3, 2, 0.8);
    // moedas atrás do portão
    this.addCoins(gateX + 1.6, this.top + 1.2, 2, 0.8);
  }

  bridge() {
    const rng = this.rng;
    const span = rng.range(5, 7);
    const w = 7;
    const x0 = this.x;
    this.ground(w, this.top);
    // ponte deslizante: sólido que entra no vão ao ativar a manivela
    const bx = x0 + w + span - 3.2;
    const bridge = {
      x: x0 + w - 4.5,
      y: this.top - 0.9,
      w: 3.6,
      h: 0.9,
      ax: x0 + w - 4.5,
      ay: this.top - 0.9,
      bx,
      by: this.top - 0.9,
      t: 0,
      target: 0,
      active: false,
      solid: null,
      type: 'metal',
      dx: 0,
      dy: 0,
      isBridge: true,
    };
    bridge.solid = { x: bridge.x, y: bridge.y, w: bridge.w, h: bridge.h, type: 'metal', tag: 'bridge', mover: bridge };
    this.movers.push(bridge);
    this.bridges.push(bridge);
    this.addCrank(x0 + 2.2, this.top + 0.18, { type: 'bridge', bridge });
    this.coinArcOverGap(x0 + w, span, this.top);
    this.x += span;
    this.ground(rng.range(6, 10), this.top + rng.pick([0, 1]));
  }

  /* ---------------------- montagem ---------------------- */
  build() {
    const rng = this.rng;
    // área inicial segura
    this.ground(10, 0);
    this.decor.push({ kind: 'torii', x: 4.5, y: 0 });
    this.decor.push({ kind: 'lantern', x: 8.6, y: 0 });
    const depth = this.floor;
    const segmentCount = 9 + this.floor * 2;
    // plano de segmentos: sorteio + garantia de mecanismos e obstáculos-chave
    const plan = [];
    for (let i = 0; i < segmentCount; i++) plan.push(rng.weighted(CHUNK_TABLE(depth)));
    const place = (kind, at) => {
      const idx = Math.max(2, Math.min(plan.length - 2, Math.round(plan.length * at)));
      if (!plan.includes(kind)) plan[idx] = kind;
    };
    place('gate', 0.26);
    place('bridge', 0.52);
    if (this.floor >= 1) place('gate', 0.76);
    if (this.floor >= 1) place('spikes', 0.4);
    if (this.floor >= 2) place('saw', 0.62);
    if (this.floor >= 1) place('moving', 0.64);
    for (let i = 0; i < plan.length; i++) {
      const kind = plan[i];
      const fn = kind === 'crates' ? 'crateRoom' : kind;
      this[fn]();
      // respiros de plataforma para não emendar dois obstáculos pesados
      if (i % 3 === 2) this.flat();
    }
    // corredor final + portal
    this.ground(12, this.top);
    this.addCoins(this.x - 8, this.top + 1.1, 4, 1);
    const exit = {
      x: this.x - 4.6,
      y: this.top,
      w: 2.4,
      h: 3.6,
      ready: false,
      pulse: 0,
    };
    this.decor.push({ kind: 'lantern', x: this.x - 7, y: this.top });
    this.decor.push({ kind: 'lantern', x: this.x - 2.4, y: this.top });

    const width = this.x + 6;
    return {
      floor: this.floor + 1,
      biome: biomeForFloor(this.floor + 1),
      width,
      spawn: this.spawn,
      solids: this.solids,
      hazards: this.hazards,
      coins: this.coins,
      crates: this.crates,
      enemies: this.enemies,
      cranks: this.cranks,
      gates: this.gates,
      movers: this.movers,
      vines: this.vines,
      decor: this.decor.map((d) => ({ ...d, seed: rng.next() })),
      exit,
      boss: null,
      activeSolids: [],
    };
  }
}

function buildBossFloor(floor, rng) {
  const b = new Builder(floor, rng);
  b.ground(14, 0);
  b.decor.push({ kind: 'torii', x: 5, y: 0 });
  b.ground(10, 0);
  // arena
  const arenaTop = 0;
  b.ground(26, arenaTop);
  b.platform(4, 3.2, 3.0, { type: 'metal' });
  b.platform(24, 3.2, 3.0, { type: 'metal' });
  b.addCoins(14, 2.2, 6, 1.2);
  b.ground(12, 0);
  const width = b.x + 6;
  const exit = { x: b.x - 5, y: 0, w: 2.4, h: 3.6, ready: false, pulse: 0 };
  return {
    floor: floor + 1,
    biome: biomeForFloor(floor + 1),
    width,
    spawn: { x: 3, y: 1.2 },
    solids: b.solids,
    hazards: b.hazards,
    coins: b.coins,
    crates: b.crates,
    enemies: [],
    cranks: b.cranks,
    gates: b.gates,
    movers: b.movers,
    vines: b.vines,
    decor: b.decor,
    exit,
    boss: {
      x: width * 0.58,
      y: 3.2,
      w: 3.2,
      h: 3.2,
      hp: 8 + floor * 2,
      maxHp: 8 + floor * 2,
      vx: 0,
      vy: 0,
      state: 'idle',
      timer: 1.5,
      hurt: 0,
      facing: -1,
      defeated: false,
      stun: 0,
      arena: { x0: width * 0.3, x1: width * 0.92 },
      shockwaves: [],
      phase: 0,
      t: 0,
    },
    activeSolids: [],
  };
}

export function generateFloor(floorIndex, seed) {
  const rng = new RNG(seed ^ ((floorIndex + 1) * 0x9e3779b9));
  const floor = Math.min(floorIndex, FLOORS - 1);
  const level = floor === FLOORS - 1 ? buildBossFloor(floor, rng) : new Builder(floor, rng).build();

  // sólidos ativos = terreno + plataformas + móveis + portões + caixotes
  const actives = [];
  for (const s of level.solids) actives.push(s);
  for (const m of level.movers) actives.push(m.solid);
  for (const g of level.gates) actives.push(g.solid);
  for (const c of level.crates) {
    actives.push({
      x: c.x,
      y: c.y,
      w: c.w,
      h: c.h,
      type: 'wood',
      tag: 'crate',
      crate: c,
      oneway: false,
    });
  }
  // ---- garantia de travessia: todo vão de chão tem degrau, móvel ou ponte ----
  {
    const MAX_STEP = 3.4; // alcance horizontal confortável do pulo
    const MAX_RISE = 2.3; // subida confortável
    const topOf = (s) => s.y + s.h;
    const grounds = level.solids.filter((s) => s.tag === 'ground').sort((a, b) => a.x - b.x);
    const helpers = [];
    for (const m of level.movers) helpers.push(m.solid);
    for (const b of level.bridges || []) if (b.solid) helpers.push(b.solid);
    for (const s of level.solids) if (s.tag === 'platform') helpers.push(s);
    const added = [];
    const addStone = (x, w, top) => {
      const h = 0.7;
      const stone = { x, y: top - h, w, h, type: 'terrain', tag: 'platform', oneway: false, stepping: true };
      level.solids.push(stone);
      helpers.push(stone);
      added.push(stone);
      return stone;
    };

    for (let i = 0; i < grounds.length - 1; i++) {
      const a = grounds[i];
      const b = grounds[i + 1];
      let edge = a.x + a.w;
      let edgeTop = topOf(a);
      const gapTotal = b.x - edge;
      if (gapTotal <= MAX_STEP) continue;
      const inside = helpers
        .filter((s) => s.x + s.w > edge - 0.1 && s.x < b.x + 0.1 && topOf(s) > edgeTop - 2.4 && topOf(s) < edgeTop + MAX_RISE + 0.3 && !added.includes(s))
        .sort((p1, p2) => p1.x - p2.x);
      for (const s of inside) {
        if (s.x - edge > MAX_STEP) break;
        if (topOf(s) - edgeTop > MAX_RISE) continue;
        edge = Math.max(edge, s.x + s.w);
        edgeTop = topOf(s);
        if (edge >= b.x) break;
      }
      let guard = 0;
      while (b.x - edge > MAX_STEP && guard++ < 10) {
        const w = 1.8;
        const x = Math.min(edge + MAX_STEP - 0.7, b.x - w - 0.15);
        if (x <= edge) break;
        addStone(x, w, edgeTop);
        edge = x + w;
      }
    }
    for (const s of added) actives.push(s);
  }

  level.activeSolids = actives;
  level.biomeMeta = BIOMES.find((x) => x.id === level.biome.id) || level.biome;
  level.crankTotal = level.cranks.length;
  level.crankDone = 0;
  level.time = 0;
  level.deathY = -14;
  return level;
}
