// The little spider robot. 2D canvas sprite body + eight procedurally posed IK legs
// living in the 3D world, so they catch the level lighting.
import * as THREE from 'three';
import { IK, TILE, lerp, damp } from '../game/constants.js';
import { SpiderLegs, solveTwoBone } from '../game/ik.js';
import { sprite } from './textures.js';

const Z_BODY = 0.18;

export class PlayerView {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);

    // contact shadow (inverted, kept on the floor)
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 0.9),
      new THREE.MeshBasicMaterial({
        map: sprite('shadow'), transparent: true, depthWrite: false, opacity: 0.75,
      })
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.z = 0.02;
    this.shadow.renderOrder = 1;
    scene.add(this.shadow);

    // body sprite
    this.body = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: sprite('robot'), transparent: true, depthWrite: false, alphaTest: 0.05,
        color: 0xffffff, toneMapped: false, side: THREE.DoubleSide,
      })
    );
    this.body.position.z = Z_BODY;
    this.body.renderOrder = 5;
    this.group.add(this.body);

    // glow halo
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: sprite('glowCyan'), transparent: true, opacity: 0.35,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    this.halo.scale.setScalar(1.8);
    this.halo.position.z = -0.1;
    this.group.add(this.halo);

    // warm rim light that follows the bot (real three.js light!)
    this.lamp = new THREE.PointLight(0xffc46b, 12, 6, 2);
    this.lamp.position.set(0, 1.1, 1.0);
    this.group.add(this.lamp);

    // legs
    this.legGroup = new THREE.Group();
    scene.add(this.legGroup);
    const legMat = new THREE.MeshStandardMaterial({
      color: 0x5f7f9e, roughness: 0.3, metalness: 0.85,
      emissive: 0x123a4a, emissiveIntensity: 0.65,
    });
    this.legMat = legMat;
    const jointMat = new THREE.MeshStandardMaterial({
      color: 0xffe0a0, roughness: 0.35, metalness: 0.55,
      emissive: 0x6a4400, emissiveIntensity: 1.1,
    });
    this.jointMat = jointMat;
    this.legUpper = new THREE.BoxGeometry(1, 0.055, 0.055);
    this.legLower = new THREE.BoxGeometry(1, 0.045, 0.045);
    this.jointGeo = new THREE.SphereGeometry(0.05, 8, 6);
    this.footGeo = new THREE.SphereGeometry(0.036, 6, 5);
    this.legMeshes = [];
    for (let i = 0; i < IK.legCount; i++) {
      const upper = new THREE.Mesh(this.legUpper, legMat);
      const lower = new THREE.Mesh(this.legLower, legMat);
      const joint = new THREE.Mesh(this.jointGeo, jointMat);
      const foot = new THREE.Mesh(this.footGeo, jointMat);
      upper.castShadow = true;
      lower.castShadow = true;
      this.legGroup.add(upper, lower, joint, foot);
      this.legMeshes.push({ upper, lower, joint, foot, z: 0.1 + (i % 2) * 0.06 });
    }

    this.legs = null;
    this.squash = 1;
    this.stretch = 1;
    this.time = 0;
    this.bob = 0;
    this.tilt = 0;
    this.eyeGlow = 1;
    this.dead = false;
  }

  setWorld(world) {
    this.world = world;
    this.legs = new SpiderLegs(world, {
      count: IK.legCount,
      L1: 0.56,
      L2: 0.56,
      restRadius: 0.5,
      hipHeight: IK.hipHeight,
      stepThreshold: 0.2,
      stepTime: IK.stepTime,
      stepLift: IK.stepLift,
    });
  }

  reset(body) {
    this.dead = false;
    this.group.visible = true;
    this.legGroup.visible = true;
    this.shadow.visible = true;
    this.legs.plantAll(body.x, body.y + 0.1);
    this.time = 0;
    this.squash = 1;
  }

  landSquash(v) {
    const k = Math.min(1.2, v / 14);
    this.squash = 1 - 0.35 * k;
    this.stretch = 1 + 0.28 * k;
  }

  jumpStretch() {
    this.stretch = 1.28;
    this.squash = 0.84;
  }

  update(dt, body, events) {
    this.time += dt;
    const grounded = body.grounded;
    const speed = Math.abs(body.vx);

    // feet
    this.legs.update(dt, body.x, body.y, body.vx, grounded);

    // body rises slightly above the collision box, squash/stretch springs
    const targetSquash = grounded ? 1 : 1.06;
    this.squash = damp(this.squash, targetSquash, 9, dt);
    this.stretch = damp(this.stretch, 1, 11, dt);
    const bobFreq = grounded ? 8 + speed * 1.4 : 2.2;
    this.bob = grounded ? Math.sin(this.time * bobFreq) * 0.012 * (1 + speed * 0.2) : 0;

    const bodyY = body.y + IK.hipHeight + this.bob;
    this.group.position.set(body.x, bodyY, 0);
    this.tilt = damp(this.tilt, -body.vx * 0.014, 10, dt);
    this.group.rotation.z = this.tilt;
    const base = 1.06;
    this.body.scale.set(
      base * (2 - this.squash) * this.squash,
      base * this.squash * this.stretch,
      1
    );
    // face direction
    this.body.scale.x *= body.facing;

    this.halo.position.set(0, 0, -0.1);
    const pulse = 0.3 + Math.sin(this.time * 4) * 0.05 + speed * 0.03;
    this.halo.material.opacity = this.dead ? 0.1 : pulse;

    // shadow stays on the ground below
    const floor = this.world.floorBelow(body.x, body.y, 6);
    const sy = floor ? floor.y + 0.03 : body.y - 1.6;
    this.shadow.position.set(body.x, sy, 0.03);
    const gap = Math.max(0, body.y + 0.1 - sy);
    const ss = 1.35 - Math.min(0.8, gap * 0.25);
    this.shadow.scale.set(ss, ss * 0.62, 1);
    this.shadow.material.opacity = 0.7 * Math.max(0.15, 1 - gap * 0.22);

    // legs render
    const legs = this.legs.legs;
    for (let i = 0; i < legs.length; i++) {
      const leg = legs[i];
      const { upper, lower, joint, foot, z } = this.legMeshes[i];
      const hipX = body.x + leg.hipX;
      const hipY = this.legs.hipY(body.y);
      // front legs are longer / lifted for that "alert spider" silhouette
      const front = leg.idx === 0 ? 1.12 : leg.idx === 3 ? 0.96 : 1;
      const lift = leg.lift * front;
      const sol = solveTwoBone(
        hipX, hipY,
        leg.foot.x, leg.foot.y + lift,
        this.legs.L1 * front, this.legs.L2 * front,
        leg.side // bend up over the body
      );
      poseSegment(upper, hipX, hipY, z, sol.jx, sol.jy, z + 0.02, 0.055);
      poseSegment(lower, sol.jx, sol.jy, z + 0.02, leg.foot.x, leg.foot.y + lift * 0.2, z, 0.045);
      joint.position.set(sol.jx, sol.jy, z + 0.02);
      foot.position.set(leg.foot.x, leg.foot.y + lift * 0.15, z);
      foot.scale.setScalar(leg.stepping ? 1.2 : 1);
      // hide feet that are way out of range (shouldn't happen, but keeps it tidy)
      const dist = Math.hypot(leg.foot.x - hipX, leg.foot.y - hipY);
      const ok = dist < this.legs.L1 + this.legs.L2 + 0.2;
      upper.visible = lower.visible = joint.visible = foot.visible = ok && !this.dead;
    }
    this.lamp.position.set(0, 1.1, 1.0);
  }

  playDeath() {
    this.dead = true;
    this.legGroup.visible = false;
  }

  setVisible(v) {
    this.group.visible = v;
    this.legGroup.visible = v;
    this.shadow.visible = v;
  }
}

const _v = new THREE.Vector3();
function poseSegment(mesh, x0, y0, z0, x1, y1, z1, thickness) {
  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
  const len = Math.hypot(dx, dy, dz) || 0.0001;
  mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  mesh.scale.set(len, thickness / 0.055, 1);
  mesh.rotation.z = Math.atan2(dy, dx);
  mesh.rotation.y = Math.atan2(-dz, Math.hypot(dx, dy) || 0.0001);
}
