// ARANHA-9 — main game orchestration: level lifecycle, player, entities,
// game feel, scoring and the frame loop.
import * as THREE from 'three';
import { Engine } from '../engine/engine.js';
import { audio } from '../audio/audio.js';
import { HUD } from '../ui/hud.js';
import { Input } from '../ui/input.js';
import { Feel } from './feel.js';
import { Particles } from '../render/particles.js';
import { PlayerView } from '../render/player.js';
import { buildTerrain } from '../render/tiles.js';
import { Backdrop } from '../render/backdrop.js';
import { sprite, textSprite } from '../render/textures.js';
import {
  Gem, Disc, KeyItem, Gate, Button, Plate, Crate, FoamJet, Stalker,
  Spring, Checkpoint, ExitPortal, buildDecor,
} from './entities.js';
import { LEVELS } from './levels.js';
import { makeLevelGrid, TileWorld, T } from './world.js';
import { makeBody, stepBody, unstick } from './physics.js';
import { PHYS, TILE, clamp, damp, formatTime } from './constants.js';

const SAVE_KEY = 'aranha9.save.v1';

const loadSave = () => {
  try {
    return JSON.parse(localStorage.getItem(SAVE_KEY)) || {};
  } catch { return {}; }
};
const writeSave = (data) => {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); } catch {}
};

export class Game {
  constructor() {
    this.canvas = document.getElementById('game');
    this.engine = new Engine(this.canvas);
    this.input = new Input();
    this.hud = new HUD();
    this.feel = new Feel();
    this.particles = new Particles(this.engine.scene);
    this.backdrop = new Backdrop(this.engine.scene);
    this.player = new PlayerView(this.engine.scene);

    this.state = 'title';
    this.levelIndex = 0;
    this.time = 0;
    this.levelTime = 0;
    this.totalTime = 0;
    this.totalDeaths = 0;
    this.deaths = 0;
    this.runGems = 0;
    this.runDiscs = 0;
    this.bestDiscs = 0;
    this.levelStart = 0;
    this.lastFrame = performance.now();
    this.accum = 0;
    this.camLook = 0;
    this.checkpoint = null;
    this.checkpointSpawn = null;
    this.muted = false;
    this.stepSoundTimer = 0;
    this.gemComboT = 0;
    this.gemCombo = 0;
    this.shakeCooldown = 0;
    this.pausedFrom = 'play';
    this.introT = 0;
    this.deathT = 0;
    this.winT = 0;
    this.transition = 0;
    this.idleT = 0;
    this.comboText = [];
    this.levelStats = null;
    this.transitionTo = null;
    this.slowmoOnLand = 0;

    const save = loadSave();
    this.save = save;

    this.setupLightsHooks();
    this.bindGlobalEvents();
    this.hud.showTitle(
      () => this.startRun(Math.max(0, Math.min(4, (save.levels ?? 0)))),
      save,
      (i) => this.startRun(i)
    );

    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  setupLightsHooks() {
    audio.init();
    this.engine.resize();
  }

  bindGlobalEvents() {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'play' && !this.overTransition) this.pause();
    });
    this.canvas.addEventListener('pointerdown', () => {
      audio.init();
      audio.resume();
    });
  }

  /* ------------------------------------------------------------- levels */
  loadLevel(index, { keepStats = false } = {}) {
    const L = LEVELS[index];
    this.levelIndex = index;
    this.level = L;
    this.disposeLevel();

    this.levelGroup = new THREE.Group();
    this.engine.scene.add(this.levelGroup);

    const { grid, w, h } = makeLevelGrid(L);
    this.grid = grid;
    this.world = new TileWorld(grid, w, h);
    this.levelW = w;
    this.levelH = h;

    this.engine.setLevelTint(L.accent ?? 0xffffff, 0x0a1322);
    this.terrain = buildTerrain(L, this.world, this.levelGroup);
    buildDecor(L, this.levelGroup);

    // lamps
    this.lamps = [];
    for (const spec of L.lamps || []) {
      const light = new THREE.PointLight(spec.color, spec.intensity, 12, 2);
      light.position.set(spec.x, spec.y, 1.2);
      this.levelGroup.add(light);
      const bulb = new THREE.Sprite(new THREE.SpriteMaterial({
        map: sprite('glow'), color: spec.color,
        transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      bulb.scale.setScalar(1.6);
      bulb.position.copy(light.position);
      this.levelGroup.add(bulb);
      this.lamps.push({ light, bulb, base: spec.intensity, t: Math.random() * 6 });
    }

    // ambient dust in front of the play plane (sells the 2.5D depth)
    this.dust = [];
    {
      const dustTex = sprite('glow');
      for (let i = 0; i < 34; i++) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({
          map: dustTex, transparent: true, depthWrite: false,
          blending: THREE.AdditiveBlending, color: 0x9fe8ff,
        }));
        const d = {
          sp,
          x: Math.random() * w,
          y: Math.random() * h,
          vx: (Math.random() - 0.5) * 0.22,
          vy: 0.06 + Math.random() * 0.2,
          z: 0.6 + Math.random() * 2.4,
          size: 0.03 + Math.random() * 0.11,
          phase: Math.random() * 10,
        };
        sp.position.set(d.x, d.y, d.z);
        sp.scale.setScalar(d.size);
        sp.material.opacity = 0.12 + Math.random() * 0.25;
        this.levelGroup.add(sp);
        this.dust.push(d);
      }
    }

    // fog vignette per level
    this.levelGroup.add(new THREE.AmbientLight(0x2b3a5c, 0.4));

    // entities
    this.gems = (L.gems || []).map((s) => new Gem(s, this.levelGroup));
    this.discs = (L.discs || []).map((s) => new Disc(s, this.levelGroup));
    this.keys = (L.keys || []).map((s) => new KeyItem(s, this.levelGroup));
    this.gates = (L.gates || []).map((s) => new Gate(s, this.levelGroup));
    this.buttons = (L.buttons || []).map((s) => new Button(s, this.levelGroup));
    this.plates = (L.plates || []).map((s) => new Plate(s, this.levelGroup));
    this.crates = (L.crates || []).map((s) => new Crate(s, this.levelGroup));
    this.foamJets = (L.foamJets || []).map((s) => new FoamJet(s, this.levelGroup));
    this.stalkers = (L.stalkers || []).map((s) => new Stalker(s, this.levelGroup));
    this.springs = (L.springs || []).map((s) => new Spring(s, this.levelGroup));
    this.checkpoints = (L.checkpoints || []).map((s) => new Checkpoint(s, this.levelGroup));
    this.portal = new ExitPortal(L.exit, this.levelGroup, L.accent);

    // solid gate cells feed back into the physics world
    this.world.closedGateAt = (tx, ty) => {
      for (const g of this.gates) {
        if (!g.isBlocking()) continue;
        if (tx >= g.x && tx < g.x + g.w && ty >= g.y && ty < g.y + g.h) return true;
      }
      return false;
    };

    // player
    this.player.setWorld(this.world);
    this.body = makeBody(L.spawn.x, L.spawn.y);
    this.checkpoint = { x: L.spawn.x, y: L.spawn.y };
    this.openGroups = new Set();
    this.checkpointSpawn = { x: L.spawn.x, y: L.spawn.y };
    this.checkpointIndex = -1;
    this.gemCount = 0;
    this.discCount = 0;
    this.keyCount = 0;
    this.levelTime = 0;
    this.gemCombo = 0;
    this.gemComboT = 0;
    this.maxCombo = 0;
    this.deaths = 0;
    this.introT = 1.15;
    this.diveT = 0.55;
    this.deathT = 0;

    this.player.reset(this.body);
    this.hud.setLevel(index, L, this.gems.length, this.discs.length, this.keys.length);
    this.hud.updateStats({
      gems: 0, gemTotal: this.gems.length,
      discs: 0, discTotal: this.discs.length,
      keys: 0, keyTotal: this.keys.length,
      time: 0,
    });
    this.engine.camBase.x = L.spawn.x - 6;
    this.engine.camBase.y = L.spawn.y + 1.6;
    this.engine.updateCamera(0.016, { x: L.spawn.x, y: L.spawn.y }, { w, h }, { snap: true });
    this.spawnFlash();
    if (!keepStats) {
      this.levelStats = { index, gems: 0, gemTotal: this.gems.length, discs: 0, discTotal: this.discs.length };
    }
    this.state = 'play';
    this.hud.show();
  }

  lerp(a, b, t) { return a + (b - a) * t; }

  disposeLevel() {
    if (this.levelGroup) {
      this.levelGroup.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) {
            if (m.map && m.map.dispose && !m.map.__shared) m.map.dispose?.();
            m.dispose?.();
          }
        }
      });
      this.engine.scene.remove(this.levelGroup);
    }
    this.particles.clear();
    this.gates = []; this.buttons = []; this.plates = []; this.crates = [];
    this.foamJets = []; this.stalkers = []; this.springs = []; this.checkpoints = [];
    this.gems = []; this.discs = []; this.keys = []; this.lamps = [];
    this.portal = null;
    this.levelGroup = null;
  }

  startRun(index) {
    this.hud.clearOverlay();
    this.totalTime = 0;
    this.runGems = 0;
    this.runDiscs = 0;
    this.totalDeaths = 0;
    audio.init();
    audio.resume();
    audio.stopMusic();
    audio.startMusic();
    this.loadLevel(index);
  }

  /* ------------------------------------------------------------- flow */
  pause() {
    if (this.state !== 'play') return;
    this.state = 'paused';
    this.hud.showPause({
      onResume: () => this.resume(),
      onRestart: () => this.restartLevel(),
      onMenu: () => this.toMenu(),
    });
  }

  resume() {
    this.hud.clearOverlay();
    this.state = 'play';
    this.lastFrame = performance.now();
  }

  restartLevel() {
    this.hud.clearOverlay();
    this.loadLevel(this.levelIndex);
  }

  toMenu() {
    this.state = 'title';
    this.hud.clearOverlay();
    this.disposeLevel();
    this.hud.hide();
    const sv = loadSave();
    this.hud.showTitle(
      () => this.startRun(Math.max(0, Math.min(4, sv.levels ?? 0))),
      sv,
      (i) => this.startRun(i)
    );
    audio.startMusic();
  }

  nextLevel() {
    this.hud.clearOverlay();
    if (this.levelIndex + 1 >= LEVELS.length) {
      this.showWin();
      return;
    }
    this.loadLevel(this.levelIndex + 1);
  }

  showWin() {
    const save = loadSave();
    const data = {
      discs: Math.max(save.discs ?? 0, this.runDiscs),
      gems: this.runGems,
      time: this.totalTime,
      deaths: this.totalDeaths,
    };
    writeSave({ ...save, ...data, levels: 5, completed: true });
    this.state = 'win';
    audio.stopMusic();
    this.hud.showWin(data, { onMenu: () => this.toMenu() });
  }

  /** Gates still shut that matter for the exit route (keys are consumed, timers are on). */
  lockedGateCount() {
    return this.gates.filter((g) => !this.openGroups.has(g.group) && g.isBlocking()).length;
  }

  completeLevel() {
    if (this.state !== 'play') return;
    this.state = 'complete';
    this.totalTime += this.levelTime;
    this.runGems += this.gemCount;
    this.runDiscs += this.discCount;
    const perfect = this.gemCount === this.gems.length && this.discCount === this.discs.length;
    const timeBonus = Math.max(0, 400 - Math.floor(this.levelTime * 12));
    const comboBonus = this.maxCombo >= 4 ? (this.maxCombo - 3) * 50 : 0;
    const cleanBonus = this.deaths === 0 ? 350 : 0;
    const score = this.gemCount * 100 + this.discCount * 250 + comboBonus + cleanBonus +
      (perfect ? 600 : 0) + timeBonus;
    const save = loadSave();
    writeSave({
      ...save,
      levels: Math.max(save.levels ?? 0, this.levelIndex + 1),
      discs: Math.max(save.discs ?? 0, this.runDiscs),
      gems: Math.max(save.gems ?? 0, this.runGems),
    });

    // celebration
    this.feel.slow(0.25, 0.7);
    this.feel.screenFlash('#d9fff0', 0.6);
    this.engine.shake(0.6);
    audio.levelComplete();
    for (let i = 0; i < 40; i++) {
      this.particles.spawn({
        x: this.portal.x, y: this.portal.y + 1,
        z: 0.6,
        vx: (Math.random() - 0.5) * 9,
        vy: 3 + Math.random() * 8,
        vz: (Math.random() - 0.5) * 3,
        life: 1.1 + Math.random(),
        size: 0.2 + Math.random() * 0.2,
        tex: ['confetti', 'spark', 'glowCyan'][i % 3],
        color: [0x67ffb0, 0x6ff2ff, 0xffd166, 0xffffff][i % 4],
        gravity: 12,
        drag: 0.6,
        additive: i % 2 === 0,
      });
    }

    this.diveT = 0.6;
    setTimeout(() => {
      this.hud.showLevelComplete(
        {
          index: this.levelIndex, gems: this.gemCount, gemTotal: this.gems.length,
          discs: this.discCount, discTotal: this.discs.length,
          time: this.levelTime, score, combo: this.maxCombo, deaths: this.deaths,
        },
        {
          onNext: () => this.nextLevel(),
          onRestart: () => this.restartLevel(),
          onMenu: () => this.toMenu(),
          isLast: this.levelIndex + 1 >= LEVELS.length,
        }
      );
    }, 900);
  }

  die(reason = 'hazard') {
    if (this.state !== 'play' || this.deathT > 0) return;
    this.deathT = 0.9;
    this.state = 'dead';
    this.deaths++;
    this.totalDeaths++;
    this.feel.stop(0.09);
    this.feel.screenFlash('#ff3355', 0.45, 220);
    this.engine.shake(1.15);
    audio.death();
    this.player.playDeath();
    const b = this.body;
    this.particles.burst(b.x, b.y, 0.3, 28, {
      speed: 7, life: 0.8, size: 0.28, color: [0xffd166, 0xff8a3d, 0x6ff2ff, 0xffffff],
      tex: 'spark', gravity: 10, drag: 1.2,
    });
    this.particles.burst(b.x, b.y, 0.3, 10, {
      speed: 2.5, life: 1.1, size: 0.7, tex: 'smoke', color: 0x8a9bb5,
      gravity: -1, drag: 2, additive: false, endSize: 1.6,
    });
    this.engine.kickFov(1.2);
    if (reason === 'fall') audio.noise?.({ dur: 0.4, gain: 0.1 });
  }

  respawn() {
    const cp = this.checkpointSpawn;
    this.body = makeBody(cp.x, cp.y);
    unstick(this.body, this.world);
    this.player.reset(this.body);
    this.state = 'play';
    this.deathT = 0;
    this.engine.camBase.x = cp.x;
    this.engine.camBase.y = cp.y + 1;
    this.feel.screenFlash('#6ff2ff', 0.28, 260);
    this.engine.shake(0.4);
    audio.portal();
    for (let i = 0; i < 16; i++) {
      this.particles.spawn({
        x: cp.x + (Math.random() - 0.5) * 0.8,
        y: cp.y + Math.random() * 1.2,
        z: 0.3,
        vx: (Math.random() - 0.5) * 2, vy: -Math.random() * 2.4,
        life: 0.5, size: 0.24, tex: 'spark', color: 0x6ff2ff, drag: 2,
      });
    }
    this.hud.showHint('recomeço registrado · o ninho não espera', 2.2);
  }

  spawnFlash() {
    this.feel.screenFlash('#6ff2ff', 0.35, 300);
    for (let i = 0; i < 22; i++) {
      this.particles.spawn({
        x: this.body.x + (Math.random() - 0.5) * 1.2,
        y: this.body.y + Math.random() * 1.2,
        z: 0.3,
        vx: (Math.random() - 0.5) * 3, vy: (Math.random() - 0.2) * 3,
        life: 0.55, size: 0.28, tex: 'spark', color: 0x6ff2ff, drag: 2,
      });
    }
  }

  /* ------------------------------------------------------------- crates */
  /**
   * Box-vs-tile collision for crates. Returns which axes hit.
   * Uses the same tile rules as the player so pushing feels consistent.
   */
  crateSweep(c, dx, dy) {
    const hw = c.w / 2, hh = c.h / 2;
    const solid = (x, y) => this.world.isSolidWorld(x, y);
    let hitX = 0, hitY = 0;

    if (dx !== 0) {
      const nx = c.x + dx;
      const probeY0 = c.y - hh + 0.02;
      const probeY1 = c.y + hh - 0.02;
      const leading = dx > 0 ? nx + hw : nx - hw;
      const blocked =
        solid(leading, probeY0) || solid(leading, probeY1) || solid(leading, c.y);
      if (blocked) {
        hitX = Math.sign(dx);
        c.x = dx > 0 ? Math.floor(leading) - hw - 0.001 : Math.floor(leading) + 1 + hw + 0.001;
      } else {
        c.x = nx;
      }
    }

    if (dy !== 0) {
      const ny = c.y + dy;
      const probeX0 = c.x - hw + 0.02;
      const probeX1 = c.x + hw - 0.02;
      const leading = dy > 0 ? ny + hh : ny - hh;
      const blocked =
        solid(probeX0, leading) || solid(probeX1, leading) || solid(c.x, leading);
      if (blocked) {
        hitY = Math.sign(dy);
        if (dy < 0) c.y = Math.floor(leading) + 1 + hh + 0.001;
        else c.y = Math.floor(leading) - hh - 0.001;
      } else {
        c.y = ny;
      }
    }
    return { hitX, hitY };
  }

  crateOverlaps(ax, ay, ahw, ahh, c) {
    return Math.abs(ax - c.x) < ahw + c.w / 2 - 0.02 &&
      Math.abs(ay - c.y) < ahh + c.h / 2 - 0.02;
  }

  updateCrates(dt) {
    const b = this.body;

    for (const c of this.crates) {
      const hw = c.w / 2, hh = c.h / 2;

      // --- player pushes the crate horizontally
      if (this.state === 'play' && Math.abs(b.vy) < 6) {
        const vertOverlap = Math.abs(b.y - c.y) < b.halfH + hh - 0.04;
        const near = Math.abs(b.x - c.x) < hw + b.halfW + 0.12;
        if (vertOverlap && near) {
          const dir = Math.sign(b.x - c.x) || Math.sign(b.vx);
          const pressingIn = dir !== 0 && Math.sign(b.vx) === -dir && Math.abs(b.vx) > 0.4;
          if (pressingIn) {
            const step = Math.max(Math.abs(b.vx) * 0.9, 1.4) * dt;
            const before = c.x;
            const r = this.crateSweep(c, -dir * step, 0);
            if (r.hitX === 0) {
              c.pushT = 0.14;
              // keep the player out of the crate face
              b.x = c.x + dir * (hw + b.halfW + 0.002);
              if (Math.random() < 0.14) {
                audio.cratePush();
                this.particles.burst(
                  c.x + dir * hw, c.y - hh * 0.4, 0.1, 2, {
                    speed: 0.9, life: 0.35, size: 0.13, tex: 'smoke',
                    color: 0xbfae95, additive: false, gravity: 1.4, drag: 3,
                  });
              }
            } else {
              // blocked: stop the player against it
              b.x = c.x + dir * (hw + b.halfW + 0.002);
              b.vx = 0;
            }
          }
        }
      }

      // --- gravity
      c.vy = Math.max(c.vy - PHYS.gravity * dt, -PHYS.maxFall);
      const wasAir = !c.grounded;
      const r2 = this.crateSweep(c, 0, c.vy * dt);
      if (r2.hitY < 0) {
        if (c.vy < -5 && wasAir) {
          audio.land(6);
          this.engine.shake(0.08);
          this.particles.burst(c.x, c.y - hh, 0.1, 7, {
            speed: 2.2, life: 0.4, size: 0.22, tex: 'smoke', color: 0xc9d6e8,
            additive: false, gravity: 2, drag: 2.4, angle: -Math.PI / 2, spread: 2.4, flatY: true,
          });
        }
        c.grounded = true;
        c.vy = 0;
      } else if (r2.hitY > 0) {
        c.vy = 0;
      } else {
        c.grounded = false;
      }

      // --- the player can stand on a crate
      if (this.crateOverlaps(b.x, b.y, b.halfW, b.halfH, c)) {
        const fromAbove = b.y > c.y + hh * 0.2;
        if (fromAbove) {
          b.y = c.y + hh + b.halfH + 0.002;
          if (b.vy < 0) {
            this.handleBodyEvents({ landed: true, landedV: -b.vy * 0.8 });
            b.vy = 0;
          }
          b.grounded = true;
          b.jumpsLeft = PHYS.maxJumps;
        }
      }

      c.pushT = Math.max(0, c.pushT - dt);
      c.mesh.position.set(c.x, c.y, c.pushT > 0 ? 0.07 : 0);
      c.mesh.rotation.z = c.pushT > 0 ? Math.sin(c.pushT * 90) * 0.03 : 0;
    }
  }

  /* ------------------------------------------------------------- update */
  update(dt) {
    this.time += dt;
    const s = this.state;

    if (this.input.wasPressed('m')) {
      audio.setMuted(!audio.muted);
      this.hud.showHint(audio.muted ? 'som desligado' : 'som ligado', 1.2);
    }

    if (s === 'title' || s === 'win') {
      const ci = this.engine.updateCamera(dt, { x: 9 + Math.sin(this.time * 0.18) * 2.4, y: 5.4 }, { w: 30, h: 17 });
      this.backdrop.update(dt, this.engine.camBase.x, this.engine.camBase.y, ci.halfW, ci.halfH);
      this.hud.update(dt);
      return;
    }

    if (s === 'paused') {
      this.hud.update(dt);
      if (this.input.action('pause')) this.resume();
      return;
    }

    if (s === 'complete') {
      this.updateVisualsOnly(dt);
      this.hud.update(dt);
      return;
    }

    if (s === 'dead') {
      this.deathT -= dt;
      this.updateVisualsOnly(dt);
      this.particles.update(dt);
      this.hud.update(dt);
      if (this.deathT <= 0) this.respawn();
      return;
    }

    // ---------------- playing
    if (this.input.action('pause')) { this.pause(); return; }
    if (this.input.wasPressed('r')) { this.restartLevel(); return; }
    
    this.levelTime += dt;
    this.hud.update(dt);
    this.introT = Math.max(0, this.introT - dt);
    this.gemComboT = Math.max(0, this.gemComboT - dt);
    if (this.gemComboT <= 0) this.gemCombo = 0;

    const body = this.body;
    const world = this.world;
    const input = this.input;
    // crates first so their collision is up to date for the player step
    this.updateCrates(dt);

    const prevJumps = body.jumpsLeft;
    const events = stepBody(body, {
      move: input.move, jumpDown: input.jumpDown, jumpPressed: input.jumpPressed,
    }, dt, world);
    // keep the player out of closed gates / crates
    unstick(body, world);

    this.handleBodyEvents(events);

    // feet-driven step sounds
    this.stepSoundTimer -= dt;
    if (body.grounded && Math.abs(body.vx) > 1.2 && this.stepSoundTimer <= 0) {
      this.stepSoundTimer = 0.11;
    }

    // timed interactions
    this.updateWorldInteractions(dt);

    // gems / discs / keys
    this.collect();
    this.checkHazards(dt);
    this.updateCheckpoints();

    // exit
    const p = this.portal;
    if (this.deathT <= 0 && Math.hypot(body.x - p.x, body.y - p.y) < 1.35) {
      const locked = this.lockedGateCount();
      if (locked > 0) {
        if (!this.exitBlockHintT || this.exitBlockHintT <= 0) {
          this.exitBlockHintT = 4;
          audio.gateClose();
          this.engine.shake(0.12);
          this.hud.showHint(`a saída está bloqueada: ${locked} grade(s) fechada(s) no setor`, 2.4);
          this.particles.burst(p.x, p.y + 0.8, 0.3, 12, {
            speed: 3.4, life: 0.5, size: 0.22, tex: 'spark',
            color: [0xff5d73, 0xffffff], drag: 2,
          });
        }
      } else {
        this.completeLevel();
      }
    }
    this.exitBlockHintT = Math.max(0, (this.exitBlockHintT || 0) - dt);

    // camera + feel
    this.updateVisualsOnly(dt);

    // stats
    this.hud.updateStats({
      gems: this.gemCount, gemTotal: this.gems.length,
      discs: this.discCount, discTotal: this.discs.length,
      keys: this.keyCount, keyTotal: this.keys.length,
      time: this.levelTime,
    });
  }

  handleBodyEvents(ev) {
    const body = this.body;
    const view = this.player;
    if (ev.jumped) {
      audio.jump();
      view.jumpStretch();
      this.particles.burst(body.x, body.y - body.halfH, 0.1, 7, {
        speed: 2.4, life: 0.32, size: 0.18, tex: 'smoke', color: 0xbcd6f5, additive: false,
        gravity: 1, drag: 3, angle: -Math.PI / 2, spread: 2.0,
      });
    }
    if (ev.doubleJump) {
      audio.doubleJump();
      view.jumpStretch();
      this.engine.shake(0.12);
      this.feel.kick(0.01);
      this.particles.burst(body.x, body.y - 0.1, 0.25, 16, {
        speed: 4.6, life: 0.45, size: 0.22, tex: 'spark', color: [0x6ff2ff, 0xffffff, 0x9fe8ff],
        drag: 2.2, angle: 0, spread: Math.PI * 2,
      });
      this.particles.spawn({
        x: body.x, y: body.y, z: 0.1, life: 0.3, size: 1.8, endSize: 0.2,
        tex: 'glowCyan', color: 0x6ff2ff,
      });
    }
    if (ev.wallJump) {
      audio.wallJump();
      this.engine.shake(0.14);
      view.jumpStretch();
      for (let i = 0; i < 6; i++) {
        this.particles.spawn({
          x: body.x + body.facing * 0.35, y: body.y + (Math.random() - 0.5) * 0.6, z: 0.1,
          vx: -body.facing * (1 + Math.random() * 2), vy: (Math.random() - 0.4) * 2,
          life: 0.4, size: 0.2, tex: 'spark', color: 0xffe6a8, drag: 2,
        });
      }
    }
    if (ev.landed) {
      const v = ev.landedV;
      audio.land(v);
      view.landSquash(v);
      const k = clamp(v / 18, 0.15, 1);
      this.engine.shake(0.06 + k * 0.3);
      this.feel.kick(0.02 + k * 0.05);
      if (v > 14) this.feel.stop(0.035);
      const n = Math.round(4 + k * 12);
      this.particles.burst(body.x, body.y - body.halfH, 0.08, n, {
        speed: 1.8 + k * 3.4, life: 0.36, size: 0.16 + k * 0.1,
        tex: 'smoke', color: 0xcadcf5, additive: false, gravity: 3, drag: 3.4,
        angle: -Math.PI / 2, spread: 2.6, flatY: true,
      });
      if (v > 16) this.feel.screenFlash('#9fe8ff', 0.12, 140);
    }
    if (ev.hitWall || ev.hitCeiling) {
      if (Math.abs(body.vx) > 4 || Math.abs(body.vy) > 10) this.engine.shake(0.05);
    }
    if (ev.fellOff) {
      // nothing, coyote time handles it
    }
    if (body.wallDir !== 0 && body.vy < -2) {
      view.tilt = damp(view.tilt, body.wallDir * 0.15, 8, 0.016);
    }
  }

  updateWorldInteractions(dt) {
    const body = this.body;
    let t = this.time;

    // buttons
    const pressedGroups = new Set();
    for (const b of this.buttons) {
      const near = Math.abs(body.x - b.x) < 0.62 && Math.abs((body.y - body.halfH) - b.y) < 0.55;
      if (near) {
        const was = b.pressed;
        if (b.press()) {
          audio.button();
          this.engine.shake(0.1);
          this.feel.kick(0.02);
          this.particles.burst(b.x, b.y + 0.3, 0.25, 10, {
            speed: 3, life: 0.4, size: 0.2, tex: 'spark', color: [0xffd166, 0x67ffb0], drag: 2,
          });
          this.hud.showHint('painel armado · a grade abre por ' + b.stay.toFixed(0) + 's', 2);
        }
      }
      if (b.active) pressedGroups.add(b.group);
      b.update(dt);
    }

    // plates: active while a crate or the player rests on them
    for (const p of this.plates) {
      const crateOn = this.crates.some((c) =>
        Math.abs(c.x - p.x) < 0.7 && Math.abs((c.y - c.h / 2) - p.y) < 0.45);
      const playerOn = Math.abs(body.x - p.x) < 0.6 && Math.abs((body.y - body.halfH) - p.y) < 0.45;
      const now = crateOn || playerOn;
      if (now !== p.active) {
        if (now) {
          audio.button();
          this.particles.burst(p.x, p.y + 0.2, 0.2, 8, {
            speed: 2.4, life: 0.4, size: 0.18, tex: 'spark', color: 0x67ffb0, drag: 2,
          });
        } else {
          audio.gateClose();
        }
      }
      p.setActive(now);
      if (now) pressedGroups.add(p.group);
      p.update(dt);
    }


    // gates
    let openSound = false, closeSound = false;
    for (const g of this.gates) {
      const shouldOpen = pressedGroups.has(g.group) || (this.openGroups || new Set()).has(g.group);
      const was = g.target > 0.5;
      g.setOpen(shouldOpen ? 1 : 0);
      const r = g.update(dt);
      if (g.target > 0.5 && !was) openSound = true;
      if (g.target < 0.5 && was) closeSound = true;
    }
    if (openSound) { audio.gateOpen(); this.engine.shake(0.06); }
    if (closeSound) audio.gateClose();

    // foam jets
    for (const f of this.foamJets) {
      f.update(dt);
      if (f.justStarted) {
        this.particles.burst(f.x, f.y, 0.3, 8, {
          speed: 4, life: 0.4, size: 0.24, tex: 'smoke', color: 0xd9f7ff, drag: 2, additive: false,
          angle: Math.PI / 2, spread: 0.8,
        });
      }
    }

    // springs
    for (const s of this.springs) {
      s.update(dt);
      if (s.tryBounce(body)) {
        body.vy = s.power;
        body.grounded = false;
        body.jumpsLeft = PHYS.maxJumps;
        audio.spring();
        this.player.jumpStretch();
        this.engine.shake(0.22);
        this.feel.kick(0.06);
        this.particles.burst(s.x, s.y + 0.2, 0.2, 14, {
          speed: 5, life: 0.45, size: 0.22, tex: 'spark', color: [0xff7be5, 0xffffff], drag: 2,
          angle: Math.PI / 2, spread: 1.6,
        });
      }
    }

    // checkpoints
    for (const c of this.checkpoints) {
      c.update(dt);
      if (!c.active && Math.abs(body.x - c.x) < 0.75 && Math.abs(body.y - c.y) < 1.4) {
        if (c.activate()) {
          audio.checkpoint();
          this.checkpointSpawn = { x: c.x, y: c.y + 1.2 };
          this.hud.showHint('checkpoint sincronizado', 2);
          this.feel.screenFlash('#6ff2ff', 0.18, 220);
          this.particles.burst(c.x, c.y + 0.6, 0.3, 18, {
            speed: 3.4, life: 0.6, size: 0.22, tex: 'spark', color: [0x6ff2ff, 0xffffff], drag: 1.6,
          });
        }
      }
    }
  }

  collect() {
    const b = this.body;
    const feet = b.y - b.halfH;
    // measure from the chassis *and* the feet, so gems hovering just above the
    // floor are grabbed by a running robot
    const near = (g, rx, ry) => {
      const dyBody = Math.abs(b.y - g.y);
      const dyFeet = Math.abs(feet - g.y);
      return Math.abs(b.x - g.x) < rx && Math.min(dyBody, dyFeet) < ry;
    };
    const R = 0.62;
    for (const g of this.gems) {
      if (g.taken) continue;
      if (near(g, 0.62, 0.72)) {
        g.collect();
        this.gemCount++;
        this.gemCombo++;
        this.gemComboT = 1.6;
        this.maxCombo = Math.max(this.maxCombo, this.gemCombo);
        const pitch = clamp(this.gemCombo, 1, 12);
        audio.gem(pitch);
        this.hud.pop('gem');
        this.feel.kick(0.015);
        this.engine.shake(0.05);
        const n = 10;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          this.particles.spawn({
            x: g.x, y: g.y, z: 0.3,
            vx: Math.cos(a) * 3.4, vy: Math.sin(a) * 3.4, vz: (Math.random() - 0.5),
            life: 0.42, size: 0.19, tex: 'spark', color: [0x6ff2ff, 0xffffff, 0x9fe8ff],
            drag: 3.2,
          });
        }
        this.particles.spawn({
          x: g.x, y: g.y, z: 0.2, life: 0.24, size: 1.7, endSize: 0.1, tex: 'glowCyan', color: 0x6ff2ff,
        });
        this.floatText(g.x, g.y + 0.4, `+${this.gemCombo > 1 ? 'x' + this.gemCombo : ''}`, '#6ff2ff');
      }
    }
    for (const d of this.discs) {
      if (d.taken) continue;
      if (near(d, 0.72, 0.8) || Math.hypot(b.x - d.x, b.y - d.y) < R + 0.1) {
        d.collect();
        this.discCount++;
        audio.disc();
        this.hud.pop('disc');
        this.feel.slow(0.35, 0.45);
        this.feel.screenFlash('#ffe9b0', 0.35, 260);
        this.engine.shake(0.4);
        this.engine.kickFov(0.6);
        this.particles.burst(d.x, d.y, 0.3, 26, {
          speed: 5.2, life: 0.7, size: 0.26, tex: ['spark', 'disc'], color: [0xffd166, 0xffffff, 0xffb347],
          drag: 1.8,
        });
        this.floatText(d.x, d.y + 0.5, 'DISCO', '#ffd166');
        this.hud.showHint('disco raro encontrado · +250', 2.2);
      }
    }
    for (const k of this.keys) {
      if (k.taken) continue;
      if (near(k, 0.78, 0.85) || Math.hypot(b.x - k.x, b.y - k.y) < R + 0.15) {
        k.collect();
        this.keyCount++;
        this.openGroups = this.openGroups || new Set();
        this.openGroups.add(k.group);
                audio.key();
        this.hud.pop('key');
        this.feel.slow(0.4, 0.5);
        this.feel.screenFlash('#ffcf7a', 0.4, 300);
        this.engine.shake(0.5);
        this.particles.burst(k.x, k.y, 0.3, 24, {
          speed: 4.8, life: 0.7, size: 0.24, tex: 'spark', color: [0xffb347, 0xffffff, 0xffd166],
          drag: 1.8,
        });
        this.floatText(k.x, k.y + 0.5, 'CHAVE', '#ffb347');
        this.hud.showHint('chave do núcleo obtida · grade destrancada', 2.4);
      }
    }
  }

  floatText(x, y, text, color) {
    const tex = textSprite(text, { color, glow: color, size: 256, height: 96 });
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false });
    const s = new THREE.Sprite(mat);
    s.scale.set(1.6, 0.6, 1);
    s.position.set(x, y, 0.9);
    s.renderOrder = 20;
    this.levelGroup.add(s);
    this.comboText.push({ x, y, text, color, life: 0.9, max: 0.9, t: 0, sprite: s });
  }

  checkHazards(dt) {
    if (this.state !== 'play' || this.deathT > 0) return;
    const b = this.body;
    // spikes / acid / foam in the tiles the body touches
    // NOTE: a body resting on a tile never overlaps it, so probe only the cells the
    // box can really touch (a widening of ±6cm was poking into the floor tile below).
    const x0 = Math.floor(b.x - b.halfW + 1e-6), x1 = Math.floor(b.x + b.halfW - 1e-6);
    const y0 = Math.floor(b.y - b.halfH + 1e-6), y1 = Math.floor(b.y + b.halfH - 1e-6);
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const ch = this.world.charAt(tx, ty);
        if (ch === T.SPIKE || ch === T.SPIKE_DOWN || ch === T.ACID || ch === T.FOAM || ch === T.HAZARD) {
          // Spikes are not solid: the body can overlap the cell while still
          // standing on the lip of the strip. So they follow the platformer rule --
          // they only bite when the body is *over* the spike column and not rising
          // out of a jump. Any jump started on the ground before the strip clears
          // it; falling onto it always kills. Liquids fill the whole cell.
          const spike = ch === T.SPIKE || ch === T.SPIKE_DOWN;
          let lethal;
          if (spike) {
            const overColumn = b.x > tx + 0.12 && b.x < tx + 0.88;
            const rising = b.vy > 0.6;
            lethal = overColumn && !rising && b.y - b.halfH < ty + 0.94;
          } else {
            const penX = Math.min(b.x + b.halfW, tx + 1) - Math.max(b.x - b.halfW, tx);
            const penY = Math.min(b.y + b.halfH, ty + 1) - Math.max(b.y - b.halfH, ty);
            lethal = penX > 0.1 && penY > 0.08;
          }
          if (lethal) {
            if (spike) audio.spike();
            this.die('hazard');
            return;
          }
        }
      }
    }
    if (b.y < -6) { this.die('fall'); return; }

    // foam jets
    for (const f of this.foamJets) {
      if (f.hits(b)) { this.die('foam'); return; }
    }

    // stalkers
    const blockers = this.crates.map((c) => ({ x: c.x, y: c.y, w: c.w, h: c.h }));
    for (const s of this.stalkers) {
      const r = s.update(dt, this.world, b, blockers, this.state === 'play');
      if (r.sees && !s._alerted) {
        s._alerted = true;
        audio.alert();
        this.hud.showHint('caçador detectado · quebre a linha de visão', 2);
        this.engine.shake(0.14);
        this.particles.spawn({ x: s.x, y: s.y + 0.4, z: 0.3, life: 0.35, size: 2.2, endSize: 0.1, tex: 'glowRed', color: 0xff3d5a });
      }
      if (!r.sees) s._alerted = false;
      if (r.touch) {
        // stomping from above stuns instead of killing
        if (b.vy < -2.5 && b.y > s.y + 0.1) {
          s.stunIt();
          b.vy = 13.5;
          audio.hunterSlam();
          this.engine.shake(0.6);
          this.feel.stop(0.07);
          this.feel.screenFlash('#ffd166', 0.25, 180);
          this.particles.burst(s.x, s.y, 0.3, 20, {
            speed: 5.4, life: 0.6, size: 0.26, tex: 'spark', color: [0xff8a3d, 0xffffff, 0xffd166],
            drag: 2,
          });
          this.floatText(s.x, s.y + 0.6, 'ATORDOADO', '#ffd166');
        } else {
          this.die('hunter');
          return;
        }
      }
    }
  }

  updateCheckpoints() {}

  updateVisualsOnly(dt) {
    const t = this.time;
    const b = this.body;
    this.player.update(dt, b, {});
    this.particles.update(dt);
    this.terrain?.update(t);

    for (const g of this.gems) g.update(dt, t);
    for (const d of this.discs) d.update(dt);
    for (const k of this.keys) k.update(dt);
    for (const f of this.foamJets) { if (this.state !== 'play' && this.state !== 'dead') f.update(dt); }
    for (const s of this.stalkers) {
      if (this.state !== 'play' && this.state !== 'dead') s.update(dt, this.world, b, this.crates.map((c) => ({ x: c.x, y: c.y, w: c.w, h: c.h })), false);
    }
    for (const c of this.checkpoints) c.update(dt);
    for (const s of this.springs) s.update(dt);
    this.portal?.update(dt);

    // dust drift
    for (const d of this.dust || []) {
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (d.y > this.levelH + 1) { d.y = -1; d.x = Math.random() * this.levelW; }
      if (d.x < -1) d.x = this.levelW + 1;
      if (d.x > this.levelW + 1) d.x = -1;
      d.sp.position.set(
        d.x + Math.sin(t * 0.6 + d.phase) * 0.18,
        d.y,
        d.z
      );
      d.sp.material.opacity = 0.1 + Math.abs(Math.sin(t * 0.8 + d.phase)) * 0.3;
    }

    // lamp flicker
    for (const l of this.lamps) {
      l.t += dt;
      const f = 0.92 + Math.sin(l.t * 3.1) * 0.05 + Math.sin(l.t * 11.7) * 0.03;
      l.light.intensity = l.base * f;
      l.bulb.material.opacity = 0.35 + Math.sin(l.t * 2.2) * 0.1;
    }

    // floating combat text
    for (let i = this.comboText.length - 1; i >= 0; i--) {
      const c = this.comboText[i];
      c.life -= dt;
      c.t += dt;
      if (c.sprite) {
        const k = 1 - c.life / c.max;
        c.sprite.position.y = c.y + k * 0.9;
        const pop = k < 0.15 ? 0.7 + k * 4 : 1.25 - (k - 0.15) * 0.3;
        c.sprite.scale.set(1.6 * pop, 0.6 * pop, 1);
        c.sprite.material.opacity = c.life > 0.35 ? 1 : c.life / 0.35;
      }
      if (c.life <= 0) {
        if (c.sprite) {
          this.levelGroup?.remove(c.sprite);
          c.sprite.material.map?.dispose();
          c.sprite.material.dispose();
        }
        this.comboText.splice(i, 1);
      }
    }

    // camera
    const lookAhead = clamp(b.vx * 0.16, -1.4, 1.4);
    const falling = clamp(-b.vy * 0.04, -0.5, 1.2);
    const view = {
      lookAhead, lookUp: falling, zoom: 1 + this.feel.zoomKick,
    };
    const camInfo = this.engine.updateCamera(dt, { x: b.x, y: b.y }, { w: this.levelW, h: this.levelH }, view);
    this.backdrop.update(dt, this.engine.camBase.x, this.engine.camBase.y, camInfo.halfW, camInfo.halfH);

    // grade
    const aberration = clamp(this.feel.shake * 0.8 + (this.state === 'dead' ? 0.6 : 0), 0, 1);
    const flash = clamp(this.feel.flash, 0, 0.8);
    this.engine.setGrade({ aberration, flash, flashColor: 0xffffff });

    // music intensity follows danger
    const danger = this.stalkers.some((s) => s.state === 'chase') ? 1 : 0.3;
    audio.setIntensity(danger);
  }

  /* ------------------------------------------------------------- loop */
  loop(now) {
    requestAnimationFrame(this.loop);
    let rawDt = (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    if (!Number.isFinite(rawDt)) rawDt = 0.016;
    rawDt = Math.min(rawDt, 0.05);

    this.feel.update(rawDt);
    const scale = this.state === 'play' ? this.feel.scale : (this.state === 'dead' ? 0.35 : this.feel.scale);
    const dt = rawDt * (scale || 0.0001);

    this.update(this.state === 'title' || this.state === 'win' ? rawDt : dt);

    this.engine.render();
    this.input.endFrame();
  }
}
