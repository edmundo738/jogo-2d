// Game-feel systems: hit-stop, camera shake, zoom kicks, slow-mo, rumble.
import { clamp, lerp } from './constants.js';

export class Feel {
  constructor() {
    this.hitStop = 0;
    this.slowmo = 0;
    this.slowmoScale = 1;
    this.shake = 0;
    this.shakeDecay = 6;
    this.zoomKick = 0;
    this.flash = 0;
    this.flashColor = '#ffffff';
    this.chroma = 0;
    this.pauseFor = 0;
    this.timeScale = 1;
    this.freezeFrame = 0;
  }

  stop(t = 0.06) { this.hitStop = Math.max(this.hitStop, t); }
  addShake(v) { this.shake = Math.min(1.4, this.shake + v); }
  kick(z) { this.zoomKick += z; }
  slow(scale = 0.25, time = 0.35) {
    this.slowmo = Math.max(this.slowmo, time);
    this.slowmoScale = Math.min(this.slowmoScale, scale);
  }
  screenFlash(color = '#ffffff', amount = 0.5) {
    this.flash = Math.max(this.flash, amount);
    this.flashColor = color;
  }
  pause(t = 0.2) { this.pauseFor = Math.max(this.pauseFor, t); }

  update(dt) {
    this.hitStop = Math.max(0, this.hitStop - dt);
    this.pauseFor = Math.max(0, this.pauseFor - dt);
    if (this.slowmo > 0) {
      this.slowmo -= dt;
      if (this.slowmo <= 0) this.slowmoScale = 1;
    }
    this.shake = Math.max(0, this.shake - this.shakeDecay * dt * Math.max(0.3, this.shake));
    this.zoomKick *= Math.exp(-7 * dt);
    this.flash *= Math.exp(-6 * dt);
    this.chroma *= Math.exp(-5 * dt);
  }

  get scale() {
    if (this.pauseFor > 0) return 0;
    if (this.hitStop > 0) return 0.02;
    if (this.slowmo > 0) return this.slowmoScale;
    return 1;
  }

  shakeOffset(t) {
    if (this.shake <= 0.001) return { x: 0, y: 0 };
    const a = this.shake * this.shake;
    return {
      x: Math.sin(t * 61.3) * a * 0.42 + Math.sin(t * 27.1) * a * 0.18,
      y: Math.cos(t * 47.7) * a * 0.38 + Math.sin(t * 33.9) * a * 0.2,
    };
  }
}

// springy number for squash & stretch
export class Spring {
  constructor(value = 0, stiffness = 220, damping = 18) {
    this.value = value;
    this.target = value;
    this.vel = 0;
    this.k = stiffness;
    this.d = damping;
  }
  set(v) { this.target = v; return this; }
  add(v) { this.target += v; return this; }
  impulse(v) { this.vel += v; return this; }
  update(dt) {
    const a = (this.target - this.value) * this.k - this.vel * this.d;
    this.vel += a * dt;
    this.value += this.vel * dt;
    return this.value;
  }
  snap(v) { this.value = v; this.target = v; this.vel = 0; }
}

export function easeOutExpo(t) {
  return t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
}
export function easeOutElastic(t) {
  const c4 = (2 * Math.PI) / 3;
  return t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
}
export function pulse(t, speed = 1) {
  return (Math.sin(t * speed * Math.PI * 2) + 1) / 2;
}
export { clamp, lerp };
