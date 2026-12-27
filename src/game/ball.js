// A bola vermelha: esfera com cel shading real (toon), contorno de tinta,
// olhos expressivos em pixel art, deformação com mola e sombra de contato.
import * as THREE from 'three/webgpu';
import { toTexture } from '../art/pixel.js';
import { makeShadowTexture, makeGlowTexture, makeRingTexture } from '../art/sprites.js';
import { FacePainter, loadFaceEye } from '../art/face.js';
import { FaceController } from './face.js';

function makeToonMap() {
  const data = new Uint8Array(4 * 4);
  const steps = [110, 168, 214, 255];
  for (let i = 0; i < 4; i++) {
    data[i * 4 + 0] = steps[i];
    data[i * 4 + 1] = steps[i];
    data[i * 4 + 2] = steps[i];
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

import { imagery } from '../art/imagelayers.js';

/**
 * Casquete esférico para o rosto: o olho acompanha a curvatura da bola.
 * Um plano de 0.66 u num raio de 0.42 estourava a silhueta e "descolava" ao inclinar.
 */
function eyePatchGeometry(radius, aspect = 1.6) {
  const thetaLength = 0.86;                 // abertura vertical (rad)
  const phiLength = Math.min(2.0, thetaLength * aspect);
  return new THREE.SphereGeometry(
    radius * 1.004, 28, 18,
    Math.PI / 2 - phiLength / 2, phiLength,
    Math.PI / 2 - thetaLength / 2, thetaLength,
  );
}

export class BallView {
  constructor(scene, radius = 0.42) {
    this.radius = radius;
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.position.z = 0.5;
    scene.add(this.group);

    // ROSTO CONTÍNUO: um canvas pintado por parâmetros (não troca de bitmap)
    this.face = new FaceController();
    this.facePaint = new FacePainter(null);

    const toonMap = makeToonMap();
    this.bodyMat = new THREE.MeshToonMaterial({
      color: new THREE.Color('#e11d3c'),
      gradientMap: toonMap,
      emissive: new THREE.Color('#3a0010'),
      emissiveIntensity: 0.5,
    });
    this.body = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 22), this.bodyMat);
    this.group.add(this.body);

    // casca "pele oleosa": clearcoat + mapa de rugosidade gerado (brilho molhado)
    try {
      if (imagery.ready && imagery.roughCanvas) {
        const rough = imagery.texture(imagery.roughCanvas, { wrapX: true });
        rough.repeat.set(3, 2);
        this.shellMat = new THREE.MeshPhysicalNodeMaterial({
          color: new THREE.Color('#ff5577'),
          roughness: 0.18,
          metalness: 0.06,
          clearcoat: 1,
          clearcoatRoughness: 0.08,
          roughnessMap: rough,
          transparent: true,
          opacity: 0.42,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        this.shell = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.005, 32, 22), this.shellMat);
        this.shell.renderOrder = 3;
        this.group.add(this.shell);
      }
    } catch (err) {
      console.warn('casca brilhante indisponível:', err);
    }

    // contorno (casca invertida)
    this.outlineMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#20050f'),
      side: THREE.BackSide,
    });
    this.outline = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.09, 24, 16), this.outlineMat);
    this.group.add(this.outline);

    // rim light aditivo
    this.rimMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#ff9db4'),
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.rim = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.04, 24, 16), this.rimMat);
    this.group.add(this.rim);

    // arco do "modo tapa" (varredura limitada por graus)
    const TAPA_ARC = (136 * Math.PI) / 180;
    this.swipeMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#ffd9a0'),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.swipe = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 1.5, 18, 1, -TAPA_ARC / 2, TAPA_ARC),
      this.swipeMat,
    );
    this.swipe.position.set(radius * 0.6, 0, 0.05);
    this.swipe.renderOrder = 6;
    this.swipe.visible = false;
    this.group.add(this.swipe);

    // olhos: CASQUETE ESFÉRICO (não um plano) — acompanha a curvatura da bola,
    // não estoura a silhueta e não "descola" quando a bola inclina.
    this.faceTex = new THREE.CanvasTexture(this.facePaint.canvas);
    this.faceTex.colorSpace = THREE.SRGBColorSpace;
    this.faceTex.magFilter = THREE.LinearFilter;
    this.faceTex.minFilter = THREE.LinearFilter;
    this.faceTex.generateMipmaps = false;
    this.eyeMat = new THREE.MeshBasicMaterial({
      map: this.faceTex,
      transparent: true,
      alphaTest: 0.02,
      depthWrite: false,
      toneMapped: false,
    });
    this.eyeMesh = new THREE.Mesh(eyePatchGeometry(radius, 1.6), this.eyeMat);
    this.eyeMesh.renderOrder = 20;
    this.group.add(this.eyeMesh);
    this.expression = 'normal';
    this.blinkTimer = 2.4;
    this.blinkTime = 0;
    this.eyeBaseY = 0.02;
    this.exprPop = 0;      // "punch" ao trocar de expressão (juice)
    this.eyeArt = false;   // true quando a camada desenhada substituiu a pixel art
    this.eyeShake = 0;

    // brilho especular (estrelinha)
    const glintTex = toTexture(makeGlowTexture('#fff0f4', 0.35));
    this.glintMat = new THREE.MeshBasicMaterial({
      map: glintTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0.32,
      toneMapped: false,
    });
    // brilho pequeno e ATRÁS do rosto (antes era um clarão de 0.5 u por cima dos olhos)
    this.glint = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), this.glintMat);
    this.glint.position.set(-0.15, 0.2, radius * 0.55);
    this.glint.renderOrder = 18;
    this.group.add(this.glint);

    // aura de carga
    this.auraMat = new THREE.MeshBasicMaterial({
      map: toTexture(makeRingTexture('#ffcf6b')),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0,
      toneMapped: false,
    });
    this.aura = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), this.auraMat);
    this.aura.position.z = -0.26;
    this.aura.renderOrder = 19;
    this.group.add(this.aura);

    // sombra de contato
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: toTexture(makeShadowTexture()),
      transparent: true,
      depthWrite: false,
      opacity: 0.85,
      toneMapped: false,
    });
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.55), this.shadowMat);
    this.shadow.renderOrder = 3;
    scene.add(this.shadow);

    // mola da deformação
    this.sq = 0;
    this.sqV = 0;
    this.tilt = 0;
    this.spinAngle = 0;
    this.hurtFlash = 0;
  }

  squash(amount) {
    this.sqV += amount;
  }

  setExpression(name) {
    this.expression = name;
    this.exprPop = Math.max(this.exprPop, name === 'shock' || name === 'hurt' ? 1 : 0.55);
    this.face.set(name, 9);
  }

  /** usa uma arte de olho (canvas ou imagem) como base do rosto */
  applyEyeSet(set) {
    const base = set && (set.base || set.normal);
    if (!base) return false;
    this.facePaint.setEyeImage(base);
    this.eyeArt = true;
    return true;
  }

  /** carrega o olho base gerado; se falhar, o pintor desenha um olho simples */
  async loadEyes() {
    try {
      const img = await loadFaceEye();
      if (!img) return false;
      this.facePaint.setEyeImage(img);
      this.eyeArt = true;
      return true;
    } catch {
      return false;
    }
  }

  update(dt, p) {
    const g = this.group;
    g.position.x = p.x;
    g.position.y = p.y;
    // pisca durante a invulnerabilidade (sem recompilar shaders)
    const inv = p.invuln || 0;
    const on = inv > 0 ? Math.sin(inv * 30) > -0.35 : true;
    this.body.visible = on;
    this.outline.visible = on;
    this.rim.visible = on;
    this.eyeMesh.visible = on;
    this.glint.visible = on;

    // ---- deformação (mola sub-amortecida) ----
    const k = 190;
    const damp = 16;
    this.sqV += (-this.sq * k - this.sqV * damp) * dt;
    this.sq += this.sqV * dt;
    this.sq = Math.max(-0.42, Math.min(0.5, this.sq));
    const sy = 1 + this.sq;
    const sxz = 1 / Math.sqrt(Math.max(0.4, sy));
    g.scale.set(sxz, sy, sxz);

    // ---- modo tapa: o arco aparece e varre dentro do limite de graus ----
    if (this.swipe) {
      const tt = p.tapaT || 0;
      if (tt > 0) {
        const kk = 1 - tt / (p.tapaSwing || 0.26);
        this.swipe.visible = true;
        this.swipe.rotation.z = p.tapaAngle || 0;
        this.swipe.scale.setScalar(0.75 + kk * 0.55);
        this.swipe.position.x = (p.tapaSide || 1) * this.radius * 0.55;
        this.swipeMat.opacity = Math.max(0, 0.85 * (1 - kk)) * 0.9;
        this.swipeMat.color.setRGB(1, 0.75 + 0.25 * (1 - kk), 0.55);
      } else if (this.swipe.visible) {
        this.swipe.visible = false;
        this.swipeMat.opacity = 0;
      }
    }

    // inclinação conforme a velocidade
    const targetTilt = THREE.MathUtils.clamp(-p.vx * 0.016, -0.3, 0.3);
    this.tilt += (targetTilt - this.tilt) * Math.min(1, dt * 9);
    g.rotation.z = this.tilt;
    this.spinAngle += p.vx * dt * 1.6;
    this.body.rotation.y = this.spinAngle * 0.25;
    this.body.rotation.z = this.spinAngle * 0.4;

    // ---- ROSTO CONTÍNUO: controlador de emoção + pintor em canvas ----
    this.face.set(p.expression || 'normal', p.exprPri || 2);
    const faceState = this.face.update(dt, {
      speed: p.speed ?? Math.hypot(p.vx, p.vy),
      grounded: p.onGround || p.grounded || false,
      lookX: (p.aimX ?? 0) * 0.8 + (p.vx || 0) * 0.08,
      lookY: (p.aimY ?? 0) * 0.7 + (p.vy || 0) * 0.04,
      squash: this.sq,
    });
    if (this.facePaint.draw(faceState)) this.faceTex.needsUpdate = true;

    // juice: micro "soco" no rosto ao trocar de emoção + tremida quando dói
    const changed = this.expression !== (p.expression || 'normal');
    if (changed) {
      this.expression = p.expression || 'normal';
      this.exprPop = Math.max(this.exprPop, 0.6);
      if (this.expression === 'hurt' || this.expression === 'nervous') this.eyeShake = 1;
    }
    this.exprPop = Math.max(0, this.exprPop - dt * 4.2);
    const pop = 1 + Math.sin(this.exprPop * Math.PI) * 0.06;
    this.eyeMesh.scale.set(pop, pop, 1);
    this.eyeMesh.rotation.z = -this.tilt * 0.55;
    if (this.eyeShake > 0) {
      this.eyeShake = Math.max(0, this.eyeShake - dt * 2.4);
      const sh = this.eyeShake * 0.02;
      this.facePaintOffset = sh;
      this.eyeMesh.rotation.z += Math.sin(performance.now() * 0.05) * sh;
    }

    // ---- brilho especular pulsante ----
    this.glintMat.opacity = 0.5 + Math.sin(performance.now() * 0.004) * 0.22 + (p.charging ? 0.3 : 0);
    const glintScale = 0.42 + Math.sin(performance.now() * 0.005) * 0.06;
    this.glint.scale.setScalar(glintScale);

    // ---- aura de carga ----
    const charge = p.charge || 0;
    this.auraMat.opacity = charge > 0.02 ? 0.25 + charge * 0.6 : 0;
    this.aura.scale.setScalar(0.7 + charge * 0.9 + Math.sin(performance.now() * 0.01) * 0.04);
    this.aura.rotation.z += dt * (1 + charge * 8);

    // ---- flash de dano ----
    if (this.hurtFlash > 0) {
      this.hurtFlash = Math.max(0, this.hurtFlash - dt * 3);
      this.bodyMat.color.setHex(0xffffff);
      this.bodyMat.color.lerp(new THREE.Color('#e11d3c'), 1 - this.hurtFlash);
    } else {
      this.bodyMat.color.set('#e11d3c');
    }

    // ---- sombra de contato ----
    const groundY = p.groundY ?? p.y - 1;
    const h = Math.max(0, p.y - groundY);
    const t = THREE.MathUtils.clamp(1 - h / 6, 0.12, 1);
    this.shadow.position.set(p.x, groundY + 0.03, 0.4);
    this.shadow.scale.setScalar(0.55 + t * 0.7);
    this.shadowMat.opacity = 0.75 * t;
  }

  flashHurt() {
    this.hurtFlash = 1;
  }

  setVisible(v) {
    this.group.visible = v;
    this.shadow.visible = v;
  }

  dispose() {
    this.scene.remove(this.group);
    this.scene.remove(this.shadow);
  }
}
