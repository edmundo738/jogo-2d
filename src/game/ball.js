// A bola vermelha: esfera com cel shading real (toon), contorno de tinta,
// olhos expressivos em pixel art, deformação com mola e sombra de contato.
import * as THREE from 'three/webgpu';
import { toTexture } from '../art/pixel.js';
import { makeBallSkin, makeBallNormal, makeToonRamp, makeUnderLight, makeSoftShadow } from '../art/ballskin.js';
import { makeShadowTexture, makeGlowTexture, makeRingTexture } from '../art/sprites.js';
import { FacePainter } from '../art/face.js';
import { FaceController } from './face.js';
import { feel as activeFeel } from './feel-profile.js';
import { BallDeform } from './deform.js';
// SHADER de profundidade (TSL → WGSL, corre na GPU). `time` vem do relógio do
// renderer: não há código por quadro nem atributos a actualizar.
import {
  abs as tslAbs, color as tslColor, dot as tslDot, float as tslFloat, max as tslMax,
  mul as tslMul, oneMinus as tslOneMinus, pow as tslPow, sin as tslSin,
  time as tslTime, normalView as tslNormalView, positionViewDirection as tslViewDir,
  texture as tslTexture, uv as tslUv, uniform as tslUniform, vec2 as tslVec2, vec3 as tslVec3,
  normalize as tslNormalize, add as tslAdd, sub as tslSub,
} from 'three/tsl';

import { imagery } from '../art/imagelayers.js';

/**
 * Casquete esférico para o rosto: o olho acompanha a curvatura da bola.
 * Um plano de 0.66 u num raio de 0.42 estourava a silhueta e "descolava" ao inclinar.
 */
function eyePatchGeometry(radius, aspect = 1.6) {
  const thetaLength = 0.98;                 // abertura vertical (rad)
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
    this.facePaint = new FacePainter();

    // ---- PELE PIXEL ART (gira com a rolagem) + rampa de luz com matiz ----
    // A esfera tem normais simétricas: girar a malha NÃO muda a luz, só a pele.
    // É isso que dá a rolagem de verdade sem "girar o sol" junto.
    this.skinTex = toTexture(makeBallSkin(64, 32), { mipmaps: false });
    this.skinTex.wrapS = THREE.RepeatWrapping;
    this.skinTex.wrapT = THREE.ClampToEdgeWrapping;
    this.bodyMat = new THREE.MeshToonMaterial({
      color: new THREE.Color('#ffffff'),
      map: this.skinTex,
      gradientMap: makeToonRamp(),
      emissive: new THREE.Color('#2a0008'),
      emissiveIntensity: 0.4,
    });
    // RELEVO: o pixel art vira normal map (a luminância é a altura). A partir
    // daqui o pontilhado responde à luz como pedra porosa, não como adesivo.
    try {
      this.normalTex = toTexture(makeBallNormal(makeBallSkin(64, 32), 2.4), { mipmaps: false });
      this.normalTex.wrapS = THREE.RepeatWrapping;
      this.bodyMat.normalMap = this.normalTex;
      this.bodyMat.normalScale = new THREE.Vector2(1.1, 1.1);
    } catch (err) {
      console.warn('relevo da pele indisponível:', err);
    }
    // UMA geometria para todas as cascas: corpo, contorno, rim e luz de chão
    // deformam juntos (senão o contorno "descola" quando a bola amassa).
    // ---- PROFUNDIDADE (shader): auréola de borda que respira devagar ----
    // Na borda a normal é perpendicular à vista → (1 - |n·v|) → 1. Elevado a 3
    // fica um anel fino. Somado a uma senoide lenta dá volume vivo sem nenhuma
    // faixa: a luz vem da própria curvatura da esfera.
    try {
      const borda = tslPow(tslOneMinus(tslAbs(tslDot(tslNormalView, tslViewDir))), tslFloat(3.0));
      const respira = tslMul(tslFloat(0.16), tslMul(tslSin(tslMul(tslTime, tslFloat(1.5))), tslFloat(0.5)).add(tslFloat(0.5)));
      const forca = tslMul(borda, tslMul(tslFloat(0.8), tslOneMinus(tslMul(respira, tslFloat(2.0)))).add(respira));
      const glowMat = new THREE.MeshBasicNodeMaterial({
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.9,
      });
      // PARALLAX DO BRILHO: um deslocamento que acompanha a velocidade e a
      // câmara. A luz "atrasa" um pouco — é o que o olho lê como volume.
      this.parallaxU = tslUniform(new THREE.Vector2(0, 0));

      // ESPECULAR a partir do pixel art: amostra a pele em 5 pontos, o gradiente
      // dá uma normal local, e a luz bate nela. Assim o brilho CORRE pelos
      // relevos quando a bola roda — sem geometria nova.
      const uvP = tslUv().add(this.parallaxU);
      const passo = tslVec2(1 / 64, 1 / 32);
      const lum = (c) => tslDot(c, tslVec3(0.299, 0.587, 0.114));
      const cD = lum(tslTexture(this.skinTex, uvP).rgb);
      const cE = lum(tslTexture(this.skinTex, uvP.sub(passo)).rgb);
      const cC = lum(tslTexture(this.skinTex, uvP.add(passo)).rgb);
      const cB = lum(tslTexture(this.skinTex, tslVec2(uvP.x, uvP.y.sub(passo.y))).rgb);
      const cT = lum(tslTexture(this.skinTex, tslVec2(uvP.x, uvP.y.add(passo.y))).rgb);
      // gradiente -> normal local (x: esquerda/direita, y: baixo/cima, z: para fora)
      const nLocal = tslNormalize(tslVec3(tslMul(tslSub(cE, cC), tslFloat(6)), tslMul(tslSub(cT, cB), tslFloat(6)), tslFloat(1)));
      const luzDir = tslNormalize(tslVec3(-0.45, 0.62, 0.65));
      const meio = tslNormalize(tslAdd(luzDir, tslVec3(0, 0, 1)));
      const espec = tslPow(tslMax(tslDot(nLocal, meio), tslFloat(0)), tslFloat(26));
      const brilho = tslMul(espec, tslFloat(0.85));

      glowMat.colorNode = tslAdd(tslColor('#ff3348').mul(forca), tslColor('#fff2f4').mul(brilho));
      this.glowMat = glowMat;
      // verniz: o mesmo especular, mais estreito e mais quente (pele oleosa)
      const especFino = tslPow(tslMax(tslDot(nLocal, meio), tslFloat(0)), tslFloat(64));
      this.brilhoNode = tslAdd(tslColor('#fff6f7').mul(tslMul(especFino, tslFloat(1.15))), tslColor('#ff5577').mul(tslMul(forca, tslFloat(0.18))));
    } catch (err) {
      console.warn('auréola de profundidade indisponível:', err);
      this.glowMat = null;
    }

    this.geo = new THREE.SphereGeometry(radius, 40, 26);
    this.deform = new BallDeform(this.geo, radius);
    this.body = new THREE.Mesh(this.geo, this.bodyMat);
    this.body.renderOrder = 1;
    this.group.add(this.body);

    if (this.glowMat) {
      this.glow = new THREE.Mesh(this.geo, this.glowMat);
      this.glow.scale.setScalar(1.035);   // um fio por fora: só a borda aparece
      this.glow.renderOrder = 5;
      this.group.add(this.glow);
    }

    // LUZ DE CHÃO: clarão aditivo vindo de baixo (cor do bioma) — separa a bola
    // do cenário e dá volume: o boneco passa a receber luz do mundo, não só do sol.
    this.underMat = new THREE.MeshBasicMaterial({
      map: toTexture(makeUnderLight(), { wrapX: false, wrapY: false }),
      color: new THREE.Color('#ffd9c2'),
      transparent: true,
      opacity: 0.3,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.under = new THREE.Mesh(this.geo, this.underMat);
    this.under.scale.setScalar(1.012);
    this.under.renderOrder = 2;
    this.group.add(this.under);

    // VERNIZ EM SHADER (substitui a MeshPhysicalNodeMaterial)
    // A material física do three rebentava aqui dentro:
    //   "TSL: No stack defined for assign operation … MeshPhysicalNodeMaterial.setupDiffuseColor"
    // (apanhado em .vite-errors.log). Em vez de remendar, refiz a camada à mão:
    // um especular estreito calculado dos MESMOS relevos da pele, somado por
    // cima. Dá brilho molhado, responde ao giro e não toca no código do three.
    try {
      if (this.brilhoNode) {
        const vernizMat = new THREE.MeshBasicNodeMaterial({
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          opacity: 1,
        });
        vernizMat.colorNode = this.brilhoNode;
        this.shellMat = vernizMat;
        this.shell = new THREE.Mesh(this.geo, vernizMat);
        this.shell.scale.setScalar(1.004);
        this.shell.renderOrder = 3;
        this.group.add(this.shell);
      }
    } catch (err) {
      console.warn('verniz shader indisponível:', err);
    }

    // contorno (casca invertida)
    this.outlineMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#20050f'),
      side: THREE.BackSide,
    });
    this.outline = new THREE.Mesh(this.geo, this.outlineMat);
    this.outline.scale.setScalar(1.09);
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
    this.rim = new THREE.Mesh(this.geo, this.rimMat);
    this.rim.scale.setScalar(1.04);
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
    this.eyeMesh = new THREE.Mesh(eyePatchGeometry(radius, 1.7), this.eyeMat);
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

    // núcleo de oclusão: escurece onde a bola TOCA o chão (sensação de peso)
    this.shadowCoreMat = new THREE.MeshBasicMaterial({
      map: toTexture(makeSoftShadow(), { wrapX: false, wrapY: false }),
      transparent: true,
      depthWrite: false,
      opacity: 0.5,
      toneMapped: false,
    });
    this.shadowCore = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.46), this.shadowCoreMat);
    this.shadowCore.renderOrder = 4;
    scene.add(this.shadowCore);

    // mola da deformação
    this.sq = 0;
    this.sqAxisX = false;   // true = achatada contra a PAREDE (eixo X)
    this.sqV = 0;
    this.tilt = 0;
    this.spinAngle = 0;
    this.rollAngle = 0;     // rolagem real (distância / raio)
    this.faceSpin = 0;      // o ROSTO roda com a bola (fecha os olhos enquanto rola)
    this.faceSpinVel = 0;
    this.rollVel = 0;       // velocidade angular (rad/s) — momento angular
    this.spinAccum = 0;     // quanto tempo girando rápido (vira tontura)
    this.dizzyT = 0;        // tontura depois de rolar demais
    this.rollDist = 0;      // poeira a cada pedaço andado
    this.breath = 0;        // respiração parada
    this.onRollDust = null; // callback opcional (o game.js solta a poeira)
    this.biome = null;
    this.hurtFlash = 0;

    // ROSTO: para onde ele olha e quanto inclina
    this.faceRoll = 0;
    this.facePitch = 0;
    this.lookLead = 0;
    this.rollBob = 0;

    // GHOSTING / AFTERIMAGE TRAIL: rastros da bola em alta velocidade
    this.trailOn = true;
    this.ghosts = [];
    this.ghostCd = 0;
    this.ghostGeo = new THREE.SphereGeometry(radius * 0.98, 14, 10);
    for (let i = 0; i < 5; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#ff4d63'),
        transparent: true,
        opacity: 0,
        depthWrite: false,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(this.ghostGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 4;
      scene.add(mesh);
      this.ghosts.push({ mesh, mat, life: 0 });
    }
  }

  /** desliga/liga os rastros (usado pela qualidade adaptativa) */
  setTrail(on) {
    this.trailOn = !!on;
    if (!on) for (const gh of this.ghosts) { gh.life = 0; gh.mesh.visible = false; }
  }

  /**
   * Deformação elástica. O valor entra como DESLOCAMENTO (não só velocidade):
   * com a mola antiga um "squash(0.34)" mal chegava a 2 % de achatamento — o
   * efeito existia no código e não existia na tela.
   */
  /**
   * Deformação: escala global (mola) + COMPRESSÃO LOCAL com onda viajando.
   * `dirX/dirY` = de que lado bateu (esfera: direção do contato no espaço do grupo).
   */
  squash(amount, dirX = null, dirY = null) {
    // chão/teto rearmam o eixo vertical (senão a bola ficava "deitada" no squash)
    if (dirX !== null && dirY !== null && Math.abs(dirY) >= Math.abs(dirX)) this.sqAxisX = false;
    this.sq = Math.max(-0.45, Math.min(0.55, this.sq + amount));
    this.sqV += amount * 4.5;
    // WAVE DE IMPACTO: só quem diz DE QUE LADO bateu (chão, teto, parede) gera
    // compressão local + onda. Salto/estica passam sem direção → sem onda.
    if (dirX !== null && dirY !== null && Math.abs(amount) > 0.06) {
      this.deform.impact(dirX, dirY, Math.min(1, Math.abs(amount) * 1.9));
      // bateu de lado? a bola achata no eixo X (contra a parede), não no Y
      this.sqAxisX = Math.abs(dirX) > Math.abs(dirY) + 0.25;
    }
    return this;
  }

  /**
   * PANCADA NA PAREDE (ricochete): a bola amassa NO PONTO DE CONTATO e volta.
   * Usa o eixo X para o squash global (achata contra a parede, engorda em Y/Z)
   * + a onda do `deform` nascendo exatamente onde encostou.
   */
  wallBounce(side = 1, strength = 1) {
    const k = Math.max(0, Math.min(1, strength));
    this.sqAxisX = true;
    this.sq = Math.max(-0.42, Math.min(0.5, this.sq + 0.2 + k * 0.22));  // amassa
    this.sqV += 1.6 + k * 2.2;                                          // e volta como mola
    this.deform.impact(side, 0, 0.35 + k * 0.5);   // cova do lado da parede
    return this;
  }

  setExpression(name) {
    this.expression = name;
    this.exprPop = Math.max(this.exprPop, name === 'shock' || name === 'hurt' ? 1 : 0.55);
    this.face.set(name, 9);
  }

  /** compatibilidade: o rosto agora é 100% desenhado, sem asset de olho */
  applyEyeSet() {
    return false;
  }

  async loadEyes() {
    return false;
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
    // squish clássico: sq>0 = ACHATADA (largo e baixo), sq<0 = ESTICADA
    // (antes estava invertido: a bola ficava alta na aterragem e baixa no salto)
    const wind = p.charging ? (p.charge || 0) * 0.12 : 0; // fica "enrolada" carregando
    // SALTITAR ROLANDO: uma bola que rola não desliza lisa — ela pulsa no ritmo
    // do próprio rolamento. A fase avança com a DISTÂNCIA andada (não com o tempo),
    // então para de "pulsar" quando a bola para.
    const rolling = (p.onGround ?? true) && Math.abs(p.vx || 0) > 2.5 && !p.thrown;
    this.rollBob += Math.abs(p.vx || 0) * dt * 2.4;
    const bob = rolling ? Math.sin(this.rollBob) * 0.045 : 0;
    const hop = rolling ? Math.abs(Math.sin(this.rollBob)) * 0.05 : 0;
    // respiração: parada, a bola pulsa 1.2 % (nunca parece um adesivo congelado)
    const idle = (p.onGround ?? true) && Math.abs(p.vx || 0) < 0.7;
    this.breath += dt * (idle ? 2.1 : 7);
    const breathe = idle ? Math.sin(this.breath) * 0.012 : 0;
    // ganho do amassar por perfil (borracha amassa muito, pinball quase nada)
    const sqGain = p.feel ? p.feel.squash : 1;
    const sqVis = this.sq * sqGain;
    const sy = Math.max(0.5, Math.min(1.6, 1 - sqVis - wind * 0.6 + bob + breathe));
    const sxz = 1 / Math.sqrt(sy);
    // eixo do amassamento: chão/teto achata em Y, PAREDE achata em X
    if (this.sqAxisX && Math.abs(this.sq) > 0.02) g.scale.set(sy, sxz, sxz);
    else g.scale.set(sxz, sy, sxz);
    g.position.y = p.y + hop;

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
    // ROLAGEM REAL (ω = v/r) com MOMENTO ANGULAR: a pele não obedece instantâneo.
    // No chão o atrito puxa o giro para v/r (aderência); no ar o giro continua
    // girando por inércia (é isso que faz o ricochete "agarrar" depois).
    const groundedNow = p.onGround ?? true;
    const targetSpin = -(p.vx || 0) / this.radius;
    const grip = groundedNow ? 16 : 0.9;          // atrito do chão vs arrasto do ar
    this.rollVel += (targetSpin - this.rollVel) * Math.min(1, dt * grip);
    this.rollAngle += this.rollVel * dt;
    this.spinAngle = this.rollAngle;
    this.body.rotation.z = this.rollAngle;
    this.body.rotation.y = 0;
    this.bodyAngle = this.rollAngle;

    // ---- CORPO MOLE: compressão no ponto do impacto + onda viajando ----
    this.deform.update(dt, this.rollAngle);

    // ---- ROSTO CONTÍNUO: controlador de emoção + pintor em canvas ----
    // OS OLHOS SEGUEM A DIREÇÃO DO MOVIMENTO: normaliza a velocidade, mistura
    // com a mira (parado o olho vai na mira) e deixa o olho "adiantar" o corpo.
    const sp = Math.hypot(p.vx || 0, p.vy || 0);
    const lead = Math.min(1, sp / 8.5);
    this.lookLead = lead;
    const mvx = sp > 0.5 ? (p.vx || 0) / sp : 0;
    const mvy = sp > 0.5 ? (p.vy || 0) / sp : 0;
    const lookX = mvx * lead + (p.aimX ?? 0) * (1 - lead) * 0.9;
    const lookY = mvy * lead * 0.9 + (p.aimY ?? 0) * (1 - lead) * 0.65;
    this.face.set(p.expression || 'normal', p.exprPri || 2);
    const faceState = this.face.update(dt, {
      speed: p.speed ?? sp,
      speedX: Math.abs(p.vx || 0),
      rollVel: this.rollVel,          // rad/s da pele: manda no esconder do rosto
      // o perfil escolhido (1..5). O fallback é de propósito: se o quadro
      // vier sem `feel` (objeto montado à mão), a sensação activa manda.
      feel: p.feel || activeFeel(),
      grounded: p.onGround || p.grounded || false,
      lookX,
      lookY,
      squash: this.sq,
      spin: -this.faceSpin,   // canvas tem o Y para baixo: inverte para girar no MESMO sentido do corpo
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
    // INCLINAÇÃO PEQUENA DO ROSTO: rola com a velocidade horizontal e "olha
    // para baixo" na queda / "para cima" na subida (pitch suave, nunca brusco)
    const rollTarget = THREE.MathUtils.clamp(-(p.vx || 0) * 0.022, -0.26, 0.26);
    const pitchTarget = THREE.MathUtils.clamp(-(p.vy || 0) * 0.012, -0.2, 0.2);
    this.faceRoll += (rollTarget - this.faceRoll) * Math.min(1, dt * 8);
    this.facePitch += (pitchTarget - this.facePitch) * Math.min(1, dt * 6);
    // ---- ESTABILIZADOR DO ROSTO ----
    // Rolando, o rosto gira com o corpo (a cara é pintada na bola). Parando, ele
    // volta para a posição legível por uma mola — sempre termina de pé.
    const rollingFast = groundedNow && Math.abs(p.vx || 0) > 3.4;
    // O rosto é PINTURA no ponto da frente: se ele girasse como roda, a boca
    // passaria por cima dos olhos e a cara viraria cambalhota (a 7.6 u/s são
    // ~10 rad/s). Então ele INCLINA no sentido da rolagem, no máximo 0.3 rad,
    // e endireita quando para. Quem rola de verdade é a pele (o corpo).
    const spinTarget = rollingFast ? THREE.MathUtils.clamp(this.rollVel * 0.06, -0.3, 0.3) : 0;
    this.faceSpin += (spinTarget - this.faceSpin) * Math.min(1, dt * (rollingFast ? 9 : 7));
    this.faceSpinVel = (this.faceSpinVel || 0) * Math.pow(0.01, dt) + (spinTarget - this.faceSpin) * 2;
    // tontura: rolou de verdade (ω do corpo alto) por tempo suficiente
    this.spinAccum = Math.abs(this.rollVel) > 9 ? this.spinAccum + dt : Math.max(0, this.spinAccum - dt * 2.4);
    if (this.spinAccum > 0.9 && !rollingFast && this.dizzyT <= 0) {
      this.dizzyT = 0.9;
      this.spinAccum = 0;
      this.face.set('dizzy', 1);
    }
    if (this.dizzyT > 0) this.dizzyT = Math.max(0, this.dizzyT - dt);
    this.eyeMesh.rotation.z = this.faceRoll - this.tilt * 0.25;
    this.eyeMesh.rotation.x = this.facePitch;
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
      this.bodyMat.color.lerp(new THREE.Color('#ff6b7f'), 1 - this.hurtFlash);
    } else if (this.bodyMat.color.getHex() !== 0xffffff) {
      this.bodyMat.color.setHex(0xffffff);
    }

    // ---- rastro (ghosting) quando a bola voa ou corre muito ----
    this.ghostCd = Math.max(0, this.ghostCd - dt);
    const trailAt = Math.max(9, (p.feel ? p.feel.trailAt : 7) + 4);   // rasto só no voo/fuga
    const fast = sp > trailAt || p.thrown || (p.launchT || 0) > 0;
    if (this.trailOn && fast && this.ghostCd <= 0) {
      this.ghostCd = 0.028;
      const gh = this.ghosts.find((q) => q.life <= 0) || this.ghosts[0];
      gh.life = 0.26;
      gh.mesh.visible = true;
      gh.mesh.position.set(p.x, p.y, 0.42);
      gh.mesh.scale.set(g.scale.x, g.scale.y, 1);
    }
    for (const gh of this.ghosts) {
      if (gh.life <= 0) continue;
      gh.life -= dt;
      if (gh.life <= 0) {
        gh.mesh.visible = false;
        gh.mat.opacity = 0;
        continue;
      }
      const k = gh.life / 0.26;
      gh.mat.opacity = 0.3 * k * k;
      gh.mesh.scale.multiplyScalar(1 - dt * 0.6);
    }

    // ---- poeira da rolagem (a bola "morde" o chão a cada pedaço andado) ----
    this.rollDist += Math.abs(p.vx || 0) * dt;
    if ((p.onGround ?? true) && Math.abs(p.vx || 0) > 4.2 && this.rollDist > 0.62) {
      this.rollDist = 0;
      this.onRollDust?.(p.x - Math.sign(p.vx) * this.radius * 0.5, p.y - this.radius * 0.85, Math.abs(p.vx));
    }

    // ---- sombra de contato ----
    const groundY = p.groundY ?? p.y - 1;
    const h = Math.max(0, p.y - groundY);
    const t = THREE.MathUtils.clamp(1 - h / 6, 0.12, 1);
    this.shadow.position.set(p.x, groundY + 0.03, 0.4);
    this.shadow.scale.setScalar(0.55 + t * 0.7);
    this.shadowMat.opacity = 0.75 * t;
    // oclusão: fica forte só com a bola colada no chão
    const near = THREE.MathUtils.clamp(1 - h / 1.6, 0, 1);
    this.shadowCore.position.set(p.x, groundY + 0.05, 0.42);
    this.shadowCore.scale.set(0.85 + h * 0.1, 0.9 + t * 0.3, 1);
    this.shadowCoreMat.opacity = 0.62 * near * near;
  }

  flashHurt() {
    this.hurtFlash = 1;
  }

  /** pinta rim/underlight com a cor do bioma: a bola passa a pertencer ao cenário */
  setBiome(biome) {
    this.biome = biome || null;
    const accent = new THREE.Color(biome?.accent || '#ff9db4');
    const ground = new THREE.Color(biome?.terrain?.top || '#b06a4a');
    this.rimMat.color.copy(accent).lerp(new THREE.Color('#ffffff'), 0.42);
    this.underMat.color.copy(ground).lerp(new THREE.Color('#ffffff'), 0.5);
    // a sombra da bola pega um resto da cor do mundo (não fica preto chapado)
    this.bodyMat.emissive.copy(accent).multiplyScalar(0.16);
    return this;
  }

  /** RENASCER: mata o X dos olhos e volta a respirar (bug do olho X eterno) */
  revive() {
    this.face.revive();
    this.expression = 'normal';
    this.exprPop = 0;
    this.hurtFlash = 0;
    this.sq = 0;
    this.sqV = 0;
    this.sqAxisX = false;
    this.eyeShake = 0;
    this.rollAngle = 0;
    this.spinAngle = 0;
    this.breath = 0;
    this.rollDist = 0;
    this.setVisible(true);
    // repinta o rosto JÁ: sem esperar o próximo frame (o X ficava 1 frame na tela)
    this.facePaint.draw(this.face.update(0.001, {}));
    this.faceTex.needsUpdate = true;
    return this;
  }

  /** pisca agora (aterragem/quique forte): o olho fecha no impacto */
  blink() {
    this.face.forceBlink();
    return this;
  }

  setVisible(v) {
    this.group.visible = v;
    this.shadow.visible = v;
    this.shadowCore.visible = v;
    if (!v) for (const gh of this.ghosts) { gh.life = 0; gh.mesh.visible = false; }
  }

  dispose() {
    this.scene.remove(this.group);
    this.scene.remove(this.shadow);
    this.scene.remove(this.shadowCore);
    for (const gh of this.ghosts) this.scene.remove(gh.mesh);
    this.ghostGeo?.dispose?.();
  }
}
