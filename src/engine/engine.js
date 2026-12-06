// Renderer, post-processing, camera rig. The world is 3D, the art is 2D.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { TILE, clamp, damp, lerp } from '../game/constants.js';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 1.15 },
    uAberration: { value: 0.0 },
    uTint: { value: new THREE.Color(0xffffff) },
    uGrain: { value: 0.045 },
    uFlash: { value: 0 },
    uFlashColor: { value: new THREE.Color(0xffffff) },
    uResolution: { value: new THREE.Vector2(1920, 1080) },
    uScan: { value: 0.06 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uTime, uVignette, uAberration, uGrain, uFlash, uScan;
    uniform vec3 uTint, uFlashColor;
    uniform vec2 uResolution;
    varying vec2 vUv;

    float hash(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    void main() {
      vec2 uv = vUv;
      vec2 c = uv - 0.5;
      float r2 = dot(c, c);

      // chromatic aberration toward the edges, stronger during big hits
      float ab = (0.0016 + uAberration * 0.02) * (0.4 + r2 * 3.0);
      vec3 col;
      col.r = texture2D(tDiffuse, uv + c * ab).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - c * ab).b;

      // warm/cool grade + gentle S curve
      col = mix(col, col * uTint, 0.55);
      col = pow(col, vec3(0.96, 1.0, 1.04));
      col = (col * (col * 0.9 + 0.06)) / (col * (col * 0.86 + 0.42) + 0.12);
      col = mix(col, col * 1.06, 0.5);

      // subtle scanlines for the "monitor" feel
      float scan = sin(uv.y * uResolution.y * 1.2) * 0.5 + 0.5;
      col *= 1.0 - scan * uScan * 0.12;

      // vignette
      float vig = smoothstep(0.85, 0.18, length(c) * uVignette);
      col *= mix(0.55, 1.0, vig);

      // grain
      float g = hash(uv * uResolution + uTime * 60.0);
      col += (g - 0.5) * uGrain * 0.5;

      // flash
      col = mix(col, uFlashColor, uFlash);

      gl_FragColor = vec4(col, 1.0);
    }`,
};

export class Engine {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas, antialias: true, powerPreference: 'high-performance', alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070d18);
    this.scene.fog = new THREE.Fog(0x0a1322, 26, 64);

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 220);
    this.camera.position.set(0, 0, 22);
    this.camTarget = new THREE.Vector3();
    this.camBase = { x: 0, y: 0, zoom: 1 };
    this.camShake = { x: 0, y: 0 };

    this.width = 1; this.height = 1;

    // lights
    this.ambient = new THREE.AmbientLight(0x5a7fbf, 0.85);
    this.scene.add(this.ambient);
    this.hemi = new THREE.HemisphereLight(0x8fc6ff, 0x241a2e, 0.95);
    this.scene.add(this.hemi);

    this.key = new THREE.DirectionalLight(0xcfe6ff, 2.1);
    this.key.position.set(-9, 14, 13);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.camera.near = 1;
    this.key.shadow.camera.far = 60;
    this.key.shadow.camera.left = -18;
    this.key.shadow.camera.right = 18;
    this.key.shadow.camera.top = 18;
    this.key.shadow.camera.bottom = -18;
    this.key.shadow.bias = -0.0012;
    this.key.shadow.normalBias = 0.03;
    this.scene.add(this.key);
    this.scene.add(this.key.target);

    this.rim = new THREE.DirectionalLight(0x7bd6ff, 1.25);
    this.rim.position.set(11, 5, -12);
    this.scene.add(this.rim);

    this.fill = new THREE.PointLight(0xffb37a, 9, 26, 2);
    this.fill.position.set(6, 3, 8);
    this.scene.add(this.fill);

    // post
    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.62, 0.6, 0.78);
    this.composer.addPass(this.bloom);
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
    this.output = new OutputPass();
    this.composer.addPass(this.output);

    this.shakeAmount = 0;
    this.time = 0;
    this.fovKick = 0;
    this.trauma = 0;

    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    this.resize();
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.grade.uniforms.uResolution.value.set(w, h);
  }

  setLevelTint(hex, fogHex) {
    this.grade.uniforms.uTint.value.setHex(hex);
    if (fogHex !== undefined) this.scene.fog.color.setHex(fogHex);
  }

  shake(amount) {
    this.trauma = Math.min(1.6, this.trauma + amount);
  }

  kickFov(v) {
    this.fovKick += v;
  }

  /** Camera follows the target, clamped to the level bounds. */
  updateCamera(dt, target, level, view = {}) {
    this.time += dt;
    const zoom = view.zoom ?? 1;
    // desired world height on screen, then derive the camera distance from the FOV
    const viewH = clamp(10.0 / zoom, 7.5, 15);
    const halfH = viewH / 2;
    const aspect = Math.max(0.6, this.width / this.height);
    const halfW = halfH * aspect;

    let desX = target.x + (view.lookAhead ?? 0);
    let desY = target.y + 0.9 + (view.lookUp ?? 0);

    const minX = Math.min(halfW, level.w / 2);
    const maxX = Math.max(minX, level.w - halfW);
    const minY = Math.min(halfH, level.h / 2);
    const maxY = Math.max(minY, level.h - halfH);
    desX = clamp(desX, minX, maxX);
    desY = clamp(desY, minY, maxY);

    this.camBase.x = damp(this.camBase.x, desX, view.snap ? 80 : 8.5, dt);
    this.camBase.y = damp(this.camBase.y, desY, view.snap ? 80 : 7, dt);

    // trauma-based shake (quadratic falloff feels better)
    this.trauma = Math.max(0, this.trauma - dt * 2.0);
    const sh = this.trauma * this.trauma;
    const t = this.time;
    const sx = (Math.sin(t * 63.1) + Math.sin(t * 27.7) * 0.6) * sh * 0.34;
    const sy = (Math.cos(t * 51.3) + Math.sin(t * 31.1) * 0.6) * sh * 0.3;
    this.camShake.x = damp(this.camShake.x, sx, 28, dt);
    this.camShake.y = damp(this.camShake.y, sy, 28, dt);

    this.fovKick = damp(this.fovKick, 0, 8, dt);
    const fovRad = (this.camera.fov * Math.PI) / 180;
    const dist = halfH / Math.tan(fovRad / 2) - this.fovKick;

    const cx = this.camBase.x + this.camShake.x;
    const cy = this.camBase.y + this.camShake.y;
    this.camera.position.set(cx, cy, dist);
    this.camera.lookAt(cx, cy, 0);

    // keep the shadow frustum centred on the action
    this.key.position.set(this.camBase.x - 8, this.camBase.y + 13, 12);
    this.key.target.position.set(this.camBase.x, this.camBase.y, 0);
    this.key.target.updateMatrixWorld();

    return { halfW, halfH, dist };
  }

  setGrade({ aberration = 0, flash = 0, flashColor = 0xffffff } = {}) {
    this.grade.uniforms.uAberration.value = aberration;
    this.grade.uniforms.uFlash.value = flash;
    this.grade.uniforms.uFlashColor.value.setHex(flashColor);
  }

  render() {
    this.grade.uniforms.uTime.value = this.time;
    this.composer.render();
  }
}
