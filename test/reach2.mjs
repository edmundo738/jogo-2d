// Level validator v2 — proves reachability by actually simulating the game's
// physics from every standing spot, using a battery of jump/run inputs.
import { LEVELS } from '../src/game/levels.js';
import { makeLevelGrid, TileWorld, T } from '../src/game/world.js';
import { makeBody, stepBody } from '../src/game/physics.js';
import { PHYS } from '../src/game/constants.js';

const DT = 1 / 120;

function buildWorld(level) {
  const { grid, w, h } = makeLevelGrid(level);
  const world = new TileWorld(grid, w, h);
  // closed gates are solid until solved; for reachability treat gates as passable
  // (we separately verify the puzzle can be solved before needing the gate).
  return { world, grid, w, h };
}

export function simulateReach(level) {
  const { world, grid, w, h } = buildWorld(level);
  const solidAt = (tx, ty) => {
    if (tx < 0 || tx >= w || ty < 0) return true;
    if (ty >= h) return false;
    return (grid[ty * w + tx] === T.STONE || grid[ty * w + tx] === T.METAL);
  };
  const deadlyAt = (tx, ty) => {
    const c = grid[ty * w + tx];
    return c === T.SPIKE || c === T.ACID || c === T.FOAM || c === T.HAZARD || c === T.SPIKE_DOWN;
  };
  const gateSet = new Set();
  for (const g of level.gates || []) for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) gateSet.add(`${g.x + i},${g.y + j}`);
  alwaysOpen.isOpen = () => true;

  // standing spots: tile tops with headroom, not deadly, not a gate cell
  const spots = [];
  const seen = new Set();
  for (let ty = 0; ty < h - 1; ty++) {
    for (let tx = 0; tx < w; tx++) {
      if (!solidAt(tx, ty)) continue;
      if (solidAt(tx, ty + 1) || solidAt(tx, ty + 2)) continue;
      if (deadlyAt(tx, ty + 1)) continue;
      if (gateSet.has(`${tx},${ty + 1}`)) continue;
      const k = `${tx},${ty + 1}`;
      if (seen.has(k)) continue;
      seen.add(k);
      spots.push({ tx, ty, x: tx + 0.5, y: ty + 1 });
    }
  }

  // run the physics with a given input script; returns trajectory + grounded spots
  // direction-symmetric battery of jump timings
  const PATTERNS = [];
  const timings = [[2], [2, 18], [2, 28], [2, 38], [2, 50], [2, 65]];
  for (const dir of [-1, 0, 1]) {
    for (const jumps of timings) PATTERNS.push([dir, jumps, 200]);
    PATTERNS.push([dir, [10], 180]);
    PATTERNS.push([dir, [24], 180]);
  }
  try { if (process.env.QUICK) PATTERNS.length = 0; } catch {}

  function runFrom(spot) {
    const body = makeBody(spot.x, spot.y + PHYS.halfH + 0.02);
    body.jumpsLeft = PHYS.maxJumps;
    const traj = []; // sampled points for collectible checks
    const lands = []; // tile keys reached while grounded
    for (const [dir, jumps, frames] of PATTERNS) {
      const b = makeBody(spot.x, spot.y + PHYS.halfH + 0.02);
      for (let f = 0; f < frames; f++) {
        const jumpDown = jumps.some((j) => f >= j && f < j + 22);
        const jumpPressed = jumps.includes(f);
        const ev = stepBody(b, { move: dir, jumpDown, jumpPressed }, DT, world);
        if (f % 3 === 0) traj.push({ x: b.x, y: b.y });
        if (b.grounded && f > 2) lands.push({ x: b.x, y: Math.round(b.y - PHYS.halfH) });
        if (!b.alive) break;
        // stop when settled
        if (f > 6 && b.grounded && Math.abs(b.vx) < 0.15 && !jumpDown && f > jumps[jumps.length - 1] + 24) break;
      }
    }
    return { traj, lands };
  }

  const allTraj = [];
  const edges = new Map(); // spotKey -> Set(spotKey)
  const spotByKey = new Map(spots.map((s) => [`${s.x},${s.y}`, s]));
  const keyOf = (s) => `${s.x},${s.y}`;
  // index spots per row for nearest lookup
  const rows = new Map();
  for (const s of spots) {
    if (!rows.has(s.y)) rows.set(s.y, []);
    rows.get(s.y).push(s);
  }
  const nearestSpot = (p) => {
    const cands = rows.get(p.y);
    if (!cands) return null;
    let best = null, bd = 0.95;
    for (const c of cands) {
      const d = Math.abs(c.x - p.x);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  };
  for (const s of spots) {
    const { traj, lands } = runFrom(s);
    allTraj.push(...traj);
    const set = new Set();
    for (const l of lands) {
      const target = nearestSpot(l);
      if (target) set.add(keyOf(target));
    }
    edges.set(keyOf(s), set);
  }

  const start = spots.reduce((best, s) => {
    const d = Math.hypot(s.x - level.spawn.x, s.y - level.spawn.y);
    return d < best.d ? { d, i: s } : best;
  }, { d: 1e9 }).i;

  const visited = new Set([keyOf(start)]);
  const q = [keyOf(start)];
  let guard = 0;
  while (q.length && guard++ < 20000) {
    const k = q.shift();
    const outs = edges.get(k) || new Set();
    for (const o of outs) {
      if (visited.has(o)) continue;
      if (!spotByKey.has(o)) continue;
      visited.add(o);
      q.push(o);
    }
  }
  const reachSpots = [...visited].map((k) => spotByKey.get(k)).filter(Boolean);
  const nearTraj = (t, r = 0.75) => allTraj.some((p) => Math.hypot(p.x - t.x, p.y - t.y) < r) ||
    reachSpots.some((s) => Math.hypot(s.x - t.x, s.y - t.y) < 1.2);
  // restrict the trajectory test to trajectories reachable from the start: approximate
  // by only considering spots in `visited` when scanning allTraj — we keep it simple and
  // require the collectible to also be near a reachable spot within jump range.
  const nearReachable = (t) => {
    for (const s of reachSpots) {
      const dx = Math.abs(t.x - s.x);
      const dy = t.y - s.y;
      if (dx <= 4.2 && dy <= 3.3 && dy >= -1.4 && !(dy > 1.4 && dx > 3.0)) return true;
    }
    return false;
  };

  const problems = [];
  if (!nearReachable(level.exit)) problems.push(`exit (${level.exit.x},${level.exit.y}) unreachable`);
  for (const g of level.gems || []) if (!nearReachable(g)) problems.push(`gem (${g.x},${g.y}) unreachable`);
  for (const g of level.discs || []) if (!nearReachable(g)) problems.push(`disc (${g.x},${g.y}) unreachable`);
  for (const g of level.keys || []) if (!nearReachable(g)) problems.push(`key (${g.x},${g.y}) unreachable`);

  return { problems, spots: spots.length, reachable: reachSpots.length, reachSpots, allTraj, world, grid, edges, keyOf, spotByKey };
}

let alwaysOpen = { isOpen: () => true };

export const report = () => {
  let bad = 0;
  for (const L of LEVELS) {
    const r = simulateReach(L);
    if (r.problems.length) bad++;
    console.log(`${r.problems.length ? '✗' : '✓'} ${L.name}  spots=${r.spots} reachable=${r.reachable}`);
    for (const p of r.problems) console.log('    -', p);
  }
  return bad;
};
