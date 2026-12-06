// Level entities: logic + view in one place. Everything is 2.5D: a 3D position,
// a canvas sprite billboard, and (where it matters) a real light.
import * as THREE from 'three';
import { TILE, clamp, circleRect, lerp } from './constants.js';
import { T } from './world.js';
import { sprite, textSprite } from '../render/textures.js';
import { tileTexture } from '../render/tiles.js';

const billboard = (tex, w, h, opts = {}) => {
  const { renderOrder, ...matOpts } = opts;
  const mat = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, depthWrite: false, alphaTest: 0.02,
    side: THREE.DoubleSide, ...matOpts,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.renderOrder = renderOrder ?? 4;
  return m;
};

const addGlow = (scene, color, size, opacity = 0.6) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: sprite('glow'), color, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  s.scale.setScalar(size);
  scene.add(s);
  return s;
};

/* ------------------------------------------------------------------ gem */
export class Gem {
  constructor(spec, scene) {
    this.spec = spec;
    this.x = spec.x; this.y = spec.y;
    this.taken = false;
    this.mesh = billboard(sprite('gem'), 0.62, 0.62);
    this.mesh.position.set(this.x, this.y, 0.25);
    scene.add(this.mesh);
    this.glow = addGlow(scene, 0x6ff2ff, 1.5, 0.5);
    this.glow.position.set(this.x, this.y, 0.1);
    this.t = Math.random() * 10;
    this.home = { x: this.x, y: this.y };
  }
  update(dt, t) {
    if (this.taken) return;
    this.t += dt;
    const bob = Math.sin(this.t * 2.4) * 0.07;
    this.mesh.position.y = this.home.y + bob;
    this.mesh.rotation.z = Math.sin(this.t * 1.6) * 0.14;
    this.mesh.scale.setScalar(0.62 + Math.sin(this.t * 3.2) * 0.03);
    this.glow.position.y = this.mesh.position.y;
    this.glow.material.opacity = 0.35 + Math.sin(this.t * 3) * 0.12;
  }
  collect() {
    this.taken = true;
    this.mesh.visible = false;
    this.glow.visible = false;
  }
  reset() {
    this.taken = false;
    this.mesh.visible = true;
    this.glow.visible = true;
  }
  hide() { this.mesh.visible = false; this.glow.visible = false; }
}

/* ------------------------------------------------------------------ disc (meta collectible) */
export class Disc {
  constructor(spec, scene) {
    this.spec = spec;
    this.x = spec.x; this.y = spec.y;
    this.taken = false;
    this.mesh = billboard(sprite('disc'), 0.7, 0.7);
    this.mesh.position.set(this.x, this.y, 0.3);
    scene.add(this.mesh);
    this.glow = addGlow(scene, 0xffd166, 1.9, 0.55);
    this.glow.position.set(this.x, this.y, 0.1);
    this.t = Math.random() * 6;
  }
  update(dt) {
    if (this.taken) return;
    this.t += dt;
    this.mesh.position.y = this.y + Math.sin(this.t * 1.8) * 0.1;
    this.mesh.rotation.z += dt * 1.6;
    this.glow.position.y = this.mesh.position.y;
    this.glow.material.opacity = 0.4 + Math.sin(this.t * 2.6) * 0.15;
  }
  collect() { this.taken = true; this.mesh.visible = false; this.glow.visible = false; }
  reset() { this.taken = false; this.mesh.visible = true; this.glow.visible = true; }
  hide() { this.mesh.visible = false; this.glow.visible = false; }
}

/* ------------------------------------------------------------------ key */
export class KeyItem {
  constructor(spec, scene) {
    this.spec = spec;
    this.x = spec.x; this.y = spec.y;
    this.group = spec.group;
    this.taken = false;
    this.mesh = billboard(sprite('key'), 0.85, 0.85);
    this.mesh.position.set(this.x, this.y, 0.3);
    scene.add(this.mesh);
    this.glow = addGlow(scene, 0xffb347, 2.0, 0.6);
    this.glow.position.set(this.x, this.y, 0.1);
    this.t = 0;
  }
  update(dt) {
    if (this.taken) return;
    this.t += dt;
    this.mesh.position.y = this.y + Math.sin(this.t * 2.2) * 0.09;
    this.mesh.rotation.z = Math.sin(this.t * 1.4) * 0.2 - 0.2;
    this.glow.position.y = this.mesh.position.y;
    this.glow.material.opacity = 0.35 + Math.sin(this.t * 3.3) * 0.2;
  }
  collect() { this.taken = true; this.mesh.visible = false; this.glow.visible = false; }
  reset() { this.taken = false; this.mesh.visible = true; this.glow.visible = true; }
  hide() { this.mesh.visible = false; this.glow.visible = false; }
}

/* ------------------------------------------------------------------ gate */
export class Gate {
  constructor(spec, scene) {
    this.spec = spec;
    this.group = spec.group;
    this.x = spec.x; this.y = spec.y;
    this.w = spec.w; this.h = spec.h;
    this.open = 0;          // 0 closed, 1 fully open
    this.target = 0;
    this.isKey = !!spec.key;
    this.group3d = new THREE.Group();
    scene.add(this.group3d);
    const mat = new THREE.MeshStandardMaterial({
      map: tileTexture('gate'), transparent: true, roughness: 0.4, metalness: 0.8,
      emissive: 0x33101a, emissiveIntensity: 0.6,
    });
    this.meshes = [];
    for (let j = 0; j < this.h; j++) {
      for (let i = 0; i < this.w; i++) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.96, 0.5), mat.clone());
        m.position.set(this.x + i + 0.5, this.y + j + 0.5, -0.2);
        m.castShadow = true;
        this.group3d.add(m);
        this.meshes.push({ m, homeY: m.position.y, j });
      }
    }
    this.lamp = new THREE.PointLight(0xff5d73, 3.2, 3.2, 2);
    this.lamp.position.set(this.x + 0.5, this.y + this.h * 0.5, 0.7);
    scene.add(this.lamp);
    this.t = Math.random() * 3;
  }
  setOpen(v) { this.target = v; }
  update(dt) {
    this.t += dt;
    const prev = this.open;
    this.open = lerp(this.open, this.target, 1 - Math.exp(-7 * dt));
    if (Math.abs(this.open - this.target) < 0.01) this.open = this.target;
    for (const { m, homeY, j } of this.meshes) {
      m.position.y = homeY - this.open * (j + 1) * 1.02;
      m.rotation.x = this.open * (0.4 + j * 0.1);
      m.visible = this.open < 0.98;
    }
    this.lamp.color.setHex(this.open > 0.5 ? 0x67ffb0 : 0xff5d73);
    this.lamp.intensity = 2.2 + Math.sin(this.t * 4) * 0.5;
    return { moved: Math.abs(prev - this.open) > 0.001, opening: this.target > 0.5 && prev < 0.5, closing: this.target < 0.5 && prev > 0.5 };
  }
  isBlocking() { return this.open < 0.55; }
  hide() { this.group3d.visible = false; this.lamp.visible = false; }
  show() { this.group3d.visible = true; this.lamp.visible = true; }
}

/* ------------------------------------------------------------------ button (timed) */
export class Button {
  constructor(spec, scene) {
    this.spec = spec;
    this.x = spec.x; this.y = spec.y;
    this.group = spec.group;
    this.stay = spec.stay ?? 5;
    this.pressed = false;
    this.timer = 0;
    this.group3d = new THREE.Group();
    scene.add(this.group3d);
    this.tex = tileTexture('button');
    const mat = new THREE.MeshStandardMaterial({
      map: this.tex, transparent: true, alphaTest: 0.1, roughness: 0.6, metalness: 0.2,
      side: THREE.DoubleSide, emissive: 0xff8a3d, emissiveIntensity: 0.4,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    this.mesh.position.set(this.x, this.y + 0.5, 0.05);
    this.group3d.add(this.mesh);
    this.lamp = new THREE.PointLight(0xff8a3d, 2.5, 2.6, 2);
    this.lamp.position.set(this.x, this.y + 0.8, 0.8);
    this.group3d.add(this.lamp);
    this.ring = addGlow(scene, 0xffb347, 1.5, 0.3);
    this.ring.position.set(this.x, this.y + 0.1, 0.2);
    this.t = 0;
  }
  press() {
    const was = this.pressed;
    this.pressed = true;
    this.timer = this.stay;
    return !was;
  }
  update(dt) {
    this.t += dt;
    if (this.pressed) {
      this.timer -= dt;
      if (this.timer <= 0) this.pressed = false;
    }
    const push = this.pressed ? 0.09 : 0;
    this.mesh.position.y = this.y + 0.5 - push;
    this.mesh.scale.set(1, this.pressed ? 0.88 : 1, 1);
    this.mesh.material.emissiveIntensity = this.pressed ? 1.6 : 0.35 + Math.sin(this.t * 3) * 0.15;
    this.lamp.color.setHex(this.pressed ? 0x67ffb0 : 0xff8a3d);
    this.ring.material.opacity = this.pressed ? 0.5 : 0.22 + Math.sin(this.t * 2) * 0.08;
  }
  get active() { return this.pressed; }
  hide() { this.group3d.visible = false; this.ring.visible = false; }
  show() { this.group3d.visible = true; this.ring.visible = true; }
  reset() { this.pressed = false; this.timer = 0; }
}

/* ------------------------------------------------------------------ plate */
export class Plate {
  constructor(spec, scene) {
    this.spec = spec;
    this.x = spec.x; this.y = spec.y;
    this.group = spec.group;
    this.active = false;
    this.group3d = new THREE.Group();
    scene.add(this.group3d);
    const mat = new THREE.MeshStandardMaterial({
      map: tileTexture('plate'), transparent: true, alphaTest: 0.08, roughness: 0.5, metalness: 0.3,
      side: THREE.DoubleSide, emissive: 0x1f7a58, emissiveIntensity: 0.5,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.55), mat);
    this.mesh.position.set(this.x, this.y + 0.28, 0.05);
    this.group3d.add(this.mesh);
    this.lamp = new THREE.PointLight(0x67ffb0, 2.0, 2.2, 2);
    this.lamp.position.set(this.x, this.y + 0.6, 0.7);
    this.group3d.add(this.lamp);
    this.t = 0;
  }
  setActive(v) { this.active = v; }
  update(dt) {
    this.t += dt;
    this.mesh.position.y = this.y + (this.active ? 0.2 : 0.28);
    this.mesh.material.emissiveIntensity = this.active ? 1.4 : 0.4 + Math.sin(this.t * 2.5) * 0.1;
    this.lamp.color.setHex(this.active ? 0x67ffb0 : 0xff5d73);
    this.lamp.intensity = this.active ? 2.4 : 1.1;
  }
  hide() { this.group3d.visible = false; }
  show() { this.group3d.visible = true; }
  reset() { this.active = false; }
}

/* ------------------------------------------------------------------ crate (pushable physics box) */
export class Crate {
  constructor(spec, scene) {
    this.x = spec.x; this.y = spec.y;
    this.w = spec.w ?? 1; this.h = spec.h ?? 1;
    this.vx = 0; this.vy = 0;
    this.grounded = false;
    this.mesh = new THREE.Mesh(
      new THREE.BoxGeometry(this.w, this.h, 0.7),
      new THREE.MeshStandardMaterial({ map: tileTexture('crate'), roughness: 0.75, metalness: 0.05 })
    );
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    scene.add(this.mesh);
    this.home = { x: this.x, y: this.y };
    this.pushT = 0;
  }
  reset() {
    this.x = this.home.x; this.y = this.home.y;
    this.vx = this.vy = 0;
  }
  hide() { this.mesh.visible = false; }
  show() { this.mesh.visible = true; }
}

/* ------------------------------------------------------------------ foam jet hazard */
export class FoamJet {
  constructor(spec, scene) {
    this.spec = spec;
    this.x = spec.x; this.y = spec.y;
    this.period = spec.period ?? 2;
    this.phase = spec.phase ?? 0;
    this.onTime = spec.on ?? 0.9;
    this.height = spec.height ?? 3.5;
    this.t = this.phase;
    this.active = false;
    this.warn = 0;

    this.mat = new THREE.MeshBasicMaterial({
      map: sprite('glow'), color: 0x9fe8ff, transparent: true, opacity: 0.8,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    this.jet = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1), this.mat);
    this.jet.renderOrder = 3;
    scene.add(this.jet);

    this.rain = new THREE.Group();
    scene.add(this.rain);
    this.rainMat = new THREE.MeshBasicMaterial({
      map: sprite('smoke'), color: 0xd9f7ff, transparent: true, opacity: 0.55,
      depthWrite: false, blending: THREE.AdditiveBlending,
    });
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), this.rainMat);
      m.userData.phase = i / 5;
      this.rain.add(m);
    }
    this.base = addGlow(scene, 0x9fe8ff, 1.6, 0.5);
    this.base.position.set(this.x, this.y + 0.2, 0.1);
    this.lamp = new THREE.PointLight(0x9fe8ff, 0, 4, 2);
    this.lamp.position.set(this.x, this.y + 1.6, 0.8);
    scene.add(this.lamp);
    this.top = this.y + this.height;
  }

  reset() { this.t = this.phase; }

  update(dt) {
    this.t += dt;
    const cycle = this.t % this.period;
    const wasActive = this.active;
    this.active = cycle < this.onTime;
    this.warn = !this.active && cycle > this.period - 0.45 && cycle < this.period;
    const grow = this.active
      ? Math.min(1, (cycle / 0.12))
      : Math.max(0, 1 - (cycle - this.onTime) / 0.18);
    const h = this.height * (this.active ? 1 : grow);
    this.jet.visible = h > 0.05;
    this.jet.scale.set(1 + Math.sin(this.t * 20) * 0.08, h, 1);
    this.jet.position.set(this.x, this.y + h / 2, 0.3);
    this.mat.opacity = this.active ? 0.75 + Math.sin(this.t * 30) * 0.1 : 0.4;
    this.base.scale.setScalar(this.warn ? 2.4 + Math.sin(this.t * 30) * 0.4 : 1.5);
    this.base.material.opacity = this.warn ? 0.7 : 0.35;
    this.lamp.intensity = this.active ? 9 : this.warn ? 4 : 0;
    // droplets falling from the top of the jet
    this.rain.children.forEach((m, i) => {
      const p = ((this.t * 1.6 + m.userData.phase) % 1);
      m.position.set(
        this.x + Math.sin(p * 8 + i) * 0.35 + (i - 2) * 0.12,
        this.y + this.height - p * this.height * 0.9,
        0.35
      );
      m.scale.setScalar(0.45 + p * 0.3);
      m.material.opacity = 0.45 * (1 - p);
      m.visible = this.active;
    });
    this.justStarted = this.active && !wasActive;
    return this.active;
  }

  // does this jet kill/touch a body right now?
  hits(body) {
    if (!this.active) return false;
    return circleRect(body.x, body.y, 0.3, this.x - 0.38, this.x + 0.38, this.y, this.top);
  }
  hide() { this.jet.visible = false; this.rain.visible = false; this.base.visible = false; this.lamp.visible = false; }
  show() { this.rain.visible = true; this.base.visible = true; this.lamp.visible = true; }
}

/* ------------------------------------------------------------------ hunter drone */
export class Stalker {
  constructor(spec, scene) {
    this.spec = spec;
    this.ox = spec.x; this.oy = spec.y;
    this.x = spec.x; this.y = spec.y;
    this.range = spec.range ?? 5;
    this.speed = spec.speed ?? 2.2;
    this.viewRange = spec.view ?? 4.2;
    this.dir = 1;
    this.state = 'patrol'; // patrol | alert | chase | stun
    this.alert = 0;
    this.stun = 0;
    this.mesh = billboard(sprite('drone'), 0.95, 0.95);
    this.mesh.position.set(this.x, this.y, 0.3);
    scene.add(this.mesh);
    this.eye = addGlow(scene, 0xff3d5a, 1.6, 0.7);
    this.beam = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: sprite('glow'), color: 0xff3d5a, transparent: true, opacity: 0.12,
        blending: THREE.AdditiveBlending, depthWrite: false,
      })
    );
    this.beam.renderOrder = 2;
    scene.add(this.beam);
    this.lamp = new THREE.PointLight(0xff3d5a, 2.0, 3.6, 2);
    scene.add(this.lamp);
    this.t = Math.random() * 5;
    this.home = { x: spec.x, y: spec.y };
  }
  reset() {
    this.x = this.home.x; this.y = this.home.y;
    this.state = 'patrol'; this.alert = 0; this.stun = 0; this.dir = 1;
  }
  stunIt() {
    this.state = 'stun';
    this.stun = 1.6;
  }
  hide() {
    this.mesh.visible = false; this.eye.visible = false; this.beam.visible = false; this.lamp.visible = false;
  }
  show() {
    this.mesh.visible = true; this.eye.visible = true; this.beam.visible = true; this.lamp.visible = true;
  }

  canSee(world, body, blockers) {
    // line of sight: sample along the ray, stop at solid tiles or crates
    const dx = body.x - this.x;
    const dy = body.y - this.y;
    const dist = Math.hypot(dx, dy);
    if (dist > this.viewRange) return false;
    if (Math.abs(dx) < Math.abs(dy) * 0.9) return false; // only looks sideways-ish
    const steps = Math.ceil(dist / 0.15);
    for (let i = 1; i < steps; i++) {
      const px = this.x + (dx * i) / steps;
      const py = this.y + (dy * i) / steps;
      if (world.isSolidWorld(px, py)) return false;
      for (const b of blockers) {
        if (Math.abs(px - b.x) < b.w / 2 && Math.abs(py - b.y) < b.h / 2) return false;
      }
    }
    return true;
  }

  update(dt, world, body, blockers, playerVulnerable = true) {
    this.t += dt;
    if (this.stun > 0) {
      this.stun -= dt;
      if (this.stun <= 0) this.state = 'patrol';
    }

    const sees = this.state !== 'stun' && playerVulnerable && this.canSee(world, body, blockers);
    if (this.state === 'stun') {
      // stay put, wobble
    } else if (sees) {
      if (this.state !== 'chase') this.state = 'chase';
      this.alert = 1;
    } else {
      this.alert = Math.max(0, this.alert - dt * 1.5);
      if (this.state === 'chase' && this.alert <= 0.05) this.state = 'patrol';
    }

    if (this.state === 'chase') {
      const dx = body.x - this.x;
      const moving = Math.abs(dx) > 0.5;
      if (moving) {
        const step = this.speed * 1.6 * dt * Math.sign(dx);
        if (!this.blocked(world, this.x + step, this.y)) this.x += step;
        this.dir = Math.sign(dx);
      }
      // chase vertically a bit too (floating drone)
      const dy = (body.y + 0.5) - this.y;
      if (Math.abs(dy) > 0.3) {
        const stepY = this.speed * 1.1 * dt * Math.sign(dy);
        if (!this.blocked(world, this.x, this.y + stepY)) this.y += Math.min(Math.abs(dy), Math.abs(stepY)) * Math.sign(dy);
      }
    } else if (this.state === 'patrol') {
      const left = this.ox - this.range;
      const right = this.ox + this.range;
      const nx = this.x + this.dir * this.speed * dt;
      if (nx < left || nx > right || this.blocked(world, nx, this.y)) {
        this.dir *= -1;
      } else {
        this.x = nx;
      }
      // settle back to the patrol line
      this.y = lerp(this.y, this.home.y, 1 - Math.exp(-3 * dt));
    }

    // visuals
    const bob = Math.sin(this.t * 3.2) * 0.06;
    this.mesh.position.set(this.x, this.y + bob, 0.32);
    this.mesh.scale.set(0.95 * (this.dir < 0 ? -1 : 1) * (this.mesh.material.map ? 1 : 1), 0.95, 1);
    this.mesh.rotation.z = this.state === 'stun' ? Math.sin(this.t * 24) * 0.3 : Math.sin(this.t * 2) * 0.06;
    const alertColor = this.state === 'chase' || this.alert > 0.2 ? 0xff2d4a : 0xff9a3d;
    this.eye.position.set(this.x, this.y + bob, 0.36);
    this.eye.material.color.setHex(alertColor);
    this.eye.material.opacity = this.state === 'stun' ? 0.25 : 0.55 + Math.sin(this.t * (this.state === 'chase' ? 18 : 4)) * 0.2;
    this.eye.scale.setScalar(this.state === 'chase' ? 1.8 : 1.3);
    this.lamp.color.setHex(alertColor);
    this.lamp.position.set(this.x, this.y + bob, 0.8);
    this.lamp.intensity = this.state === 'chase' ? 5 : 1.6;

    // vision cone
    const range = this.viewRange;
    this.beam.position.set(this.x + this.dir * range * 0.35, this.y, 0.05);
    this.beam.rotation.z = 0;
    this.beam.scale.set(range * 0.75, 0.8 + (this.state === 'chase' ? 1.1 : 0), 1);
    this.beam.material.opacity = this.state === 'chase' ? 0.16 : 0.07;
    this.beam.visible = this.state !== 'stun';

    return {
      sees,
      chased: this.state === 'chase',
      touch: this.state !== 'stun' && Math.hypot(this.x - body.x, this.y - body.y) < 0.62,
    };
  }

  blocked(world, x, y) {
    return world.isSolidWorld(x, y + 0.25) || world.isSolidWorld(x, y - 0.25);
  }
}

/* ------------------------------------------------------------------ spring pad */
export class Spring {
  constructor(spec, scene) {
    this.x = spec.x; this.y = spec.y;
    this.power = spec.power ?? 21.5;
    this.cooldown = 0;

    this.mat = new THREE.MeshStandardMaterial({
      map: null, color: 0xff7be5, roughness: 0.4, metalness: 0.5,
      emissive: 0xff2bb0, emissiveIntensity: 0.5,
    });
    this.mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.16, 16), this.mat);
    this.mesh.rotation.x = Math.PI / 2;
    this.mesh.position.set(this.x, this.y + 0.14, 0.1);
    this.mesh.castShadow = true;
    scene.add(this.mesh);
    this.glow = addGlow(scene, 0xff7be5, 1.8, 0.5);
    this.glow.position.set(this.x, this.y + 0.3, 0.05);
    this.t = Math.random() * 4;
  }
  reset() { this.cooldown = 0; }
  update(dt) {
    this.t += dt;
    this.cooldown = Math.max(0, this.cooldown - dt);
    const k = this.cooldown > 0 ? 1 + (this.cooldown / 0.25) * 0.5 : 1;
    this.mesh.scale.set(1, k, 1);
    this.glow.material.opacity = 0.35 + Math.sin(this.t * 4) * 0.12;
    this.mesh.material.emissiveIntensity = 0.4 + Math.sin(this.t * 4) * 0.2;
  }
  tryBounce(body) {
    if (this.cooldown > 0) return false;
    if (Math.abs(body.x - this.x) > 0.55) return false;
    const feet = body.y - body.halfH;
    if (feet < this.y + 0.32 && feet > this.y - 0.1 && body.vy <= 0.5) {
      this.cooldown = 0.25;
      return true;
    }
    return false;
  }
  hide() { this.mesh.visible = false; this.glow.visible = false; }
  show() { this.mesh.visible = true; this.glow.visible = true; }
}

/* ------------------------------------------------------------------ checkpoint */
export class Checkpoint {
  constructor(spec, scene) {
    this.x = spec.x; this.y = spec.y;
    this.active = false;
    this.mesh = billboard(sprite('flag'), 0.9, 0.9);
    this.mesh.position.set(this.x, this.y + 0.45, 0.15);
    this.mesh.material.color.setHex(0x8fa5c0);
    scene.add(this.mesh);
    this.glow = addGlow(scene, 0x6ff2ff, 1.4, 0.15);
    this.glow.position.set(this.x, this.y + 0.6, 0.05);
    this.t = Math.random() * 4;
  }
  reset() { this.active = false; }
  activate() {
    if (this.active) return false;
    this.active = true;
    return true;
  }
  update(dt) {
    this.t += dt;
    this.mesh.rotation.z = Math.sin(this.t * 2 + this.x) * 0.04;
    this.mesh.material.color.setHex(this.active ? 0xffffff : 0x7d90a8);
    this.glow.material.opacity = this.active ? 0.4 + Math.sin(this.t * 3) * 0.12 : 0.08;
  }
  hide() { this.mesh.visible = false; this.glow.visible = false; }
  show() { this.mesh.visible = true; this.glow.visible = true; }
}

/* ------------------------------------------------------------------ exit portal */
export class ExitPortal {
  constructor(spec, scene, accent = 0x67ffb0) {
    this.x = spec.x; this.y = spec.y;
    this.accent = accent;
    this.mesh = billboard(sprite('portal'), 2.0, 2.0, { renderOrder: 6 });
    this.mesh.position.set(this.x, this.y + 0.9, 0.3);
    scene.add(this.mesh);
    this.glow = addGlow(scene, accent, 4.2, 0.5);
    this.glow.position.set(this.x, this.y + 0.9, 0.0);
    this.lamp = new THREE.PointLight(accent, 14, 7, 2);
    this.lamp.position.set(this.x, this.y + 1.2, 1.2);
    scene.add(this.lamp);
    this.t = 0;
    this.open = true;
    this.t = 0;
    this.t = 0;
  }
  update(dt) {
    this.t += dt;
    this.mesh.rotation.z += dt * 0.6;
    const s = 2.0 + Math.sin(this.t * 2.2) * 0.09;
    this.mesh.scale.set(s, s, 1);
    this.glow.scale.setScalar(4.0 + Math.sin(this.t * 2.2) * 0.35);
    this.lamp.intensity = 11 + Math.sin(this.t * 3.1) * 3;
  }
  hide() { this.mesh.visible = false; this.glow.visible = false; this.lamp.visible = false; }
  show() { this.mesh.visible = true; this.glow.visible = true; this.lamp.visible = true; }
}

/* ------------------------------------------------------------------ decor props */
export function buildDecor(level, scene) {
  const group = new THREE.Group();
  scene.add(group);
  for (const d of level.decor || []) {
    const g = new THREE.Group();
    if (d.type === 'pipes') {
      for (let i = 0; i < 3; i++) {
        const m = new THREE.Mesh(
          new THREE.CylinderGeometry(0.09, 0.09, 1.6 + i * 0.3, 8),
          new THREE.MeshStandardMaterial({ color: [0x8a99ad, 0x6b7a8f, 0xa3b0c0][i], roughness: 0.5, metalness: 0.7 })
        );
        m.rotation.z = Math.PI / 2;
        m.position.set(0, 0.5 + i * 0.22, -0.35 - i * 0.1);
        m.castShadow = true;
        g.add(m);
      }
    } else if (d.type === 'vent') {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(1.2, 0.5, 0.4),
        new THREE.MeshStandardMaterial({ color: 0x3c4b5f, roughness: 0.8, metalness: 0.4 })
      );
      m.position.set(0, 0.25, -0.4);
      g.add(m);
      for (let i = 0; i < 3; i++) {
        const s = new THREE.Mesh(
          new THREE.BoxGeometry(1.0, 0.06, 0.05),
          new THREE.MeshStandardMaterial({ color: 0x1c2634, roughness: 0.9 })
        );
        s.position.set(0, 0.12 + i * 0.14, -0.19);
        g.add(s);
      }
    } else if (d.type === 'jetbase') {
      const m = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.5, 0.3, 12),
        new THREE.MeshStandardMaterial({ color: 0x4d5f75, roughness: 0.6, metalness: 0.6 })
      );
      m.position.set(0, 0.15, -0.1);
      g.add(m);
    }
    g.position.set(d.x, d.y, 0);
    group.add(g);
  }
  return group;
}
