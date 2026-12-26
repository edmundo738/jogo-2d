// Partículas em lote (um draw call por textura) + anéis de impacto.
import * as THREE from 'three/webgpu';
import { toTexture } from '../art/pixel.js';
import { makeDotTexture, makePetalTexture, makeSparkTexture, makeRingTexture, makeGlowTexture } from '../art/sprites.js';

const SYSTEMS = [
  { kind: 'dust', size: 0.16, tex: () => makeDotTexture('#ffffff'), max: 220 },
  { kind: 'petal', size: 0.24, tex: () => makePetalTexture('#ffffff'), max: 180 },
  { kind: 'spark', size: 0.3, tex: () => makeSparkTexture('#ffffff'), max: 200 },
  { kind: 'glow', size: 0.8, tex: () => makeGlowTexture('#ffffff', 0.5), max: 90 },
];

class Pool {
  constructor(scene, spec) {
    this.spec = spec;
    this.count = spec.max;
    this.pos = new Float32Array(this.count * 3);
    this.col = new Float32Array(this.count * 3);
    this.vel = new Float32Array(this.count * 3);
    this.life = new Float32Array(this.count);
    this.maxLife = new Float32Array(this.count);
    this.grav = new Float32Array(this.count);
    this.drag = new Float32Array(this.count);
    this.baseColor = new Float32Array(this.count * 3);
    this.cursor = 0;
    this.active = 0;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    geo.setDrawRange(0, 0);
    const tex = toTexture(spec.tex());
    const mat = new THREE.PointsMaterial({
      size: spec.size,
      map: tex,
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
      alphaTest: 0.01,
      toneMapped: false,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 40;
    this.geo = geo;
    this.mat = mat;
    this.tex = tex;
    // esconde tudo no começo
    for (let i = 0; i < this.count; i++) this.pos[i * 3 + 1] = -9999;
    scene.add(this.points);
  }

  spawn(x, y, vx, vy, life, color, grav = 0, drag = 0.9) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.count;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = 0.6 + Math.random() * 0.2;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = 0;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.grav[i] = grav;
    this.drag[i] = drag;
    this.baseColor[i * 3] = color.r;
    this.baseColor[i * 3 + 1] = color.g;
    this.baseColor[i * 3 + 2] = color.b;
    this.col[i * 3] = color.r;
    this.col[i * 3 + 1] = color.g;
    this.col[i * 3 + 2] = color.b;
  }

  update(dt) {
    let any = false;
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] <= 0) continue;
      any = true;
      this.life[i] -= dt;
      const t = Math.max(0, this.life[i] / this.maxLife[i]);
      const d = Math.pow(this.drag[i], dt * 60);
      this.vel[i * 3] *= d;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * d - this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      // fade via cor (blending aditivo)
      const fade = t * t;
      this.col[i * 3] = this.baseColor[i * 3] * fade;
      this.col[i * 3 + 1] = this.baseColor[i * 3 + 1] * fade;
      this.col[i * 3 + 2] = this.baseColor[i * 3 + 2] * fade;
      if (this.life[i] <= 0) {
        this.pos[i * 3 + 1] = -9999;
        this.col[i * 3] = this.col[i * 3 + 1] = this.col[i * 3 + 2] = 0;
      }
    }
    if (any) {
      this.geo.attributes.position.needsUpdate = true;
      this.geo.attributes.color.needsUpdate = true;
      this.geo.setDrawRange(0, this.count);
    }
  }
}

export class Particles {
  constructor(scene) {
    this.pools = {};
    this.scene = scene;
    for (const spec of SYSTEMS) this.pools[spec.kind] = new Pool(scene, spec);
    this.rings = [];
    const ringTex = toTexture(makeRingTexture('#ffffff'));
    this.ringTex = ringTex;
    for (let i = 0; i < 10; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: ringTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true,
        opacity: 0,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      mesh.renderOrder = 41;
      mesh.visible = false;
      scene.add(mesh);
      this.rings.push({ mesh, mat, life: 0, maxLife: 1, size: 1 });
    }
    this.ringCursor = 0;
  }

  burst(kind, x, y, n, opts = {}) {
    const pool = this.pools[kind];
    if (!pool) return;
    const color = new THREE.Color(opts.color || '#ffffff');
    const spread = opts.spread ?? 3.2;
    const up = opts.up ?? 1.4;
    const life = opts.life ?? 0.7;
    const grav = opts.grav ?? 6;
    const dir = opts.dir ?? 0;
    for (let i = 0; i < n; i++) {
      const a = opts.directionless
        ? Math.random() * Math.PI * 2
        : dir + (Math.random() - 0.5) * 2.4;
      const sp = spread * (0.35 + Math.random() * 0.9);
      pool.spawn(
        x + (Math.random() - 0.5) * (opts.jitter ?? 0.2),
        y + (Math.random() - 0.5) * (opts.jitter ?? 0.2),
        Math.cos(a) * sp,
        Math.sin(a) * sp + up,
        life * (0.6 + Math.random() * 0.8),
        color,
        grav,
        opts.drag ?? 0.94,
      );
    }
  }

  ring(x, y, size, color = '#ffe6b0', life = 0.45, width = 1) {
    const r = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % this.rings.length;
    r.mesh.position.set(x, y, 0.8);
    r.mesh.visible = true;
    r.life = life;
    r.maxLife = life;
    r.size = size;
    r.mat.color.set(color);
    r.mat.opacity = 0.9;
    r.mesh.scale.setScalar(size * 0.2);
    r.width = width;
  }

  update(dt) {
    for (const key in this.pools) this.pools[key].update(dt);
    for (const r of this.rings) {
      if (r.life <= 0) continue;
      r.life -= dt;
      const t = 1 - Math.max(0, r.life) / r.maxLife;
      r.mesh.scale.setScalar(r.size * (0.2 + t * 1.1));
      r.mat.opacity = (1 - t) * 0.85;
      if (r.life <= 0) r.mesh.visible = false;
    }
  }

  clear() {
    for (const key in this.pools) {
      const p = this.pools[key];
      for (let i = 0; i < p.count; i++) {
        p.life[i] = 0;
        p.pos[i * 3 + 1] = -9999;
        p.col[i * 3] = p.col[i * 3 + 1] = p.col[i * 3 + 2] = 0;
      }
      p.geo.attributes.position.needsUpdate = true;
      p.geo.attributes.color.needsUpdate = true;
    }
    for (const r of this.rings) {
      r.life = 0;
      r.mesh.visible = false;
    }
  }
}
