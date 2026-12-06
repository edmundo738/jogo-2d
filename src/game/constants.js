// Pure, renderer-agnostic game tuning constants. World units are metres.
export const TILE = 1;

export const PHYS = {
  gravity: 34,
  maxFall: 24,
  runSpeed: 6.4,
  accelGround: 70,
  accelAir: 40,
  frictionGround: 78,
  frictionAir: 6,
  jumpVel: 12.6,
  jumpCut: 0.42,        // velocity multiplier when jump is released early
  coyote: 0.1,
  jumpBuffer: 0.12,
  maxJumps: 2,
  wallSlide: 5,
  wallJumpX: 8.2,
  wallJumpY: 12.0,
  wallJumpLock: 0.16,
  wallStickTime: 0.09,  // grace before sliding when holding into wall
  halfW: 0.3,
  halfH: 0.42,
  stepTolerance: 0.02,
  springVel: 21.5,
  trampolineVel: [16, 21, 25],
};

export const IK = {
  hipHeight: 0.24,      // body centre above ground when standing
  reach: 1.5,           // max leg reach
  restRadius: 0.56,     // comfortable elbow distance from hip
  stepThreshold: 0.2,   // how far a foot can drift before it re-plants
  stepTime: 0.085,      // seconds for a step arc
  stepLift: 0.16,       // max arc height
  bodies: 0.14,          // body bobbing amount
  legCount: 8,
  hipSpread: 0.11,
};

export const COLORS = {
  bgTop: 0x0a1020,
  bgBot: 0x16233f,
  fog: 0x0d1526,
  playerBody: '#ffd166',
  playerDark: '#2a3a55',
  eye: '#6ff2ff',
  exit: '#67ffb0',
  hazard: '#ff4d6d',
  stalker: '#ff8a3d',
  foam: '#9fe8ff',
  gold: '#ffd166',
  cyan: '#6ff2ff',
  honey: '#ffb347',
  purple: '#b98cff',
};

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const sign = (v) => (v < 0 ? -1 : v > 0 ? 1 : 0);
export const approach = (v, target, delta) =>
  v < target ? Math.min(v + delta, target) : Math.max(v - delta, target);

export function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}
export function easeInOutSine(t) {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}
export function easeOutBack(t) {
  const c = 1.70158;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
}

// tiny deterministic PRNG so decorative things look the same every load
export function makeRng(seed = 1337) {
  let s = seed >>> 0 || 1;
  return function rng() {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

export function overlap(a, b) {
  return (
    a.x - a.hw < b.x + b.hw &&
    a.x + a.hw > b.x - b.hw &&
    a.y - a.hh < b.y + b.hh &&
    a.y + a.hh > b.y - b.hh
  );
}

export function circleRect(cx, cy, r, r0, r1, c0, c1) {
  const nx = clamp(cx, r0, r1);
  const ny = clamp(cy, c0, c1);
  const dx = cx - nx;
  const dy = cy - ny;
  return dx * dx + dy * dy <= r * r;
}

export function formatTime(seconds) {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r.toFixed(1).padStart(4, '0')}`;
}
