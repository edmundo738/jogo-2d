// Parallax backdrop: layered canvas silhouettes give the 2.5D world real depth
// even where the level itself is empty.
import * as THREE from 'three';

function layerTexture(w, h, kind, seed, accent = '#2a4b74') {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  let s = seed >>> 0 || 7;
  const rnd = () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
  ctx.clearRect(0, 0, w, h);

  if (kind === 'far') {
    // distant skyline of the facility
    for (let i = 0; i < 26; i++) {
      const x = rnd() * w;
      const bw = 40 + rnd() * 160;
      const bh = 60 + rnd() * h * 0.55;
      ctx.fillStyle = `rgba(30,55,92,${0.15 + rnd() * 0.14})`;
      ctx.fillRect(x, h - bh, bw, bh);
      // a few lit windows
      for (let k = 0; k < 6; k++) {
        if (rnd() > 0.55) continue;
        ctx.fillStyle = `rgba(120,200,255,${0.05 + rnd() * 0.12})`;
        ctx.fillRect(x + 8 + rnd() * (bw - 20), h - bh + 10 + rnd() * (bh - 20), 3, 5);
      }
    }
  } else if (kind === 'mid') {
    // big pipes and rings, semi transparent
    for (let i = 0; i < 10; i++) {
      const y = rnd() * h;
      const r = 40 + rnd() * 90;
      ctx.strokeStyle = `rgba(70,110,160,${0.10 + rnd() * 0.12})`;
      ctx.lineWidth = 10 + rnd() * 22;
      ctx.beginPath();
      ctx.arc(rnd() * w, y, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let i = 0; i < 7; i++) {
      const x = rnd() * w;
      ctx.strokeStyle = `rgba(80,130,190,${0.10 + rnd() * 0.1})`;
      ctx.lineWidth = 14 + rnd() * 26;
      ctx.beginPath();
      ctx.moveTo(x, -20);
      ctx.lineTo(x + (rnd() - 0.5) * 120, h + 20);
      ctx.stroke();
    }
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `rgba(140,200,255,${0.05 + rnd() * 0.1})`;
      ctx.beginPath();
      ctx.arc(rnd() * w, rnd() * h, 1 + rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // near silhouettes: cables and hanging machinery
    for (let i = 0; i < 8; i++) {
      const x = rnd() * w;
      ctx.strokeStyle = `rgba(14,28,48,${0.5 + rnd() * 0.3})`;
      ctx.lineWidth = 3 + rnd() * 5;
      ctx.beginPath();
      ctx.moveTo(x, -10);
      ctx.bezierCurveTo(x + 40, h * 0.3, x - 50, h * 0.6, x + 20, h + 10);
      ctx.stroke();
    }
    for (let i = 0; i < 6; i++) {
      const x = rnd() * w;
      const y = rnd() * h * 0.7;
      ctx.fillStyle = 'rgba(10,20,36,0.55)';
      ctx.fillRect(x, y, 30 + rnd() * 70, 18 + rnd() * 40);
      ctx.strokeStyle = 'rgba(120,190,255,0.10)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 4, y + 4, 22 + rnd() * 50, 10 + rnd() * 26);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export class Backdrop {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.position.z = -8;
    scene.add(this.group);

    this.layers = [
      { kind: 'far', z: -9, factor: 0.22, w: 2600, h: 1400, seed: 1337, opacity: 0.95 },
      { kind: 'mid', z: -5.5, factor: 0.42, w: 2200, h: 1200, seed: 4242, opacity: 0.8 },
      { kind: 'near', z: -2.6, factor: 0.66, w: 1900, h: 1000, seed: 99, opacity: 0.75 },
    ].map((cfg) => {
      const tex = layerTexture(cfg.w, cfg.h, cfg.kind, cfg.seed);
      const mat = new THREE.MeshBasicMaterial({
        map: tex, transparent: true, opacity: cfg.opacity, depthWrite: false,
        fog: false, side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      mesh.position.z = cfg.z;
      mesh.renderOrder = -10;
      this.group.add(mesh);

      // floating dust motes per layer
      const motes = new THREE.Group();
      const moteTex = (() => {
        const c = document.createElement('canvas');
        c.width = c.height = 32;
        const g = c.getContext('2d');
        const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
        grad.addColorStop(0, 'rgba(180,225,255,0.9)');
        grad.addColorStop(1, 'rgba(120,190,255,0)');
        g.fillStyle = grad;
        g.fillRect(0, 0, 32, 32);
        const t = new THREE.CanvasTexture(c);
        t.colorSpace = THREE.SRGBColorSpace;
        return t;
      })();
      for (let i = 0; i < 26; i++) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({
          map: moteTex, transparent: true, depthWrite: false,
          blending: THREE.AdditiveBlending, opacity: 0.18 + Math.random() * 0.3,
        }));
        sp.position.set((Math.random() - 0.5) * 3, (Math.random() - 0.5) * 2, cfg.z + 0.2);
        sp.scale.setScalar(0.06 + Math.random() * 0.14);
        sp.userData = {
          speed: 0.02 + Math.random() * 0.06,
          phase: Math.random() * 10,
          amp: 0.1 + Math.random() * 0.5,
        };
        motes.add(sp);
      }
      this.group.add(motes);
      return { ...cfg, mesh, motes, tex };
    });

    this.time = 0;
  }

  /** position layers relative to the camera for parallax */
  update(dt, camX, camY, halfW, halfH) {
    this.time += dt;
    for (const L of this.layers) {
      // the plane always covers the view, offset by a fraction of camera travel
      const coverW = halfW * 2.6;
      const coverH = halfH * 2.6;
      L.mesh.scale.set(coverW, coverH, 1);
      L.mesh.position.x = camX * L.factor;
      L.mesh.position.y = camY * L.factor * 0.8;
      L.tex.repeat.set(Math.max(1, coverW / L.w * 1.0), Math.max(1, coverH / L.h * 1.0));
      L.tex.offset.x = (L.mesh.position.x / coverW) * 0.9;
      L.tex.offset.y = (L.mesh.position.y / coverH) * 0.9;
      L.motes.position.set(camX * L.factor, camY * L.factor * 0.8, 0);
      for (const sp of L.motes.children) {
        const u = sp.userData;
        sp.position.y += u.speed * dt;
        if (sp.position.y > halfH * 1.4) sp.position.y = -halfH * 1.4;
        sp.position.x += Math.sin(this.time * 0.5 + u.phase) * u.amp * dt * 0.4;
        sp.material.opacity = 0.12 + Math.abs(Math.sin(this.time * 0.7 + u.phase)) * 0.32;
      }
    }
    this.group.position.z = -6;
  }
}
