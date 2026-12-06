// Tile terrain renderer: builds merged 3D boxes with 2D canvas textures so the
// world reads as sprite art with real depth, lights and contact shadows.
import * as THREE from 'three';
import { TILE } from '../game/constants.js';
import { T } from '../game/world.js';

const texCache = new Map();

function makeCanvas(size = 128) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

function noiseFill(ctx, w, h, color, alpha = 0.06, density = 0.5, size = 2) {
  ctx.fillStyle = color;
  for (let i = 0; i < w * h * density * 0.02; i++) {
    ctx.globalAlpha = alpha * Math.random();
    ctx.fillRect(Math.random() * w, Math.random() * h, size, size);
  }
  ctx.globalAlpha = 1;
}

export function tileTexture(kind, variant = 0) {
  const key = `${kind}:${variant}`;
  if (texCache.has(key)) return texCache.get(key);
  const S = 128;
  const c = makeCanvas(S);
  const ctx = c.getContext('2d');
  const rnd = mulberry(1337 + variant * 977 + kind.length * 31);

  if (kind === 'stone') {
    const g = ctx.createLinearGradient(0, 0, 0, S);
    g.addColorStop(0, '#3d5375');
    g.addColorStop(0.5, '#2b3d5a');
    g.addColorStop(1, '#1c2a41');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);

    // panel plates like a vintage sci-fi floor
    ctx.strokeStyle = 'rgba(150,195,255,0.16)';
    ctx.lineWidth = 3;
    ctx.strokeRect(6, 6, S - 12, S - 12);
    ctx.strokeStyle = 'rgba(10,18,30,0.6)';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, S - 4, S - 4);

    // top rim highlight
    ctx.fillStyle = 'rgba(170,215,255,0.22)';
    ctx.fillRect(8, 8, S - 16, 6);

    // rivets
    for (const [x, y] of [[16, 16], [S - 16, 16], [16, S - 16], [S - 16, S - 16]]) {
      const rg = ctx.createRadialGradient(x - 1, y - 1, 0, x, y, 6);
      rg.addColorStop(0, 'rgba(200,230,255,0.5)');
      rg.addColorStop(1, 'rgba(30,45,70,0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill();
    }
    noiseFill(ctx, S, S, '#9fc3ff', 0.05, 1, 2);
    // cracks
    ctx.strokeStyle = 'rgba(10,16,26,0.45)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      let x = rnd() * S, y = rnd() * S;
      ctx.moveTo(x, y);
      for (let k = 0; k < 4; k++) {
        x += (rnd() - 0.5) * 34; y += (rnd() - 0.5) * 34;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  } else if (kind === 'metal') {
    const g = ctx.createLinearGradient(0, 0, S, S);
    g.addColorStop(0, '#6f7f96');
    g.addColorStop(0.5, '#4b5a70');
    g.addColorStop(1, '#33404f');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    // brushed lines
    ctx.globalAlpha = 0.12;
    for (let i = 0; i < S; i += 5) {
      ctx.strokeStyle = i % 10 ? '#c8d8f0' : '#1d2733';
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(S, i); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(15,22,32,0.75)';
    ctx.lineWidth = 5;
    ctx.strokeRect(4, 4, S - 8, S - 8);
    ctx.fillStyle = 'rgba(255,210,120,0.55)';
    ctx.fillRect(S - 34, 12, 22, 8);
    ctx.fillStyle = 'rgba(255,235,180,0.9)';
    ctx.fillRect(S - 32, 14, 8, 4);
  } else if (kind === 'spike') {
    ctx.clearRect(0, 0, S, S);
    const n = 4;
    for (let i = 0; i < n; i++) {
      const x0 = (i * S) / n;
      const g = ctx.createLinearGradient(x0, 0, x0 + S / n, 0);
      g.addColorStop(0, '#7d8899');
      g.addColorStop(0.45, '#e8eef7');
      g.addColorStop(0.55, '#aab6c6');
      g.addColorStop(1, '#4c5666');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x0 + 2, S);
      ctx.lineTo(x0 + S / n / 2, 8);
      ctx.lineTo(x0 + S / n - 2, S);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#2b3648';
    ctx.fillRect(0, S - 14, S, 14);
    ctx.fillStyle = 'rgba(255,93,115,0.35)';
    ctx.fillRect(0, S - 16, S, 4);
  } else if (kind === 'acid') {
    const g = ctx.createLinearGradient(0, 0, 0, S);
    g.addColorStop(0, '#0f2f22');
    g.addColorStop(0.35, '#1f8f56');
    g.addColorStop(0.75, '#3ef08a');
    g.addColorStop(1, '#9bffc4');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    ctx.strokeStyle = 'rgba(200,255,225,0.5)';
    ctx.lineWidth = 4;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      const y = 20 + i * 26 + rnd() * 8;
      for (let x = 0; x <= S; x += 8) ctx.lineTo(x, y + Math.sin(x * 0.09 + i) * 6);
      ctx.stroke();
    }
  } else if (kind === 'foam') {
    const g = ctx.createLinearGradient(0, 0, 0, S);
    g.addColorStop(0, '#0c3d55');
    g.addColorStop(0.4, '#1d7fa8');
    g.addColorStop(0.8, '#8fe9ff');
    g.addColorStop(1, '#e6fbff');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 26; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.1 + rnd() * 0.35})`;
      ctx.beginPath();
      ctx.arc(rnd() * S, rnd() * S, 2 + rnd() * 7, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'gate') {
    ctx.clearRect(0, 0, S, S);
    ctx.fillStyle = '#243349';
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 5; i++) {
      const g = ctx.createLinearGradient(i * 26, 0, i * 26 + 22, 0);
      g.addColorStop(0, '#5d738f');
      g.addColorStop(0.5, '#cfe0f5');
      g.addColorStop(1, '#2b394d');
      ctx.fillStyle = g;
      ctx.fillRect(6 + i * 24, 0, 16, S);
    }
    ctx.fillStyle = 'rgba(255,93,115,0.25)';
    ctx.fillRect(0, 0, S, 8);
    ctx.fillRect(0, S - 8, S, 8);
  } else if (kind === 'crate') {
    const g = ctx.createLinearGradient(0, 0, S, S);
    g.addColorStop(0, '#c98a4b');
    g.addColorStop(0.45, '#a2672f');
    g.addColorStop(1, '#7a4a20');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = 'rgba(255,230,190,0.18)';
    ctx.fillRect(0, 0, S, 10);
    ctx.strokeStyle = '#6b3f17';
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, S - 12, S - 12);
    ctx.beginPath();
    ctx.moveTo(8, 8); ctx.lineTo(S - 8, S - 8);
    ctx.moveTo(S - 8, 8); ctx.lineTo(8, S - 8);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,215,160,0.35)';
    ctx.lineWidth = 3;
    ctx.strokeRect(14, 14, S - 28, S - 28);
  } else if (kind === 'plate') {
    ctx.clearRect(0, 0, S, S);
    ctx.fillStyle = '#2c3a4e';
    roundRectPath(ctx, 6, 20, S - 12, S - 30, 10);
    ctx.fill();
    const g = ctx.createLinearGradient(0, 20, 0, S);
    g.addColorStop(0, '#7ff0c0');
    g.addColorStop(1, '#1f7a58');
    ctx.fillStyle = g;
    roundRectPath(ctx, 14, 30, S - 28, S - 44, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(220,255,240,0.8)';
    ctx.lineWidth = 3;
    roundRectPath(ctx, 14, 30, S - 28, S - 44, 8);
    ctx.stroke();
  } else if (kind === 'button') {
    ctx.clearRect(0, 0, S, S);
    ctx.fillStyle = '#3a2b2b';
    roundRectPath(ctx, 10, 40, S - 20, S - 50, 12);
    ctx.fill();
    const g = ctx.createRadialGradient(S / 2, 50, 4, S / 2, 60, 54);
    g.addColorStop(0, '#ffd7a0');
    g.addColorStop(0.6, '#ff9a3d');
    g.addColorStop(1, '#a4471a');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(S / 2, 52, 40, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,240,210,0.7)';
    ctx.lineWidth = 3;
    ctx.stroke();
  } else if (kind === 'checkpoint') {
    ctx.clearRect(0, 0, S, S);
    ctx.strokeStyle = '#9fb3cc';
    ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(S / 2, S); ctx.lineTo(S / 2, 20); ctx.stroke();
    ctx.fillStyle = '#2b3a4e';
    ctx.beginPath(); ctx.arc(S / 2, 22, 15, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.fillStyle = '#ff00ff';
    ctx.fillRect(0, 0, S, S);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  texCache.set(key, tex);
  return tex;
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function mulberry(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sideTexture(kind = 'stone', tint = '#22304a') {
  const key = `side:${kind}:${tint}`;
  if (texCache.has(key)) return texCache.get(key);
  const S = 64;
  const c = makeCanvas(S);
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, S);
  g.addColorStop(0, tint);
  g.addColorStop(1, '#0b1320');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  ctx.strokeStyle = 'rgba(150,190,240,0.18)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    const y = 8 + i * 16;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(S, y);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, tex);
  return tex;
}

/**
 * Build the tile visuals for a level.
 * Returns { group, lavaMeshes, foamMeshes, gateMeshes, update(dt, gateStates) }
 */
export function buildTerrain(level, world, scene, opts = {}) {
  const group = new THREE.Group();
  const depth = 0.85;
  const tiles = [];
  for (let ty = 0; ty < level.h; ty++) {
    for (let tx = 0; tx < level.w; tx++) {
      const ch = world.charAt(tx, ty);
      if (ch !== T.EMPTY) tiles.push({ tx, ty, ch });
    }
  }

  const geoms = [];
  const addBox = (tx, ty, ch, size = 1) => {
    const geo = new THREE.BoxGeometry(TILE * size, TILE * size, depth);
    const topTex = tileTexture(ch === T.STONE ? 'stone' : ch === T.METAL ? 'metal' : 'stone', (tx * 7 + ty * 3) % 3);
    const topMat = new THREE.MeshStandardMaterial({
      map: topTex, roughness: 0.72, metalness: ch === T.METAL ? 0.55 : 0.12,
    });
    const sideTex = sideTexture('stone');
    const sideMat = new THREE.MeshStandardMaterial({
      map: sideTex, roughness: 0.85, metalness: 0.15,
      color: ch === T.METAL ? '#8b98ab' : '#5a6c88',
    });
    const mats = [sideMat, sideMat, topMat, sideMat, sideMat, sideMat];
    const mesh = new THREE.Mesh(geo, mats);
    mesh.position.set(tx * TILE + TILE / 2, ty * TILE + TILE / 2, -depth / 2);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  for (const { tx, ty, ch } of tiles) {
    if (ch === T.STONE || ch === T.METAL) addBox(tx, ty, ch);
  }

  // spikes
  const spikeGeo = new THREE.PlaneGeometry(TILE, TILE);
  for (const { tx, ty, ch } of tiles) {
    if (ch !== T.SPIKE && ch !== T.SPIKE_DOWN) continue;
    const mat = new THREE.MeshStandardMaterial({
      map: tileTexture('spike'), transparent: true, alphaTest: 0.35,
      roughness: 0.5, metalness: 0.4, side: THREE.DoubleSide,
      color: 0xffffff, emissive: 0x330011, emissiveIntensity: 0.6,
    });
    const m = new THREE.Mesh(spikeGeo, mat);
    m.position.set(tx + 0.5, ty + 0.5, -0.02);
    if (ch === T.SPIKE_DOWN) {
      m.rotation.z = Math.PI;
      m.position.y = ty + 0.5;
    }
    m.castShadow = true;
    group.add(m);
  }

  // liquids (acid, foam) as animated planes
  const liquids = [];
  const liquidGeo = new THREE.PlaneGeometry(1, 1);
  for (const { tx, ty, ch } of tiles) {
    if (ch !== T.ACID && ch !== T.FOAM) continue;
    const tex = tileTexture(ch === T.ACID ? 'acid' : 'foam').clone();
    tex.needsUpdate = true;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    const mat = new THREE.MeshBasicMaterial({
      map: tex, transparent: true, opacity: 0.92,
    });
    const m = new THREE.Mesh(liquidGeo, mat);
    m.position.set(tx + 0.5, ty + 0.5, 0.16);
    m.scale.set(1.02, 1.02, 1);
    group.add(m);
    liquids.push({ mesh: m, tex, kind: ch, phase: (tx * 3 + ty * 7) * 0.33 });
    // glow under the liquid
    const gl = new THREE.PointLight(ch === T.ACID ? 0x3ef08a : 0x8fe9ff, 2.4, 4.2, 2);
    gl.position.set(tx + 0.5, ty + 0.8, 0.6);
    group.add(gl);
  }

  scene.add(group);

  return {
    group,
    liquids,
    update(t) {
      for (const l of liquids) {
        l.tex.offset.x = Math.sin(t * 0.35 + l.phase) * 0.08;
        l.tex.offset.y = (t * 0.12 + l.phase) % 1;
        l.mesh.scale.y = 1 + Math.sin(t * 2.2 + l.phase) * 0.03;
      }
    },
  };
}
