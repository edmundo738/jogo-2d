// Palco: renderer WebGPU (com queda automática para WebGL2), câmera 2.5D
// com perspectiva real, camadas de parallax, raios de luz e screen shake.
import * as THREE from 'three/webgpu';
import { RNG } from '../core/rng.js';
import { toTexture } from '../art/pixel.js';
import { buildSky, buildRidge, buildForest, buildNearProps, buildForeground, buildLightShaft } from '../art/backdrops.js';
import { imagery } from '../art/imagelayers.js';

const FOV = 34;
const BASE_VIEW_H = 13.6;

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = null;
    this.backend = '—';
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 520);
    this.layers = [];
    this.lightShafts = [];
    this.layerTextures = [];
    this.biome = null;
    this.viewH = BASE_VIEW_H;
    this.viewW = 24;
    this.D0 = 22;
    this.cam = { x: 0, y: 2 };
    this.target = { x: 0, y: 2 };
    this.shakeAmt = 0;
    this.shakeT = 0;
    // empurrão da vegetação (foliage sway) quando a bola passa correndo
    this.brushV = 0;
    this.brushT = 0;
    this.brushX = 0;
    this.time = 0;
    this.pan = null;
    this.freeze = false;
    this.imagery = imagery;
    this.raycaster = new THREE.Raycaster();
    this.planeZ = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    this._pt = new THREE.Vector3();
    this._v = new THREE.Vector3();
  }

  async init() {
    // 1) assets de imagem (pixel art) — camadas de parallax e texturas
    try {
      this.assetsReady = await this.imagery.load();
    } catch (err) {
      console.warn('assets de imagem indisponíveis, usando arte procedural:', err);
      this.assetsReady = false;
    }

    const opts = {
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    };
    const errors = [];
    let renderer = null;

    // 1) tenta WebGPU de verdade (quando o navegador expõe navigator.gpu)
    if (navigator.gpu) {
      try {
        renderer = new THREE.WebGPURenderer(opts);
        await renderer.init();
        this.backend = renderer.backend && renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';
      } catch (err) {
        errors.push(err);
        console.warn('WebGPU indisponível:', err);
        try {
          renderer.dispose?.();
        } catch {}
        renderer = null;
      }
    }

    // 2) WebGL2 (backend do próprio WebGPURenderer)
    if (!renderer) {
      try {
        renderer = new THREE.WebGPURenderer({ ...opts, antialias: false, forceWebGL: true });
        await renderer.init();
        this.backend = 'WebGL2';
      } catch (err) {
        errors.push(err);
        renderer = null;
      }
    }

    // 3) desistiu: erro claro em vez de tela preta
    if (!renderer) {
      const first = errors[0];
      const msg = first && first.message ? first.message : 'sem WebGPU e sem WebGL2';
      throw new Error(`renderizador indisponível: ${msg}`);
    }

    this.renderer = renderer;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.resize();
    // luzes para os materiais toon (a bola)
    this.scene.add(new THREE.AmbientLight(0xb9a8ff, 1.15));
    const key = new THREE.DirectionalLight(0xffd9b0, 2.2);
    key.position.set(-4, 8, 9);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x8fd4ff, 1.3);
    rim.position.set(6, -3, 5);
    this.scene.add(rim);
    return this.backend;
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    if (!this.renderer) return;
    this.renderer.setSize(w, h, false);
    const aspect = w / Math.max(1, h);
    let H = BASE_VIEW_H;
    if (H * aspect < 16) H = Math.min(22, 16 / aspect);
    this.viewH = H;
    this.viewW = H * aspect;
    this.D0 = H / 2 / Math.tan((FOV * Math.PI) / 360);
    this.camera.aspect = aspect;
    this.camera.fov = FOV;
    this.camera.updateProjectionMatrix();
    this.camera.position.z = this.D0;
    // reconstruir camadas quando a proporção muda muito
    if (this.biome) {
      const key = this._layerKey();
      if (key !== this._builtKey) this.buildBiome(this.biome);
    }
  }

  _layerKey() {
    return `${Math.round(this.viewH)}x${Math.round(this.viewW)}`;
  }

  /* ------------------------------ camadas de parallax ------------------------------ */

  layerSpecs() {
    const pal = this.biome;
    const sky = this.biome.id;
    const floating = sky === 'sky';
    return [
      {
        key: 'sky',
        img: 'sky',
        depth: 6.2,
        ppu: 3.4,
        drift: 0.0022,
        swayY: 0.006,
        opacity: 1,
        build: (p, W, H, rng) => buildSky(pal, W, H, rng),
      },
      {
        key: 'far',
        img: 'far',
        depth: 4.1,
        ppu: 4.6,
        drift: 0.0011,
        swayY: 0.004,
        tint: 0.12,
        build: (p, W, H, rng) =>
          buildRidge(pal, W, H, rng, {
            baseY: H * 0.58,
            amp: H * 0.13,
            freq: 1.3,
            spikes: 4,
            tone: pal.far,
            bodyT: 0.1,
            structures: true,
            floating,
            hazeT: 0.9,
          }),
      },
      {
        key: 'mid',
        img: 'mid',
        depth: 2.6,
        ppu: 6.6,
        drift: 0.0007,
        swayY: 0.0025,
        build: (p, W, H, rng) =>
          buildRidge(pal, W, H, rng, {
            baseY: H * 0.68,
            amp: H * 0.11,
            freq: 1.9,
            spikes: 6,
            tone: pal.mid,
            bodyT: 0.35,
            structures: true,
            floating,
            hazeT: 0.55,
          }),
      },
      {
        key: 'forest',
        img: 'forest',
        depth: 1.72,
        ppu: 9.6,
        build: (p, W, H, rng) => buildForest(pal, W, H, rng),
      },
      {
        // A camada mais próxima que fica. Nada à frente da câmara: uma folhagem
        // em primeiro plano a passar por cima da bola lê-se como sujidade.
        key: 'near',
        img: 'near',
        depth: 1.16,
        ppu: 13.4,
        props: true,
        zoom: 1.3,
        drift: 0.0009,
        build: (p, W, H, rng) => buildNearProps(pal, W, H, rng),
      },
    ];
  }

  buildBiome(biome) {
    this.biome = biome;
    this._builtKey = this._layerKey();
    // limpa camadas antigas
    for (const l of this.layers) {
      for (const m of l.meshes || [l.mesh]) this.scene.remove(m);
      l.mesh.geometry.dispose();
      l.mat.dispose();
      l.tex.dispose();
    }
    for (const s of this.lightShafts) {
      this.scene.remove(s.mesh);
      s.mesh.geometry.dispose();
      s.mat.dispose();
      s.tex.dispose();
    }
    this.layers = [];
    this.lightShafts = [];
    this.scene.background = new THREE.Color(biome.atmos.color).multiplyScalar(0.35);

    const rng = new RNG(1337 ^ biome.id.length * 9173);
    const specs = this.layerSpecs();
    for (const spec of specs) {
      const d = spec.depth;
      const visH = this.viewH * d;
      const visW = this.viewW * d;
      let planeH = visH * 1.06;
      let planeW = Math.max(visW * (spec.front ? 2.6 : 1.9), planeH * 2.1);
      let canvas = null;
      let repeatX = 1;
      const img = this.assetsReady && spec.img ? this.imagery.layer(spec.img, biome) : null;

      const zoom = spec.zoom || 1;
      if (img) {
        // imagem gerada: mantém a proporção do pixel (sem esticar) e repete na horizontal
        const ar = img.width / img.height;
        planeH = Math.max(visH * 1.06 * zoom, spec.key === 'sky' ? visW / ar : 0);
        planeW = planeH * ar;
        repeatX = spec.props ? 1 : Math.max(1, Math.ceil((visW * (spec.front ? 2.6 : 1.9)) / planeW));
        planeW *= repeatX;
        canvas = img;
      } else {
        planeH *= zoom;
        planeW *= zoom;
        let ppu = spec.ppu;
        // limita o tamanho das texturas para não estourar memória
        const maxPx = spec.front ? 1600 : 2048;
        if (planeW * ppu > maxPx) ppu = maxPx / planeW;
        const W = Math.max(64, Math.round(planeW * ppu));
        const H = Math.max(64, Math.round(planeH * ppu));
        canvas = spec.build(biome, W, H, rng);
      }

      const tex = this.imagery.texture(canvas, { wrapX: true, mirrored: !spec.props });
      if (repeatX > 1) tex.repeat.set(repeatX, 1);
      tex.anisotropy = 4;
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        alphaTest: spec.key === 'sky' ? 0.004 : 0.15,
        depthWrite: true,
        depthTest: true,
        toneMapped: false,
        side: spec.props ? THREE.DoubleSide : THREE.FrontSide,
      });
      const geo = new THREE.PlaneGeometry(planeW, planeH, 1, 1);
      const z = this.D0 * (1 - d);
      const order = spec.front ? 30 : -100 + Math.round(d * 10);
      const isProps = !!(img && spec.props);
      const meshes = [];
      const count = isProps ? 3 : 1;
      for (let i = 0; i < count; i++) {
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(this.cam.x, this.cam.y, z);
        mesh.renderOrder = order + i;
        mesh.frustumCulled = false;
        this.scene.add(mesh);
        meshes.push(mesh);
      }
      this.layers.push({
        ...spec,
        phase: this.layers.length * 1.7,
        mesh: meshes[0],
        meshes,
        tex,
        mat,
        planeW,
        planeH,
        repeatX,
        period: planeW * 0.94,   // 6% de sobreposição: as bordas suaves fundem-se
        z,
        factor: 1 / d,
      });
    }

    // raios de luz (aditivos, entre o cenário e o gameplay)
    const shaftSpecs = [
      { d: 1.42, x: -6, w: 26, h: 30, opacity: 0.24, sway: 1.2 },
      { d: 1.3, x: 8, w: 22, h: 28, opacity: 0.17, sway: 0.8 },
    ];
    for (let i = 0; i < shaftSpecs.length; i++) {
      const s = shaftSpecs[i];
      const canvas = buildLightShaft(biome, 256, 256);
      const tex = toTexture(canvas, { wrapX: true });
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        opacity: s.opacity,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), mat);
      mesh.position.set(s.x, 6, this.D0 * (1 - s.d));
      mesh.renderOrder = 5;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.lightShafts.push({ ...s, mesh, tex, mat });
    }
    this.updateLayers(0);
  }

  updateLayers(dt) {
    const cam = this.cam;
    for (const l of this.layers) {
      const f = l.factor;
      if (l.meshes.length > 1 && l.period) {
        // camada de props: reaproveita 3 placas deslizando num ciclo (sem costura espelhada)
        const period = l.period;
        const base = -cam.x * f;
        const shift = ((base % period) + period) % period;
        const idx = Math.floor(base / period);
        for (let i = 0; i < l.meshes.length; i++) {
          const m = l.meshes[i];
          const m2 = m;
          m2.position.x = cam.x - period * 1.5 + shift + i * period;
          // balanço suave de vida (mini animação)
          m2.position.y = cam.y + Math.sin(this.time * 0.6 + i * 2.1) * 0.06;
          m2.rotation.z = Math.sin(this.time * 0.35 + i * 1.7) * 0.004;
          // SEM espelhar: um scale.x = -1 trocava o desenho ao meio e era isso
          // que se via como "fim/início mal feito" a passar pela câmara
          m2.scale.x = 1;
        }
        continue;
      }
      l.mesh.position.x = cam.x;
      l.mesh.position.y = cam.y;
      const drift = (l.drift || 0) * this.time * 0.35;
      const brushW = l.key === 'forest' ? 0.5 : l.key === 'near' ? 1 : 0;
      l.tex.offset.x = (cam.x * f * (l.repeatX || 1)) / l.planeW + drift + this.brushX * brushW;
      const sway = l.swayY ? Math.sin(this.time * 0.07 + (l.phase || 0)) * l.swayY : 0;
      l.tex.offset.y = (cam.y * f) / l.planeH + sway;
    }
    for (const s of this.lightShafts) {
      s.mesh.position.x = cam.x * (1 / s.d) + s.x + Math.sin(this.time * 0.18 + s.x) * s.sway * 3;
      s.mesh.position.y = cam.y * (1 / s.d) + 5 + Math.sin(this.time * 0.24 + s.x) * 2;
      s.mat.opacity = s.opacity * (0.75 + Math.sin(this.time * 0.5 + s.x) * 0.25);
      s.mesh.rotation.z = Math.sin(this.time * 0.1 + s.x) * 0.04 - 0.08;
    }
  }

  /* ------------------------------ câmera ------------------------------ */

  follow(x, y, dt, opts = {}) {
    const lookahead = opts.lookahead ?? 0;
    this.target.x = x + lookahead;
    this.target.y = y + (opts.offsetY ?? 1.1);
    if (this.pan) return;
    const kx = 1 - Math.exp(-(opts.stiff ?? 7) * dt);
    const ky = 1 - Math.exp(-(opts.stiffY ?? 5.5) * dt);
    this.cam.x += (this.target.x - this.cam.x) * kx;
    this.cam.y += (this.target.y - this.cam.y) * ky;
    if (opts.clampX) {
      this.cam.x = Math.max(opts.clampX[0], Math.min(opts.clampX[1], this.cam.x));
    }
    if (opts.clampY) {
      this.cam.y = Math.max(opts.clampY[0], Math.min(opts.clampY[1], this.cam.y));
    }
  }

  panTo(x, y, dur, onDone) {
    this.pan = { fromX: this.cam.x, fromY: this.cam.y, toX: x, toY: y, t: 0, dur, onDone };
  }

  snap(x, y) {
    this.cam.x = x;
    this.cam.y = y;
    this.target.x = x;
    this.target.y = y;
    this.updateLayers(0);
    this.applyCamera();
  }

  /** FOLIAGE SWAY: a vegetação das camadas próximas balança quando a bola raspa */
  brush(amount = 1) {
    this.brushV = Math.min(3, this.brushV + amount);
  }

  addShake(amount) {
    this.shakeAmt = Math.min(1.4, this.shakeAmt + amount);
  }

  applyCamera() {
    // quantiza para a grade de pixels (evita "shimmer" no pixel art)
    const q = 1 / 16;
    let x = Math.round(this.cam.x / q) * q;
    let y = Math.round(this.cam.y / q) * q;
    if (this.shakeAmt > 0.001) {
      const s = this.shakeAmt;
      x += Math.sin(this.shakeT * 47.3) * 0.14 * s + Math.sin(this.shakeT * 91.1) * 0.06 * s;
      y += Math.cos(this.shakeT * 53.7) * 0.12 * s + Math.cos(this.shakeT * 77.9) * 0.05 * s;
    }
    this.camera.position.set(x, y, this.D0);
    this.camera.rotation.set(0, 0, Math.sin(this.shakeT * 30.1) * 0.004 * this.shakeAmt);
    this.camera.updateMatrixWorld();
  }

  updates(dt) {
    this.time += dt;
    this.shakeT += dt;
    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 3.2);
    this.brushT += dt;
    this.brushV = Math.max(0, this.brushV - dt * 4.5);
    this.brushX = Math.sin(this.brushT * 21) * this.brushV * 0.006;
    if (this.pan) {
      const p = this.pan;
      p.t += dt;
      const t = Math.min(1, p.t / p.dur);
      const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      this.cam.x = p.fromX + (p.toX - p.fromX) * e;
      this.cam.y = p.fromY + (p.toY - p.fromY) * e;
      if (t >= 1) {
        this.pan = null;
        p.onDone && p.onDone();
      }
    }
    this.updateLayers(dt);
    this.applyCamera();
  }

  render() {
    if (this.renderer) this.renderer.render(this.scene, this.camera);
  }

  /* ------------------------------ conversões ------------------------------ */

  screenToWorld(ndcX, ndcY, out = { x: 0, y: 0 }) {
    this.raycaster.setFromCamera({ x: ndcX, y: ndcY }, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.planeZ, this._pt);
    if (hit) {
      out.x = hit.x;
      out.y = hit.y;
    }
    return out;
  }

  worldToScreen(x, y) {
    this._v.set(x, y, 0).project(this.camera);
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (this._v.x * 0.5 + 0.5) * rect.width + rect.left,
      y: (-this._v.y * 0.5 + 0.5) * rect.height + rect.top,
    };
  }
}
