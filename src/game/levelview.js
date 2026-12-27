// Constrói e anima a geometria do andar: terreno em pixel art, moedas, manivelas,
// portões, mecanismos, perigos, inimigos, portal e decoração.
import * as THREE from 'three/webgpu';
import { RNG, hashSeed } from '../core/rng.js';
import { toTexture } from '../art/pixel.js';
import {
  TILE,
  PAD,
  makePlatformTexture,
  makeCoinFrames,
  makeGlowTexture,
  makeSpikeTexture,
  makeSawTexture,
  makeCrankTexture,
  makeGateTexture,
  makeCrateTexture,
  makeLivingBlock,
  makeFlyer,
  makeBoss,
  makePortal,
  makeVineTexture,
  makeDecor,
} from '../art/sprites.js';

const glowTexCache = new Map();
function glowTex(color) {
  if (!glowTexCache.has(color)) glowTexCache.set(color, toTexture(makeGlowTexture(color, 0.42)));
  return glowTexCache.get(color);
}

export class LevelView {
  constructor(stage) {
    this.stage = stage;
    this.root = new THREE.Group();
    stage.scene.add(this.root);
    this.level = null;
    this.biome = null;
    this.res = [];
    this.time = 0;
  }

  _track(...items) {
    for (const it of items) if (it) this.res.push(it);
    return items[0];
  }

  _mat(map, opts = {}) {
    const mat = new THREE.MeshBasicMaterial({
      map,
      transparent: opts.transparent ?? true,
      alphaTest: opts.alphaTest ?? 0.4,
      depthWrite: opts.depthWrite ?? true,
      blending: opts.blending ?? THREE.NormalBlending,
      opacity: opts.opacity ?? 1,
      toneMapped: false,
      side: opts.side ?? THREE.FrontSide,
    });
    this._track(mat);
    return mat;
  }

  _plane(w, h) {
    const g = new THREE.PlaneGeometry(w, h);
    this._track(g);
    return g;
  }

  clear() {
    this.root.clear();
    for (const r of this.res) {
      if (r && r.dispose) r.dispose();
    }
    this.res = [];
    this.level = null;
  }

  build(level, biome) {
    this.clear();
    this.level = level;
    this.biome = biome;
    this.time = 0;
    const rng = new RNG(hashSeed(`${level.floor}-${biome.id}`));

    /* ---------------- terreno ---------------- */
    /* ---------------- RAM PAS (cunha de verdade) ---------------- */
    for (const s of level.solids) {
      if (!s.points) continue;
      const canvas = makeRampTexture(s, biome);
      const tex = this._track(toTexture(canvas));
      const mat = this._mat(tex, { alphaTest: 0.45 });
      const mesh = new THREE.Mesh(this._plane(s.w, s.h), mat);
      mesh.position.set(s.x + s.w / 2, s.y + s.h / 2, 0);
      mesh.renderOrder = 2;
      this.root.add(mesh);
      s.mesh = mesh;
    }

    for (const s of level.solids) {
      if (s.points) continue;
      if (s.tag === 'ground' || s.tag === 'platform') {
        const kind = s.oneway ? 'wood' : s.type === 'metal' ? 'metal' : 'terrain';
        const hTiles = Math.min(s.h, 10);
        let canvas = null;
        // pixel art gerada: fatiar a tira de terreno em vez de desenhar por código
        const imagery = this.stage.imagery;
        if (kind === 'terrain' && imagery && imagery.ready) {
          const bw = Math.round(s.w * TILE) + PAD * 2;
          const bh = Math.round(hTiles * TILE) + PAD * 2;
          const strip = imagery.terrainCanvas(bw, bh, Math.round(s.x * 7 + s.y * 13), biome);
          if (strip) {
            canvas = document.createElement('canvas');
            canvas.width = bw;
            canvas.height = bh;
            const cg = canvas.getContext('2d');
            cg.imageSmoothingEnabled = false;
            cg.drawImage(strip, 0, 0);
          }
        }
        if (!canvas) canvas = makePlatformTexture(s.w, hTiles, biome, kind, rng);
        const tex = this._track(toTexture(canvas));
        const planeW = s.w + (PAD * 2) / TILE;
        const planeH = hTiles + (PAD * 2) / TILE;
        const mat = this._mat(tex, { alphaTest: 0.35 });
        const mesh = new THREE.Mesh(this._plane(planeW, planeH), mat);
        // ENCAIXE COM A FÍSICA: a textura tem uma margem de PAD px por cima da
        // superfície (tufos de relva, rachaduras). Se o plano ficar centrado no
        // sólido, essa margem é desenhada ACIMA do chão e a bola — que assenta
        // na colisão — parece meio enterrada. Desce-se o plano uma margem para
        // que a linha da relva caia exactamente na superfície de colisão.
        mesh.position.set(s.x + s.w / 2, s.y + (hTiles * 1) / 2 - PAD / TILE, 0);
        mesh.renderOrder = 2;
        this.root.add(mesh);
        s.mesh = mesh;
        if (kind === 'metal') {
          const gm = this._mat(glowTex(biome.accent), {
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            alphaTest: 0,
            opacity: 0.16,
          });
          const glow = new THREE.Mesh(this._plane(planeW, 1.4), gm);
          glow.position.set(mesh.position.x, s.y + hTiles - 0.3, 0.05);
          glow.renderOrder = 8;
          this.root.add(glow);
        }
      }
    }

    /* ---------------- caixotes ---------------- */
    const crateTex = this._track(toTexture(makeCrateTexture(biome)));
    for (const c of level.crates) {
      const mat = this._mat(crateTex, { alphaTest: 0.4 });
      const mesh = new THREE.Mesh(this._plane(c.w + 0.12, c.h + 0.12), mat);
      mesh.position.set(c.x + c.w / 2, c.y + c.h / 2, 0.15);
      mesh.renderOrder = 6;
      this.root.add(mesh);
      c.view = { mesh, mat };
    }

    /* ---------------- plataformas móveis ---------------- */
    for (const m of level.movers) {
      const canvas = makePlatformTexture(m.w, m.h, biome, 'metal', rng);
      const tex = this._track(toTexture(canvas));
      const mat = this._mat(tex, { alphaTest: 0.35 });
      const mesh = new THREE.Mesh(this._plane(m.w + (PAD * 2) / TILE, m.h + (PAD * 2) / TILE), mat);
      mesh.position.set(m.x + m.w / 2, m.y + m.h / 2, 0.1);
      mesh.renderOrder = 4;
      this.root.add(mesh);
      m.mesh = mesh;
      const gm = this._mat(glowTex(biome.accent), {
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        alphaTest: 0,
        opacity: 0.22,
      });
      const glow = new THREE.Mesh(this._plane(m.w * 1.3, 0.9), gm);
      glow.position.z = 0.05;
      this.root.add(glow);
      m.glow = glow;
    }

    /* ---------------- portões ---------------- */
    for (const g of level.gates) {
      const canvas = makeGateTexture(g.w, g.h, biome, 0);
      const tex = this._track(toTexture(canvas));
      g.mat = this._mat(tex, { alphaTest: 0.35 });
      const mesh = new THREE.Mesh(this._plane(g.w, g.h), g.mat);
      mesh.position.set(g.x + g.w / 2, g.y + g.h / 2, 0.2);
      mesh.renderOrder = 7;
      this.root.add(mesh);
      g.mesh = mesh;
      const gm = this._mat(glowTex(biome.accent), {
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        alphaTest: 0,
        opacity: 0.0,
      });
      const glow = new THREE.Mesh(this._plane(g.w * 3, g.h * 1.1), gm);
      glow.position.set(g.x + g.w / 2, g.y + g.h / 2, 0.1);
      this.root.add(glow);
      g.glowMesh = glow;
    }

    /* ---------------- manivelas ---------------- */
    const crankTextures = {
      idle: this._track(toTexture(makeCrankTexture(biome, false))),
      active: this._track(toTexture(makeCrankTexture(biome, true))),
    };
    for (const c of level.cranks) {
      c.idleTex = crankTextures.idle;
      c.activeTex = crankTextures.active;
      c.mat = this._mat(crankTextures.idle, { alphaTest: 0.3 });
      const meshes = [];
      const geo = this._plane(2.3, 2.3);
      for (let i = 0; i < 2; i++) {
        const mesh = new THREE.Mesh(geo, c.mat);
        mesh.position.set(c.x, c.y + 1.0, 0.3);
        mesh.renderOrder = 9;
        this.root.add(mesh);
        meshes.push(mesh);
      }
      // segunda cópia é o "eixo" atrás, mais escura
      meshes[1].scale.setScalar(0.45);
      meshes[1].position.z = 0.05;
      meshes[1].material = this._mat(crankTextures.idle, { alphaTest: 0.3, opacity: 0.6 });
      c.meshes = meshes;
      const gm = this._mat(glowTex(biome.accent), {
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        alphaTest: 0,
        opacity: 0,
      });
      const glow = new THREE.Mesh(this._plane(4.4, 4.4), gm);
      glow.position.set(c.x, c.y + 1.0, 0.1);
      this.root.add(glow);
      c.glow = glow;
      // base/pedestal
      const baseMat = this._mat(glowTex(biome.metal.light), {
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        alphaTest: 0,
        opacity: 0.2,
      });
      const base = new THREE.Mesh(this._plane(1.6, 0.4), baseMat);
      base.position.set(c.x, c.y + 0.05, 0.05);
      this.root.add(base);
    }

    /* ---------------- moedas ---------------- */
    this.coinFrames = makeCoinFrames(biome).map((c) => this._track(toTexture(c)));
    for (const coin of level.coins) {
      const mat = this._mat(this.coinFrames[0], { alphaTest: 0.35 });
      const mesh = new THREE.Mesh(this._plane(0.78, 0.78), mat);
      mesh.position.set(coin.x, coin.y, 0.35);
      mesh.renderOrder = 10;
      this.root.add(mesh);
      const gm = this._mat(glowTex('#ffd27a'), {
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        alphaTest: 0,
        opacity: 0.35,
      });
      const glow = new THREE.Mesh(this._plane(1.7, 1.7), gm);
      glow.position.set(coin.x, coin.y, 0.3);
      glow.renderOrder = 9;
      this.root.add(glow);
      coin.view = { mesh, mat, glow, gm };
    }

    /* ---------------- perigos ---------------- */
    for (const h of level.hazards) {
      if (h.kind === 'spike') {
        const canvas = makeSpikeTexture(h.w * TILE, biome, 1);
        const tex = this._track(toTexture(canvas));
        h.mat = this._mat(tex, { alphaTest: 0.3 });
        const mesh = new THREE.Mesh(this._plane(h.w, h.h + 0.25), h.mat);
        mesh.position.set(h.x + h.w / 2, h.y + (h.h + 0.25) / 2 - 0.05, 0.25);
        mesh.renderOrder = 8;
        this.root.add(mesh);
        h.mesh = mesh;
      } else if (h.kind === 'saw') {
        const r = Math.max(0.9, h.w / 2);
        const canvas = makeSawTexture(Math.round(r * TILE), biome);
        const tex = this._track(toTexture(canvas));
        h.mat = this._mat(tex, { alphaTest: 0.25 });
        const mesh = new THREE.Mesh(this._plane(r * 2, r * 2), h.mat);
        mesh.position.set(h.x + r, h.y + r, 0.3);
        mesh.renderOrder = 12;
        this.root.add(mesh);
        h.mesh = mesh;
        h.spin = h.spin || 3;
        h.r = r;
        // trilho
        const railMat = this._mat(glowTex(biome.metal.light), {
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          alphaTest: 0,
          opacity: 0.18,
        });
        const railH = Math.abs((h.rail?.y1 ?? 0) - (h.rail?.y0 ?? 0)) || 1;
        const rail = new THREE.Mesh(this._plane(0.2, railH + r * 2), railMat);
        rail.position.set(h.x + r, h.y + r, 0.05);
        this.root.add(rail);
        h.railMesh = rail;
      }
    }

    /* ---------------- vinhas ---------------- */
    for (const v of level.vines) {
      const canvas = makeVineTexture(v.w * 2, v.h, biome);
      const tex = this._track(toTexture(canvas));
      const mat = this._mat(tex, { alphaTest: 0.35 });
      const mesh = new THREE.Mesh(this._plane(v.w * 2, v.h), mat);
      mesh.position.set(v.x + v.w / 2, v.y + v.h / 2, 0.25);
      mesh.renderOrder = 6;
      this.root.add(mesh);
      v.mesh = mesh;
    }

    /* ---------------- decoração ---------------- */
    for (const d of level.decor) {
      const art = makeDecor(d.kind, biome);
      const tex = this._track(toTexture(art.canvas));
      const mat = this._mat(tex, { alphaTest: 0.35, opacity: d.kind === 'crystal' ? 0.95 : 1 });
      const mesh = new THREE.Mesh(this._plane(art.w, art.h), mat);
      mesh.position.set(d.x, d.y + art.h / 2 - 0.05, 0.05);
      mesh.renderOrder = 5;
      this.root.add(mesh);
      d.view = { mesh, mat, baseX: d.x, phase: (d.seed || 0) * 6.28 };
      if (d.kind === 'lantern' || d.kind === 'crystal') {
        const gm = this._mat(glowTex(d.kind === 'lantern' ? biome.lantern : biome.accent2), {
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          alphaTest: 0,
          opacity: 0.4,
        });
        const glow = new THREE.Mesh(this._plane(2.6, 2.6), gm);
        glow.position.set(d.x + (d.kind === 'lantern' ? 0.35 : 0), d.y + art.h * 0.78, 0.02);
        glow.renderOrder = 4;
        this.root.add(glow);
        d.view.glow = glow;
        d.view.glowMat = gm;
      }
    }

    /* ---------------- inimigos ---------------- */
    for (const e of level.enemies) {
      this._makeEnemyView(e, biome, rng);
    }

    /* ---------------- portal ---------------- */
    const ex = level.exit;
    const portalCanvas = makePortal(biome, 0);
    const portalTex = this._track(toTexture(portalCanvas));
    ex.mat = this._mat(portalTex, { alphaTest: 0.3 });
    const portal = new THREE.Mesh(this._plane(ex.w, ex.h), ex.mat);
    portal.position.set(ex.x + ex.w / 2, ex.y + ex.h / 2, 0.3);
    portal.renderOrder = 10;
    this.root.add(portal);
    ex.mesh = portal;
    const exGlowMat = this._mat(glowTex(biome.accent2), {
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      alphaTest: 0,
      opacity: 0.2,
    });
    const exGlow = new THREE.Mesh(this._plane(ex.w * 3, ex.h * 2), exGlowMat);
    exGlow.position.set(ex.x + ex.w / 2, ex.y + ex.h * 0.5, 0.1);
    exGlow.renderOrder = 8;
    this.root.add(exGlow);
    ex.glow = exGlow;
    ex.glowMat = exGlowMat;

    /* ---------------- chefe ---------------- */
    if (level.boss) {
      const b = level.boss;
      b.frames = [this._track(toTexture(makeBoss(biome, 0))), this._track(toTexture(makeBoss(biome, 2)))];
      b.mat = this._mat(b.frames[0], { alphaTest: 0.3 });
      b.mesh = new THREE.Mesh(this._plane(b.w, b.h), b.mat);
      b.mesh.position.set(b.x, b.y, 0.45);
      b.mesh.renderOrder = 14;
      this.root.add(b.mesh);
      const gm = this._mat(glowTex(biome.accent), {
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        alphaTest: 0,
        opacity: 0.3,
      });
      b.glowMesh = new THREE.Mesh(this._plane(b.w * 3.4, b.h * 3.4), gm);
      b.glowMesh.position.set(b.x, b.y, 0.1);
      this.root.add(b.glowMesh);
    }

    // limites para a câmera
    let minY = Infinity;
    let maxY = -Infinity;
    for (const s of level.solids) {
      if (s.tag !== 'ground' && s.tag !== 'platform') continue;
      minY = Math.min(minY, s.y);
      maxY = Math.max(maxY, s.y + s.h);
    }
    level.bounds = { minY: minY + 1.5, maxY: Math.max(maxY, 4) + 3 };
  }

  _makeEnemyView(e, biome, rng) {
    if (e.view) return;
    let tex;
    let size = 1.6;
    if (e.type === 'block') {
      tex = this._track(toTexture(makeLivingBlock(biome, 0)));
      size = 1.75;
    } else if (e.type === 'flyer') {
      tex = this._track(toTexture(makeFlyer(biome, 0)));
      size = 1.5;
    } else {
      tex = this._track(toTexture(makeFlyer(biome, 1)));
      size = 1.05;
    }
    const mat = this._mat(tex, { alphaTest: 0.25 });
    const mesh = new THREE.Mesh(this._plane(size, size), mat);
    mesh.position.set(e.x, e.y, 0.4);
    mesh.renderOrder = 13;
    this.root.add(mesh);
    e.view = { mesh, mat, size };
  }

  /* ------------------------------ animação ------------------------------ */
  update(dt, ctx) {
    const level = this.level;
    if (!level) return;
    this.time += dt;
    const t = this.time;
    const biome = this.biome;

    // plataformas móveis
    for (const m of level.movers) {
      const oldX = m.x;
      const oldY = m.y;
      if (m.isBridge) {
        m.t += ((m.active ? 1 : 0) - m.t) * Math.min(1, dt * 2.4);
        m.x = m.ax + (m.bx - m.ax) * m.t;
        m.y = m.ay + (m.by - m.ay) * m.t;
      } else {
        const p = 0.5 - 0.5 * Math.cos((t * m.speed + m.phase) * Math.PI * 2);
        m.x = m.ax + (m.bx - m.ax) * p;
        m.y = m.ay + (m.by - m.ay) * p;
      }
      m.dx = m.x - oldX;
      m.dy = m.y - oldY;
      m.solid.x = m.x;
      m.solid.y = m.y;
      if (m.mesh) {
        m.mesh.position.set(m.x + m.w / 2, m.y + m.h / 2, 0.1);
        m.glow.position.set(m.x + m.w / 2, m.y + m.h + 0.15, 0.05);
        m.glow.material.opacity = 0.18 + Math.sin(t * 3 + m.phase) * 0.06;
      }
    }

    // portões
    for (const g of level.gates) {
      if (g.opening) g.open = Math.min(1, g.open + dt * 0.85);
      const yy = g.y + g.open * (g.h + 0.06);
      g.solid.y = yy;
      if (g.mesh) {
        g.mesh.position.y = yy + g.h / 2;
        g.mat.opacity = 1 - g.open * 0.35;
        g.glowMesh.position.y = yy + g.h / 2;
        g.glowMesh.material.opacity = g.opening || g.open > 0 ? 0.2 + g.open * 0.25 : 0.06;
      }
    }

    // manivelas
    for (const c of level.cranks) {
      // giro limitado: carga (hold) vai até 540°, e o giro final trava no alvo
      const wantAngle = c.active ? c.target : (c.progress || 0) * Math.PI * 3;
      const speed = wantAngle > c.angle ? 6.5 : 3.5;
      c.angle += (wantAngle - c.angle) * Math.min(1, dt * speed);
      c.pulse += dt;
      for (const mesh of c.meshes) mesh.rotation.z = c.angle;
      if (c.active) {
        c.glow.material.opacity = 0.18 + Math.sin(c.pulse * 3) * 0.08;
        c.glow.material.opacity *= c.lit ?? 1;
      } else {
        c.glow.material.opacity *= 0.5;
      }
      const want = c.active ? c.activeTex : c.idleTex;
      for (const mesh of c.meshes) {
        if (want && mesh.material.map !== want) {
          mesh.material.map = want;
          mesh.material.needsUpdate = true;
        }
      }
    }

    // moedas
    for (const coin of level.coins) {
      const v = coin.view;
      if (!v) continue;
      if (coin.taken) {
        v.mesh.visible = false;
        v.glow.visible = false;
        continue;
      }
      const bob = Math.sin(t * 2.2 + coin.phase) * 0.12;
      v.mesh.position.set(coin.x, coin.y + bob, 0.35);
      v.glow.position.set(coin.x, coin.y + bob, 0.3);
      const frame = Math.floor((t * 6 + coin.phase) % this.coinFrames.length);
      const tex = this.coinFrames[frame];
      if (v.mat.map !== tex) {
        v.mat.map = tex;
        v.mat.needsUpdate = true;
      }
      v.gm.opacity = 0.22 + Math.sin(t * 4 + coin.phase) * 0.1;
      v.glow.scale.setScalar(1 + Math.sin(t * 3 + coin.phase) * 0.08);
    }

    // caixotes
    for (const c of level.crates) {
      if (!c.view) continue;
      if (c.broken) {
        c.view.mesh.visible = false;
        continue;
      }
      c.shake = Math.max(0, (c.shake || 0) - dt * 4);
      const s = 1 + Math.sin(t * 2) * 0.01 + c.shake * 0.08;
      c.view.mesh.scale.set(s, 2 - s, 1);
      c.view.mesh.position.x = c.x + c.w / 2 + Math.sin(t * 40) * c.shake * 0.06;
    }

    // perigos
    for (const h of level.hazards) {
      if (h.kind === 'saw') {
        if (h.mesh) {
          h.mesh.rotation.z += dt * h.spin;
          if (h.rail) {
            const p = 0.5 - 0.5 * Math.cos((t * 0.9 + (h.t || 0)) * 1.6);
            const x0 = h.rail.x;
            const y0 = h.rail.y0;
            const x1 = h.rail.x;
            const y1 = h.rail.y1;
            // trilho vertical por padrão
            h.x = x0 + (x1 - x0) * p;
            h.y = y0 + (y1 - y0) * p;
            h.mesh.position.set(h.x + h.r, h.y + h.r, 0.3);
            if (h.railMesh) h.railMesh.position.set(h.x + h.r, (y0 + y1) / 2 + h.r, 0.05);
          }
        }
      } else if (h.kind === 'spike') {
        if (h.mesh) {
          const target = h.active ? 0 : -1.1;
          h.mesh.position.y += (h.y + (h.h + 0.25) / 2 - 0.05 + target - h.mesh.position.y) * Math.min(1, dt * 6);
          h.mesh.visible = h.active || h.mesh.position.y > h.y - 1.2;
        }
      }
    }

    // vinhas
    for (const v of level.vines) {
      if (!v.mesh) continue;
      v.mesh.rotation.z = Math.sin(t * 1.3 + v.x) * 0.02;
    }

    // decoração
    for (const d of level.decor) {
      if (!d.view) continue;
      const sway = Math.sin(t * 1.1 + d.view.phase) * 0.02;
      d.view.mesh.rotation.z = d.kind === 'torii' ? 0 : sway;
      if (d.view.glow) {
        d.view.glowMat.opacity = 0.3 + Math.sin(t * 2.4 + d.view.phase) * 0.12;
        d.view.glow.scale.setScalar(1 + Math.sin(t * 1.7 + d.view.phase) * 0.1);
      }
    }

    // inimigos
    for (const e of level.enemies) {
      if (!e.view) this._makeEnemyView(e, biome, null);
      const v = e.view;
      if (!v) continue;
      if (e.dead) {
        const d = Math.min(1, (e.deathT || 0) / 0.35);
        v.mesh.scale.setScalar(Math.max(0.01, 1 - d));
        v.mesh.rotation.z = d * 1.6;
        v.mat.opacity = 1 - d;
        if (d >= 1) v.mesh.visible = false;
        continue;
      }
      const bob = e.type === 'block' ? 0 : Math.sin(t * 4 + e.t) * 0.06;
      v.mesh.position.set(e.x, e.y + bob, 0.4);
      v.mesh.rotation.z =
        e.type === 'spike' ? e.t * 4 : e.type === 'block' ? e.lean || 0 : Math.sin(t * 3 + e.t) * 0.06;
      if (e.type === 'block') {
        const sx = 1 + Math.sin(t * 6 + e.t) * 0.03;
        v.mesh.scale.set(sx, 2 - sx, 1);
        v.mesh.position.y += 0.72;
      }
      if (e.hurt > 0) {
        v.mat.color.setRGB(2.4, 2.4, 2.4);
      } else if (e.state === 'wind') {
        // telegrafia: pisca quente antes de investir
        const f = 0.55 + Math.abs(Math.sin(t * 26)) * 0.85;
        v.mat.color.setRGB(1 + f, 0.85 + f * 0.35, 0.8);
        v.mesh.scale.x *= 1 + Math.sin(t * 40) * 0.06;
      } else if (e.state === 'dash') {
        v.mat.color.setRGB(1.35, 1.15, 1.1);
      } else {
        v.mat.color.setRGB(1, 1, 1);
      }
    }

    // portal
    const ex = level.exit;
    if (ex.mesh) {
      ex.pulse += dt;
      const ready = ex.ready;
      ex.mesh.scale.set(1 + Math.sin(ex.pulse * 2) * 0.02, 1, 1);
      ex.mat.color.setRGB(ready ? 1.25 : 0.55, ready ? 1.25 : 0.55, ready ? 1.25 : 0.6);
      ex.glowMat.opacity = ready ? 0.35 + Math.sin(ex.pulse * 3) * 0.14 : 0.08;
      ex.glow.scale.setScalar(ready ? 1 + Math.sin(ex.pulse * 2.4) * 0.06 : 0.8);
      if (ready && Math.random() < dt * 14) {
        ctx.particles.burst('glow', ex.x + ex.w / 2 + (Math.random() - 0.5) * 1.6, ex.y + Math.random() * ex.h, 1, {
          color: biome.accent2,
          spread: 0.4,
          up: 1.4,
          life: 0.9,
          grav: -1.6,
          directionless: true,
        });
      }
    }

    // chefe
    const b = level.boss;
    if (b && b.mesh) {
      b.mesh.position.set(b.x, b.y, 0.45);
      b.mesh.scale.set(b.facing < 0 ? 1 : -1, 1, 1);
      b.mat.map = b.frames[b.stun > 0 ? 1 : 0];
      b.mat.color.setRGB(b.hurt > 0 ? 2.6 : 1, b.hurt > 0 ? 2.2 : 1, b.hurt > 0 ? 2.2 : 1);
      b.glowMesh.position.set(b.x, b.y, 0.1);
      b.glowMesh.material.opacity = b.stun > 0 ? 0.42 : 0.22 + Math.sin(t * 3) * 0.08;
      if (b.defeated) {
        b.mesh.visible = false;
        b.glowMesh.visible = false;
      }
    }
  }
}

/**
 * Textura da RAMPA: a cunha é desenhada de facto — só a metade triangular é
 * pintada (o resto fica transparente), com a aresta superior iluminada. É o que
 * faz a rampa ler-se como chão inclinado e não como um retângulo torto.
 */
function makeRampTexture(s, biome) {
  const W = Math.max(8, Math.round(s.w * TILE));
  const H = Math.max(8, Math.round(s.h * TILE));
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  const top = biome?.terrain?.top || '#4f9d67';
  const corpo = biome?.terrain?.body || biome?.terrain?.fill || '#2c5c42';
  const escuro = biome?.terrain?.deep || '#1d3d2d';
  // y do canvas cresce para baixo: a superfície da rampa vai de (0,H) a (W,0)
  // (dir=+1) ou de (0,0) a (W,H) (dir=-1)
  const dir = s.ramp || 1;
  const p0 = dir > 0 ? [0, H] : [0, 0];
  const p1 = dir > 0 ? [W, 0] : [W, H];
  const p2 = dir > 0 ? [W, H] : [0, H];
  g.beginPath();
  g.moveTo(p0[0], p0[1]);
  g.lineTo(p1[0], p1[1]);
  g.lineTo(p2[0], p2[1]);
  g.closePath();
  g.fillStyle = corpo;
  g.fill();
  g.save();
  g.clip();
  // corpo com manchas (mesma linguagem do terreno)
  g.fillStyle = escuro;
  for (let i = 0; i < W * H * 0.0025; i++) {
    const x = Math.random() * W;
    const y = Math.random() * H;
    g.fillRect(Math.floor(x), Math.floor(y), 3, 2);
  }
  // aresta de cima: duas tiras (relva/neve conforme o bioma)
  g.strokeStyle = top;
  g.lineWidth = Math.max(3, Math.round(TILE * 0.28));
  g.beginPath();
  g.moveTo(p0[0], p0[1]);
  g.lineTo(p1[0], p1[1]);
  g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.22)';
  g.lineWidth = Math.max(1, Math.round(TILE * 0.08));
  g.stroke();
  g.restore();
  return c;
}
