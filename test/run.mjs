import { makeBody, stepBody } from '../src/game/physics.js';
import { TileWorld, makeLevelGrid, T } from '../src/game/world.js';
import { solveTwoBone, SpiderLegs } from '../src/game/ik.js';
import { PHYS, IK } from '../src/game/constants.js';
import { LEVELS } from '../src/game/levels.js';
import { simulateReach } from './reach2.mjs';

let pass = 0;
let fail = 0;
const ok = (cond, name, extra = '') => {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; console.log('  ✗', name, extra); }
};

function flatWorld() {
  const { grid, w, h } = makeLevelGrid({
    w: 24, h: 20,
    build: (g) => {
      g.rect(0, 0, 24, 2, T.STONE);   // ground, surface y=2
      g.rect(0, 0, 1, 20, T.STONE);
      g.rect(23, 0, 1, 20, T.STONE);
      g.rect(0, 19, 24, 1, T.STONE);
    },
  });
  return new TileWorld(grid, w, h);
}

const DT = 1 / 120;
function sim(world, body, input, seconds) {
  const n = Math.round(seconds / DT);
  const evs = [];
  for (let i = 0; i < n; i++) evs.push(stepBody(body, input, DT, world));
  return evs;
}

console.log('\nPHYSICS');
{
  const w = flatWorld();
  const b = makeBody(4, 2.5);
  sim(w, b, { move: 0, jumpDown: false, jumpPressed: false }, 0.5);
  ok(b.grounded, 'body rests on ground');
  ok(Math.abs(b.y - (2 + PHYS.halfH)) < 0.05, 'body sits on tile top', `y=${b.y}`);
}
{
  const w = flatWorld();
  const b = makeBody(4, 2.5);
  sim(w, b, { move: 1, jumpDown: false, jumpPressed: false }, 2.0);
  ok(b.x > 6, 'body runs right', `x=${b.x}`);
  ok(b.x + b.halfW < 23.2, 'body stopped by right wall');
}
{
  const w = flatWorld();
  const b = makeBody(4, 2.5);
  sim(w, b, { move: 0, jumpDown: false, jumpPressed: false }, 0.3);
  const y0 = b.y;
  let maxY = b.y;
  for (let i = 0; i < 200; i++) {
    stepBody(b, { move: 0, jumpDown: i < 40, jumpPressed: i === 0 }, DT, w);
    maxY = Math.max(maxY, b.y);
  }
  ok(maxY - y0 > 1.7, 'full jump clears 1.7 tiles', `h=${(maxY - y0).toFixed(2)}`);
  ok(b.grounded, 'body lands again');
}
{
  // variable jump height: releasing early is shorter
  const w = flatWorld();
  const measure = (holdFrames) => {
    const b = makeBody(4, 2.5);
    sim(w, b, { move: 0, jumpDown: false, jumpPressed: false }, 0.3);
    const y0 = b.y;
    let maxY = b.y;
    for (let i = 0; i < 200; i++) {
      stepBody(b, { move: 0, jumpDown: i < holdFrames, jumpPressed: i === 0 }, DT, w);
      maxY = Math.max(maxY, b.y);
    }
    return maxY - y0;
  };
  const shortH = measure(5);
  const fullH = measure(45);
  ok(shortH < fullH * 0.75, 'tap jump is much shorter than held jump', `${shortH.toFixed(2)} vs ${fullH.toFixed(2)}`);
}
{
  // coyote time
  const { grid, w: gw, h: gh } = makeLevelGrid({
    w: 24, h: 20,
    build: (g) => {
      g.rect(0, 0, 24, 2, T.STONE);
      g.rect(0, 0, 1, 20, T.STONE);
      g.rect(23, 0, 1, 20, T.STONE);
      g.rect(0, 8, 5, 1, T.STONE);
      g.clear(5, 2, 17, 1);
    },
  });
  const wr = new TileWorld(grid, gw, gh);
  const b = makeBody(4.4, 9.5);
  sim(wr, b, { move: 0, jumpDown: false, jumpPressed: false }, 0.3);
  ok(b.grounded, 'stands on ledge');
  let i = 0;
  while (i < 30 && b.grounded) { stepBody(b, { move: 1, jumpDown: false, jumpPressed: false }, DT, wr); i++; }
  const yBefore = b.y;
  const e = stepBody(b, { move: 1, jumpDown: true, jumpPressed: true }, DT, wr);
  ok(e.jumped, 'coyote jump available just after ledge');
  for (let k = 0; k < 30; k++) stepBody(b, { move: 0, jumpDown: true, jumpPressed: false }, DT, wr);
  ok(b.y > yBefore + 0.6, 'rose after coyote jump', `y=${b.y.toFixed(2)} before=${yBefore.toFixed(2)}`);
}
{
  // double jump
  const w = flatWorld();
  const b = makeBody(4, 2.5);
  sim(w, b, { move: 0, jumpDown: false, jumpPressed: false }, 0.3);
  const y0 = b.y;
  let maxY = b.y;
  let doubled = false;
  for (let i = 0; i < 260; i++) {
    const jumpPressed = i === 0 || i === 30;
    const e = stepBody(b, { move: 0, jumpDown: i < 60, jumpPressed }, DT, w);
    if (e.doubleJump) doubled = true;
    maxY = Math.max(maxY, b.y);
  }
  ok(doubled, 'second jump triggers in air');
  ok(maxY - y0 > 3.2, 'double jump goes ~3.5 tiles high', `h=${(maxY - y0).toFixed(2)}`);
}
{
  // no tunnelling at extreme speed
  const w = flatWorld();
  const b = makeBody(4, 12);
  b.vy = -120;
  for (let i = 0; i < 60; i++) stepBody(b, { move: 0, jumpDown: false, jumpPressed: false }, 1 / 60, w);
  ok(b.y > 2 && b.y < 3.2, 'fast fall does not tunnel', `y=${b.y}`);
  ok(b.grounded, 'grounded after fast fall');
}
{
  // wall jump
  const w = flatWorld();
  const b = makeBody(3, 6);
  sim(w, b, { move: -1, jumpDown: false, jumpPressed: false }, 0.4);
  ok(b.wallDir === -1, 'wall detected on the left');
  const e = stepBody(b, { move: -1, jumpDown: true, jumpPressed: true }, DT, w);
  ok(e.wallJump, 'wall jump fires');
  ok(b.vx > 2, 'wall jump pushes away from wall', `vx=${b.vx.toFixed(2)}`);
}

console.log('\nIK');
{
  const { jx, jy } = solveTwoBone(0, 0, 0.5, -0.5, 0.6, 0.6, -1);
  const d1 = Math.hypot(jx, jy);
  const d2 = Math.hypot(0.5 - jx, -0.5 - jy);
  ok(Math.abs(d1 - 0.6) < 1e-6, 'bone 1 length preserved', d1);
  ok(Math.abs(d2 - 0.6) < 1e-6, 'bone 2 length preserved', d2);
}
{
  const r = solveTwoBone(0, 0, 3, 0, 0.5, 0.5);
  ok(r.clamped, 'flags unreachable target');
  ok(Math.abs(r.jy) < 0.05, 'bends straight when maxed', `${r.jx.toFixed(3)},${r.jy.toFixed(3)}`);
}
{
  const w = flatWorld();
  const legs = new SpiderLegs(w);
  ok(legs.legs.length === 8, 'spider has eight legs');
  const groups = new Set(legs.legs.map((l) => l.group));
  ok(groups.size === 2, 'legs split into two gait groups');
  legs.plantAll(4, 2.5);
  const feet0 = legs.legs.map((l) => ({ ...l.foot }));
  ok(feet0.every((f) => Math.abs(f.y - 2) < 0.12), 'feet snapped onto the floor', JSON.stringify(feet0.map((f) => f.y.toFixed(2))));

  let x = 4;
  for (let i = 0; i < 240; i++) {
    x += 4 * (1 / 60);
    legs.update(1 / 60, x, 2.5, 4, true);
  }
  // Measure from the hip the IK actually aims from (body + hipHeight), not from the
  // body centre: the legs hang below the chassis.
  const hipY = 2.5 + (IK.hipHeight ?? 0.24);
  const feet1 = legs.legs.map((l) => ({ ...l.foot }));
  ok(feet1.every((f, i) => Math.hypot(f.x - (x + legs.legs[i].hipX), f.y - hipY) < legs.L1 + legs.L2 + 0.01),
    'every foot stays within leg reach',
    JSON.stringify(feet1.map((f, i) => Math.hypot(f.x - (x + legs.legs[i].hipX), f.y - hipY).toFixed(2))));
  const landed = legs.legs.filter((l) => !l.stepping && l.lift < 0.01);
  ok(landed.length >= 2, 'several feet are planted at any moment', String(landed.length));
  ok(landed.every((l) => Math.abs(l.foot.y - 2) < 0.15), 'planted feet stay on the floor',
    JSON.stringify(landed.map((l) => l.foot.y.toFixed(2))));
  // --- IK regressions found by the gameplay bot
  ok(legs.legs.every((l) => l.foot.y >= 1.9), 'no foot sinks through the floor',
    JSON.stringify(legs.legs.map((l) => l.foot.y.toFixed(2))));
  {
    // never more than half the legs in the air (spider gait, always standing)
    const legs2 = new SpiderLegs(w, { L1: 0.56, L2: 0.56, hipHeight: 0.24, restRadius: 0.5 });
    legs2.plantAll(4, 2.5);
    let worstAir = 0;
    let tallest = 0;
    let px = 4;
    for (let i = 0; i < 300; i++) {
      px += 5 * (1 / 60);
      legs2.update(1 / 60, px, 2.5, 5, true);
      worstAir = Math.max(worstAir, legs2.legs.filter((l) => l.stepping).length);
      const hy = legs2.hipY(2.5);
      for (const l of legs2.legs) {
        tallest = Math.max(tallest, Math.hypot(l.foot.x - (px + l.hipX), l.foot.y - hy) / (legs2.L1 + legs2.L2));
      }
    }
    ok(worstAir <= 4, 'never more than half the legs lift at once', String(worstAir));
    ok(tallest <= 1.0, 'legs never hyper-extend', tallest.toFixed(2));
  }
  {
    // airborne: legs curl in instead of dangling stretched
    const legs3 = new SpiderLegs(w, { L1: 0.56, L2: 0.56, hipHeight: 0.24, restRadius: 0.5 });
    legs3.plantAll(4, 2.5);
    for (let i = 0; i < 30; i++) legs3.update(1 / 60, 4, 5.5, 0, false);
    const hy = legs3.hipY(5.5);
    const far = Math.max(...legs3.legs.map((l) => Math.hypot(l.foot.x - (4 + l.hipX), l.foot.y - hy) / (legs3.L1 + legs3.L2)));
    ok(far <= 0.95, 'legs tuck in while airborne', far.toFixed(2));
  }
  const stepped = feet1.filter((f, i) => Math.abs(f.x - feet0[i].x) > 0.1).length;
  ok(stepped >= 6, 'most legs stepped while walking', stepped);
  ok(legs.legs.filter((l) => l.stepping).length < 8, 'not all legs lift at once');
}
{
  const w = flatWorld();
  const legs = new SpiderLegs(w);
  legs.plantAll(4, 10);
  for (let i = 0; i < 60; i++) legs.update(1 / 60, 4, 10, 0, false);
  ok(legs.legs.every((l) => Math.hypot(l.foot.x - 4, l.foot.y - 10) < 2.2), 'mid-air feet stay near the body');
}

console.log('\nLEVELS');
for (const L of LEVELS) {
  const { grid, w, h } = makeLevelGrid(L);
  const world = new TileWorld(grid, w, h);
  ok(grid.length === w * h, `${L.name}: grid size`);
  ok(world.charAt(Math.floor(L.spawn.x), Math.floor(L.spawn.y)) === '.', `${L.name}: spawn is free`);
  ok(world.charAt(Math.floor(L.exit.x), Math.floor(L.exit.y)) === '.', `${L.name}: exit is free`);
  ok(!!world.floorBelow(L.spawn.x, L.spawn.y - 0.5, 14), `${L.name}: spawn above ground`);
  ok(!!world.floorBelow(L.exit.x, L.exit.y, 3), `${L.name}: exit has ground below`);
  ok(!!(L.name && L.hint), `${L.name}: has tutorial hint`);

  const r = simulateReach(L);
  ok(r.problems.length === 0, `${L.name}: everything reachable`, r.problems.join('; '));
}

console.log('\nPUZZLE SOLVABILITY');
{
  // every gate must have a button/plate/key that opens it
  for (const L of LEVELS) {
    const groups = new Map();
    for (const g of L.gates || []) {
      const has = (L.buttons || []).some((b) => b.group === g.group) ||
        (L.plates || []).some((p) => p.group === g.group) ||
        (L.keys || []).some((k) => k.group === g.group);
      ok(has, `${L.name}: gate group ${g.group} has a switch`);
    }
    // every plate needs a crate that can physically reach it on the same floor
    for (const p of L.plates || []) {
      const crate = (L.crates || []).some((c) => Math.abs(c.y - p.y) < 1.5);
      ok(crate, `${L.name}: plate at (${p.x},${p.y}) has a crate on its level`);
    }
    // keys/buttons must be reachable too (checked above) and plates stand on solid ground
    const { grid, w, h } = makeLevelGrid(L);
    const world = new TileWorld(grid, w, h);
    for (const p of L.plates || []) {
      ok(world.isSolid(p.x, p.y - 0.5), `${L.name}: plate at (${p.x},${p.y}) sits on solid ground`);
    }
    for (const b of L.buttons || []) {
      ok(world.isSolid(b.x, b.y - 0.5), `${L.name}: button at (${b.x},${b.y}) sits on solid ground`);
    }
  }
}

console.log(`\n${pass} passed, ${fail} failed\n`);
process.exit(fail ? 1 : 0);
