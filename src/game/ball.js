// A bola vermelha: esfera com cel shading real (toon), contorno de tinta,
// olhos expressivos em pixel art, deformação com mola e sombra de contato.
import * as THREE from 'three/webgpu';
import { toTexture } from '../art/pixel.js';
import { makeEyeSet, makeShadowTexture, makeGlowTexture, makeRingTexture } from '../art/sprites.js';
import { loadEyeArt } from '../art/eyeart.js';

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

export class BallView {
  constructor(scene, radius = 0.42) {
    this.radius = radius;
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.position.z = 0.5;
    scene.add(this.group);

    this.eyes = makeEyeSet();
    this.eyeTex = {};
    for (const k in this.eyes) this.eyeTex[k] = toTexture(this.eyes[k]);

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

    // olhos (plano em pixel art na frente da esfera)
    this.eyeMat = new THREE.MeshBasicMaterial({
      map: this.eyeTex.normal,
      transparent: true,
      alphaTest: 0.4,
      depthWrite: false,
      toneMapped: false,
    });
    this.eyeMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.4), this.eyeMat);
    this.eyeMesh.position.set(0, 0.02, radius * 0.92);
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
      opacity: 0.9,
      toneMapped: false,
    });
    this.glint = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), this.glintMat);
    this.glint.position.set(-0.14, 0.16, radius * 0.95);
    this.glint.renderOrder = 21;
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
    if (!this.eyeTex[name]) name = 'normal';
    if (name === this.expression) return;
    const prev = this.expression;
    this.expression = name;
    this.eyeMat.map = this.eyeTex[name];
    this.eyeMat.needsUpdate = true;
    // game juice: a troca de emoção dá um "soco" no tamanho do olho
    const big = name === 'shock' || name === 'hurt' || name === 'dead';
    this.exprPop = Math.max(this.exprPop, big ? 1 : 0.55);
    if (name === 'hurt' || name === 'nervous') this.eyeShake = 1;
    if (prev === 'dead' && name !== 'dead') this.exprPop = 1;
  }

  /** troca a pixel art procedural pela camada de olhos desenhada (assets gerados) */
  applyEyeSet(set) {
    if (!set || !set.normal) return false;
    let n = 0;
    for (const k in set) {
      this.eyeTex[k] = toTexture(set[k]);
      if (set[k].width) this.eyeAspect = set[k].width / set[k].height;
      n++;
    }
    this.eyeArt = true;
    if (this.eyeAspect) {
      // mantém a largura e corrige a altura pela proporção do asset
      const w = 0.66;
      this.eyeMesh.geometry.dispose();
      this.eyeMesh.geometry = new THREE.PlaneGeometry(w, w / this.eyeAspect);
    }
    this.eyeMesh.position.z = this.radius * 0.92;
    this.eyeMat.map = this.eyeTex[this.expression] || this.eyeTex.normal;
    this.eyeMat.needsUpdate = true;
    return n > 0;
  }

  /** carrega sozinho a camada gerada; se falhar, fica na pixel art */
  async loadEyes() {
    try {
      const set = await loadEyeArt();
      if (set) this.applyEyeSet(set);
      return !!set;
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

    // ---- olhos seguem o alvo (mira, velocidade e, no ar, a direção da queda) ----
    const lookX = THREE.MathUtils.clamp((p.aimX ?? 0) * 0.06 + p.vx * 0.012, -0.13, 0.13);
    const lookY = THREE.MathUtils.clamp((p.aimY ?? 0) * 0.05 + p.vy * 0.006, -0.09, 0.1);
    this.eyeMesh.position.x += (lookX - this.eyeMesh.position.x) * Math.min(1, dt * 12);
    this.eyeMesh.position.y += (this.eyeBaseY + lookY - this.eyeMesh.position.y) * Math.min(1, dt * 12);
    this.eyeMesh.rotation.z = -this.tilt * 0.8;

    // ---- piscar (sempre disponível: cai a pálpebra mesmo na arte desenhada) ----
    let expr = p.expression || 'normal';
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0 && expr !== 'happy' && expr !== 'grin' && expr !== 'hurt' && expr !== 'dead' && expr !== 'dizzy') {
      this.blinkTimer = 2.2 + Math.random() * 3.4;
      this.blinkTime = 0.12;
    }
    let blinkDip = 0;
    if (this.blinkTime > 0) {
      this.blinkTime -= dt;
      // metade do piscar "afunda" a pálpebra; a arte base também troca de frame
      blinkDip = Math.max(0, Math.sin((this.blinkTime / 0.12) * Math.PI));
      if (expr === 'normal' || expr === 'focus') expr = 'blink';
    }
    this.setExpression(expr);

    // ---- reação: o olho "pula" um pouco ao trocar de emoção (game juice) ----
    this.exprPop = Math.max(0, this.exprPop - dt * 4.2);
    const pop = 1 + Math.sin(this.exprPop * Math.PI) * 0.26;
    let ex = pop;
    let ey = pop * (1 - blinkDip * 0.82);
    // aperto de dor/nervoso e giro de tonto entram como micro-animação
    if (expr === 'hurt') { ex *= 1.06; ey *= 1.12; }
    if (expr === 'shock') { ex *= 1.1; ey *= 1.1; }
    if (expr === 'smug') { ey *= 0.94; }
    if (expr === 'dizzy') this.eyeMesh.rotation.z += Math.sin(performance.now() * 0.006) * 0.16;
    this.eyeMesh.scale.set(ex, ey, 1);

    // tremida (dor / vida baixa)
    if (this.eyeShake > 0) {
      this.eyeShake = Math.max(0, this.eyeShake - dt * 2.4);
      const s = this.eyeShake * 0.035;
      this.eyeMesh.position.x += Math.sin(performance.now() * 0.05) * s;
      this.eyeMesh.position.y += Math.cos(performance.now() * 0.062) * s;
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
