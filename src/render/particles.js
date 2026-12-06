// Pooled 2.5D particle sprites. Billboards in the 3D scene, simulated in 2D (x,y).
import * as THREE from 'three';
import { sprite } from './textures.js';

const POOL = 520;

export class Particles {
  constructor(scene) {
    this.scene = scene;
    this.items = [];
    this.free = [];
    // every particle owns its material so opacity/colour stay independent
    for (let i = 0; i < POOL; i++) {
      const mat = new THREE.SpriteMaterial({
        map: sprite('spark'), transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const s = new THREE.Sprite(mat);
      s.visible = false;
      s.userData = {};
      scene.add(s);
      this.free.push(s);
    }
  }

  spawn(opts) {
    const s = this.free.pop();
    if (!s) return null;
    const {
      x = 0, y = 0, z = 0, vx = 0, vy = 0, vz = 0,
      life = 0.6, size = 0.3, endSize = 0, grow = -1,
      tex = 'spark', color = 0xffffff, gravity = 0, drag = 0,
      spin = 0, fadeIn = 0.02, additive = true, alpha = 1,
    } = opts;
    const t = typeof tex === 'string' ? sprite(tex) : tex;
    s.material.map = t;
    s.material.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    s.material.needsUpdate = true;
    s.position.set(x, y, z);
    s.scale.setScalar(size);
    s.material.color.setHex(color);
    s.material.opacity = alpha;
    s.visible = true;
    const ud = s.userData;
    ud.vx = vx; ud.vy = vy; ud.vz = vz;
    ud.life = life; ud.max = life; ud.size = size; ud.endSize = endSize;
    ud.gravity = gravity; ud.drag = drag; ud.fadeIn = fadeIn; ud.alpha = alpha;
    ud.baseRot = spin;
    ud.growType = grow;
    ud.flicker = Math.random() * 0.5;
    this.items.push(s);
    return s;
  }

  burst(x, y, z, n, opts = {}) {
    for (let i = 0; i < n; i++) {
      const a = opts.angle !== undefined
        ? opts.angle + (Math.random() - 0.5) * (opts.spread ?? Math.PI * 2)
        : Math.random() * Math.PI * 2;
      const sp = (opts.speed ?? 4) * (0.35 + Math.random() * 0.9);
      this.spawn({
        x: x + (Math.random() - 0.5) * (opts.jitter ?? 0.2),
        y: y + (Math.random() - 0.5) * (opts.jitter ?? 0.2),
        z: z + (Math.random() - 0.5) * (opts.zJitter ?? 0.18),
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp * (opts.flatY ? 0.35 : 1),
        vz: (Math.random() - 0.5) * (opts.vz ?? 1.2),
        life: (opts.life ?? 0.55) * (0.6 + Math.random() * 0.8),
        size: (opts.size ?? 0.26) * (0.6 + Math.random() * 0.8),
        endSize: opts.endSize ?? 0,
        tex: opts.tex ?? 'spark',
        color: Array.isArray(opts.color)
          ? opts.color[(Math.random() * opts.color.length) | 0]
          : (opts.color ?? 0xffffff),
        gravity: opts.gravity ?? 0,
        drag: opts.drag ?? 1.6,
        additive: opts.additive ?? true,
        alpha: opts.alpha ?? 1,
      });
    }
  }

  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const s = this.items[i];
      const u = s.userData;
      u.life -= dt;
      if (u.life <= 0) {
        s.visible = false;
        this.items.splice(i, 1);
        this.free.push(s);
        continue;
      }
      u.vy -= u.gravity * dt;
      const d = Math.exp(-u.drag * dt);
      u.vx *= d; u.vy *= d; u.vz *= d;
      s.position.x += u.vx * dt;
      s.position.y += u.vy * dt;
      s.position.z += u.vz * dt;
      const k = 1 - u.life / u.max;
      const size = u.endSize !== undefined && u.endSize !== null && u.growType < 0
        ? u.size + (u.endSize - u.size) * k
        : u.size;
      s.scale.setScalar(Math.max(0.0005, size));
      const fade = Math.min(1, (1 - k) * 3.2);
      s.material.opacity = u.alpha * fade * (0.75 + 0.25 * Math.sin(u.life * 40 + u.flicker * 10));
    }
  }

  clear() {
    for (const s of this.items) {
      s.visible = false;
      this.free.push(s);
    }
    this.items.length = 0;
  }
}
