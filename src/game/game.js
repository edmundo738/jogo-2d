// BOUNCE — orquestra o laço de jogo, a corrida roguelite e todos os sistemas.
import * as THREE from 'three/webgpu';
import { Stage } from './stage.js';
import { Particles } from './particles.js';
import { LevelView } from './levelview.js';
import { Player } from './player.js';
import { setFeel } from './feel-profile.js';
import { makeTestBench, benchSection } from './testbench.js';
import { BallView } from './ball.js';
import { generateFloor, FLOORS } from './levelgen.js';
import { updateEnemies, updateBoss, updateShockwaves } from './enemies.js';
import { Input } from '../core/input.js';
import { audio } from '../core/audio.js';
import { UI } from '../ui/ui.js';
import { RNG } from '../core/rng.js';
import { toTexture } from '../art/pixel.js';
import { makeDotTexture } from '../art/sprites.js';

const BEST_KEY = 'bounce.best.v1';
const SAVE_KEY = 'bounce.meta.v1';

const RELICS = [
  {
    id: 'double',
    glyph: '✦',
    name: 'Salto Duplo',
    desc: 'Um segundo salto no ar. A bola aprende a desafiar a gravidade.',
    rarity: 'raro',
    apply: (p) => {
      p.maxJumps = Math.max(2, p.maxJumps);
    },
  },
  {
    id: 'heart',
    glyph: '❤',
    name: 'Coração de Vidro',
    desc: '+1 coração e cura completa. Frágil, mas brilhante.',
    rarity: 'comum',
    apply: (p, g) => {
      g.run.maxHp += 1;
      g.run.hp = g.run.maxHp;
    },
  },
  {
    id: 'magnet',
    glyph: '◎',
    name: 'Ímã de Pétalas',
    desc: 'Atrai moedas de muito mais longe.',
    rarity: 'comum',
    apply: (p) => {
      p.magnet += 2.6;
    },
  },
  {
    id: 'spring',
    glyph: '◉',
    name: 'Mola de Aço',
    desc: 'Lançamentos 25% mais fortes e saltos mais altos.',
    rarity: 'raro',
    apply: (p) => {
      p.launchPower += 0.25;
      p.jumpBonus = (p.jumpBonus || 0) + 0.08;
    },
  },
  {
    id: 'shield',
    glyph: '⬢',
    name: 'Casulo',
    desc: 'Absorve o próximo dano de cada andar.',
    rarity: 'raro',
    apply: (p, g) => {
      g.run.shield = 1;
    },
  },
  {
    id: 'air',
    glyph: '⟫',
    name: 'Asas de Papel',
    desc: 'Controle no ar muito maior — parkour aéreo.',
    rarity: 'comum',
    apply: (p) => {
      p.airControl = 1.55;
    },
  },
  {
    id: 'heavy',
    glyph: '▼',
    name: 'Pisada Sísmica',
    desc: 'A queda pesada gera uma onda que varre inimigos.',
    rarity: 'raro',
    apply: (p) => {
      p.slamRadius = (p.slamRadius || 2.4) + 2.6;
    },
  },
  {
    id: 'greed',
    glyph: '¤',
    name: 'Cobiça',
    desc: 'Cada moeda vale o dobro.',
    rarity: 'comum',
    apply: (p, g) => {
      g.run.coinValue += 1;
    },
  },
  {
    id: 'feather',
    glyph: '☁',
    name: 'Pluma',
    desc: 'Queda mais lenta e coyote time maior.',
    rarity: 'comum',
    apply: (p) => {
      p.fallScale = 0.72;
      p.coyoteBonus = 0.1;
    },
  },
  {
    id: 'fire',
    glyph: '✹',
    name: 'Núcleo Ardente',
    desc: 'Lançamento dura mais e incendeia inimigos.',
    rarity: 'mítico',
    apply: (p) => {
      p.launchDuration = (p.launchDuration || 0.34) + 0.26;
    },
  },
];

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.input = new Input(canvas);
    this.stage = new Stage(canvas);
    this.mode = 'boot';
    this.clock = 0;
    this.aimWorld = { x: 0, y: 0 };
    this.pointerAim = false;
    this.pointerIdle = 0;
    this.cineT = 0;
    this.cineDur = 2.6;
    this.hintCd = 0;
    this.run = this.freshRun();
    this.best = this.loadBest();
    this.meta = this.loadMeta();
    this.tmpVec = new THREE.Vector3();
  }

  freshRun() {
    return {
      seed: (Math.random() * 1e9) | 0,
      floor: 1,
      hp: 3,
      maxHp: 3,
      coins: 0,
      coinValue: 1,
      shield: 0,
      relics: [],
      checkpointFloor: 1,
    };
  }

  loadBest() {
    try {
      return JSON.parse(localStorage.getItem(BEST_KEY) || 'null');
    } catch {
      return null;
    }
  }

  saveBest() {
    const prev = this.best;
    if (!prev || this.run.floor > prev.floor || (this.run.floor === prev.floor && this.run.coins > prev.coins)) {
      this.best = { floor: this.run.floor, coins: this.run.coins };
      try {
        localStorage.setItem(BEST_KEY, JSON.stringify(this.best));
      } catch {}
    }
  }

  loadMeta() {
    try {
      return JSON.parse(localStorage.getItem(SAVE_KEY) || '{}');
    } catch {
      return {};
    }
  }

  /* ---------------------------------- init ---------------------------------- */
  async init() {
    const backend = await this.stage.init();
    this.backend = backend;
    this.particles = new Particles(this.stage.scene);
    this.levelView = new LevelView(this.stage);
    this.ball = new BallView(this.stage.scene, 0.42);
    // poeira da rolagem: a bola levanta pó a cada pedaço que morde o chão
    this.ball.onRollDust = (x, y, speed) => {
      this.particles.burst('dust', x, y, speed > 6.5 ? 2 : 1, {
        color: this.level?.biome?.metal?.light || '#ffffff',
        spread: 0.7 + speed * 0.12,
        life: 0.24,
        grav: 2.2,
        directionless: true,
      });
    };
    this.buildAimDots();
    this.player = new Player(this);
    this.ui = new UI(document.getElementById('ui'), {
      stage: this.stage,
      input: this.input,
      audio,
      onStart: () => this.startRun(),
      onMute: () => this.toggleMute(),
      onPause: () => this.togglePause(),
    });
    window.addEventListener('resize', () => this.stage.resize());

    // prepara o cenário do título
    this.loadFloor(0, { title: true });
    this.mode = 'title';
    this.ui.setCinema(false);
    this.ui.showTitle({ best: this.best, backend, onStart: () => this.startRun() });
    this.last = performance.now();
    requestAnimationFrame((t) => this.loop(t));
    document.getElementById('boot')?.classList.add('gone');
    const bootSub = document.getElementById('boot-sub');
    if (bootSub) bootSub.textContent = `renderizando com ${backend}`;
  }

  /* ---------------------------------- fluxo ---------------------------------- */
  startRun() {
    this.run = this.freshRun();
    this.player.maxJumps = 1;
    this.player.magnet = 1.1;
    this.player.launchPower = 1;
    this.player.airControl = 1;
    this.player.fallScale = 1;
    this.player.coyoteBonus = 0;
    this.player.slamRadius = 2.4;
    this.player.launchDuration = 0.34;
    this.player.jumpBonus = 0;
    this.ui.clearScreen();
    this.ui.setHud(true);
    this.loadFloor(0, { cinematic: true });
    audio.unlock().then(() => audio.setMood(this.level.biome.id, 1));
  }

  loadFloor(index, opts = {}) {
    const floorIndex = Math.max(0, Math.min(FLOORS - 1, index));
    this.run.floor = floorIndex + 1;
    this.level = this.bench
      ? makeTestBench()
      : generateFloor(floorIndex, this.run.seed + this.run.relics.length * 7717);
    const biome = this.level.biome;
    this.levelView.build(this.level, biome);
    if (!this.stage.biome || this.stage.biome.id !== biome.id) {
      this.stage.buildBiome(biome);
    }
    this.ball?.setBiome(biome);
    this.particles.clear();
    this.player.reset(this.level.spawn.x, this.level.spawn.y + 0.4);
    this.player.dead = false;
    this.player.maxHp = this.run.maxHp;
    this.ball.setVisible(true);
    this.ball.revive();          // RENASCER limpa o X dos olhos (bug)
    this.ball.setBiome(biome);
    this.run.shield = this.run.relics.some((r) => r.id === 'shield') ? Math.max(1, this.run.shield) : 0;
    this.level.exit.ready = this.level.boss ? false : this.level.crankTotal === 0;
    this.ui.updateHud({
      hp: this.run.hp,
      maxHp: this.run.maxHp,
      coins: this.run.coins,
      floor: this.run.floor,
      biomeName: biome.name,
      relics: this.run.relics,
    });
    this.ui.bossBar(!!this.level.boss, 100, 100);
    this.ui.setHud(!opts.title);
    if (opts.title) {
      this.mode = 'title';
      this.stage.snap(this.level.spawn.x + 6, this.level.spawn.y + 3);
    } else {
      this.mode = 'intro';
      this.cineT = 0;
      this.cineDur = opts.cinematic === false ? 1.4 : 2.8;
      this.stage.snap(this.level.spawn.x - 11, this.level.spawn.y + 2.6);
      this.stage.panTo(this.level.spawn.x + 1.6, this.level.spawn.y + 2.2, this.cineDur);
      this.ui.setCinema(true);
      audio.setMood(biome.id, 1 + (floorIndex > 2 ? 0.4 : 0));
    }
  }

  nextFloor() {
    if (this.mode !== 'play') return;
    this.mode = 'transition';
    audio.sfx('portal');
    this.ui.flash(0.7);
    this.stage.addShake(0.5);
    this.particles.burst('glow', this.player.x, this.player.y, 26, {
      color: this.level.biome.accent2,
      spread: 7,
      life: 1,
      directionless: true,
      grav: -2,
    });
    const isLast = this.level.floor >= FLOORS;
    this.saveBest();
    this.ui.wipe(() => {
      if (this.level.boss) {
        this.mode = 'victory';
        this.ball.setVisible(false);
        this.ui.setHud(false);
        this.ui.showVictory(
          {
            floor: this.run.floor,
            coins: this.run.coins,
            relics: this.run.relics,
            onRestart: () => this.startRun(),
          },
          this.best,
        );
        return;
      }
      this.mode = 'relic';
      this.ui.setHud(false);
      const picks = this.rollRelics(3);
      this.ui.showRelicChoice(picks, (relic) => {
        relic.apply(this.player, this);
        this.run.relics.push(relic);
        this.ui.clearScreen();
        this.ui.setHud(true);
        this.mode = 'transition';
        this.loadFloor(this.run.floor, { cinematic: true });
      });
    });
  }

  rollRelics(n) {
    const rng = new RNG(this.run.seed ^ (this.run.floor * 131));
    const pool = RELICS.filter((r) => {
      if (r.id === 'double' && this.player.maxJumps >= 2) return false;
      if (r.id === 'heart' && this.run.maxHp >= 6) return false;
      if (r.id === 'greed' && this.run.coinValue > 1) return false;
      if (r.id === 'air' && this.player.airControl > 1) return false;
      return true;
    });
    const shuffled = rng.shuffle(pool.length ? pool : RELICS);
    return shuffled.slice(0, n);
  }

  /* ---------------------------------- atualização ---------------------------------- */
  canControl() {
    return this.mode === 'play';
  }

  sfx(name) {
    audio.sfx(name);
  }

  shake(a) {
    this.stage.addShake(a);
  }

  showHint(text, dur) {
    this.ui.hint(text, dur);
  }

  get biome() {
    return this.level ? this.level.biome : null;
  }

  updateAim(dt) {
    const pointer = this.input.pointer;
    const since = (performance.now() - pointer.movedAt) / 1000;
    this.pointerIdle += dt;
    const usePointer = pointer.active && since < 6;
    if (usePointer) {
      this.stage.screenToWorld(pointer.ndcX, pointer.ndcY, this.aimWorld);
    } else {
      const dir = this.player.vx >= 0 ? 1 : -1;
      this.aimWorld.x = this.player.x + dir * 4;
      this.aimWorld.y = this.player.y + 1.4;
    }
  }

  update(dt) {
    // hitstop: segura a simulação por alguns milissegundos no impacto
    if (this.freezeT > 0) {
      this.freezeT = Math.max(0, this.freezeT - dt);
      dt *= 0.08;
    }
    this.clock += dt;
    this.updateAim(dt);
    const mode = this.mode;
    // fora do jogo as speed lines desaparecem (senão congelam no ecrã)
    if (mode !== 'play') this.ui.speedLines(0, 0);

    if (mode === 'title') {
      const t = this.clock;
      this.stage.follow(this.level.spawn.x + 7 + Math.sin(t * 0.18) * 7, this.level.spawn.y + 2.6 + Math.sin(t * 0.11) * 1.2, dt, { stiff: 1.5, offsetY: 0 });
      this.ball.update(dt, this.playerFrame());
      this.ambient(dt);
      this.particles.update(dt);
      this.levelView.update(dt, this);
      this.ui.tickHint(dt);
      return;
    }

    if (mode === 'intro') {
      this.cineT += dt;
      if (this.cineT >= this.cineDur) {
        this.mode = 'play';
        this.ui.setCinema(false);
        this.ui.floorTitle(this.level.biome.act, this.level.biome.name, this.level.biome.sub);
        if (this.run.floor === 1) {
          this.ui.floater('← → mover · ↑ saltar · ↓ pisada · K tapa · E manivela', this.canvas.clientWidth / 2, this.canvas.clientHeight * 0.72, '');
          setTimeout(() => {
            this.ui.floater('segure o CLIQUE para mirar e lançar a bola', this.canvas.clientWidth / 2, this.canvas.clientHeight * 0.78, '');
          }, 2200);
        }
      }
    }

    if (mode === 'play' || mode === 'intro') {
      this.levelView.update(dt, this);
      this.player.update(dt);
      updateEnemies(this.level, this, dt);
      updateBoss(this.level, this, dt);
      updateShockwaves(this.level, this, dt);
      this.updateCombat(dt);
      this.ui.charge(this.player.charge, this.player.charging || this.player.charge > 0.02);
      if (this.player.thrown || this.player.launchT > 0 || this.player.speed > 13) {
        this.particles.burst('spark', this.player.x, this.player.y, 1, {
          color: this.level.biome.accent,
          spread: 0.6,
          life: 0.4,
          grav: -0.5,
          jitter: 0.3,
        });
      }
      this.ambient(dt);
      this.particles.update(dt);
      // SPEED LINES: listras nas bordas quando a bola dispara
      const spd = Math.hypot(this.player.vx, this.player.vy);
      this.ui.speedLines(THREE.MathUtils.clamp((spd - 11) / 13, 0, 1), this.player.vy);
      // arrancar folhas/relva ao correr (foliage sway)
      if (this.player.onGround && Math.abs(this.player.vx) > 4.5) {
        this.brushT = (this.brushT || 0) - dt;
        if (this.brushT <= 0) {
          this.brushT = 0.12;
          this.stage.brush(0.5);
        }
      }
      const followX = this.player.x + this.player.vx * 0.16;
      const followY = this.player.y + THREE.MathUtils.clamp(this.player.vy * 0.05, -0.9, 0.9);
      const clampX = [this.stage.viewW / 2 - 4, this.level.width - this.stage.viewW / 2 + 4];
      const b = this.level.bounds;
      const halfH = this.stage.viewH / 2;
      const clampY = [b.minY + halfH * 0.55, Math.max(b.minY + halfH * 0.55, b.maxY - halfH * 0.5)];
      this.stage.follow(followX, followY, dt, { offsetY: 1.15, clampX, clampY });
      this.updateAimDots();
      this.ball.update(dt, this.playerFrame());
      this.updateTelemetry(dt);
      this.ui.tickHint(dt);
      // barra do chefe
      if (this.level.boss) {
        this.ui.bossBar(!this.level.boss.defeated, this.level.boss.hp, this.level.boss.maxHp);
      }
      // checagem de queda
      if (this.player.y < this.level.deathY && !this.player.dead) {
        this.fallIntoVoid();
      }
    }

    if (mode === 'transition') {
      this.levelView.update(dt, this);
      this.particles.update(dt);
      this.ambient(dt);
    }

    if (mode === 'paused' || mode === 'relic' || mode === 'dead' || mode === 'victory') {
      this.levelView.update(dt * 0.25, this);
      this.particles.update(dt * 0.5);
      if (mode === 'dead') {
        this.player.update(dt);
        this.ball.update(dt, this.playerFrame());
      }
    }
  }

  /** indicadores de física (tecla T) — números, não opinião */
  updateTelemetry(dt) {
    if (!this.telemetry) return;
    const p = this.player;
    const c = p.contacts || {};
    // último impacto: guarda o antes → depois do maior baque do quadro
    const hits = p.body ? p.body.hits : [];
    let maior = null;
    for (const h of hits) if (!maior || h.impact > maior.impact) maior = h;
    if (maior) {
      this.telLast = {
        t: 0.7,
        impact: maior.impact,
        antes: maior.impact,
        depois: Math.hypot(p.vx, p.vy),
        sur: maior.solid?.ramp ? 'rampa' : (maior.solid?.tag || maior.solid?.type || '—'),
      };
    }
    if (this.telLast) this.telLast.t = Math.max(0, this.telLast.t - dt);
    const gny = c.groundNy ?? 1;
    const inc = p.onGround ? (Math.acos(Math.min(1, Math.abs(gny))) * 180) / Math.PI : 0;
    const estado = p.onGround ? 'chão' : p.vy > 0.6 ? 'a subir' : p.vy < -0.6 ? 'a descer' : 'no ar';
    const sup = p.groundSolid
      ? p.groundSolid.ramp
        ? `rampa ${((p.groundSolid.slope * 180) / Math.PI).toFixed(0)}°`
        : p.groundSolid.tag || p.groundSolid.type || 'chão'
      : '—';
    const sp = Math.hypot(p.vx, p.vy);
    const linhas = [
      `secção  ${benchSection(this.level, p.x).slice(0, 34)}`,
      `v       ${sp.toFixed(2)} u/s   (vx ${p.vx.toFixed(2)}  vy ${p.vy.toFixed(2)})`,
      `estado  ${estado}${p.onGround ? `  inclinação ${inc.toFixed(0)}°` : ''}`,
      `superf  ${sup}`,
    ];
    if (this.telLast && this.telLast.t > 0) {
      linhas.push(`baque   ${this.telLast.sur} impacto ${this.telLast.impact.toFixed(2)} → v ${this.telLast.depois.toFixed(2)}`);
    }
    this.ui.telemetry(linhas.join('\n'));
  }

  playerFrame() {
    const p = this.player;
    let expression = p.expr;
    if (p.dead) expression = 'dead';
    if (this.run.shield > 0 && p.invuln > 0.6) expression = 'happy';
    return {
      x: p.x,
      y: p.y,
      vx: p.vx,
      vy: p.vy,
      expression,
      charging: p.charging,
      charge: p.charge,
      aimX: p.aimX,
      aimY: p.aimY,
      speed: p.speed,
      onGround: p.onGround,
      feel: p.feel,            // perfil de sensação activo (rosto/esconder/quique)
      anticip: p.anticip,
      thrown: p.thrown,
      launchT: p.launchT,
      superBounce: p.superBounceT,
      groundY: p.groundY,
      invuln: p.invuln,
      tapaT: p.tapaT,
      tapaSwing: p.TAPA_SWING,
      tapaAngle: p.tapaAngle,
      tapaSide: p.tapaSide,
    };
  }

  ambient(dt) {
    const pal = this.level.biome;
    this.ambientT = (this.ambientT || 0) - dt;
    if (this.ambientT <= 0) {
      this.ambientT = 0.09 + Math.random() * 0.16;
      const cam = this.stage.cam;
      const w = this.stage.viewW * 0.62;
      const x = cam.x + (Math.random() - 0.5) * w * 2;
      const y = cam.y + (Math.random() - 0.2) * this.stage.viewH * 0.7;
      const color = pal.particles[(Math.random() * pal.particles.length) | 0];
      const kind = pal.id === 'forge' ? 'spark' : pal.id === 'jade' ? 'glow' : 'petal';
      this.particles.burst(kind, x, y + 3, 1, {
        color,
        spread: 0.35,
        up: -0.5 - Math.random() * 0.8,
        life: 3.4 + Math.random() * 2,
        grav: pal.id === 'forge' ? -0.6 : 0.18,
        drag: 0.995,
        jitter: 0.4,
      });
    }
  }

  updateCombat() {
    const boss = this.level.boss;
    if (!boss || boss.defeated) return;
    const p = this.player;
    const halfW = boss.w * 0.42;
    const halfH = boss.h * 0.42;
    const overlapping =
      p.x + p.r > boss.x - halfW &&
      p.x - p.r < boss.x + halfW &&
      p.y + p.r > boss.y - halfH &&
      p.y - p.r < boss.y + halfH;
    if (!overlapping) return;
    const slamming = p.slam && p.vy < -8;
    const launching = (p.thrown || p.launchT > 0) && p.speed > 11;
    if (launching || slamming) {
      const dmg = boss.stun > 0 ? 2 : 1;
      this.damageBoss(dmg, launching ? 'launch' : 'slam');
      if (launching) {
        p.vx = -p.vx * 0.92;
        p.vy = Math.abs(p.vy) * 0.5 + 4;
        p.launchT *= 0.5;
      } else {
        p.vy = 12;
        p.slam = false;
      }
    } else if (p.invuln <= 0) {
      p.hurt(p.x < boss.x ? -1 : 1);
    }
  }

  damageBoss(amount, kind) {
    const boss = this.level.boss;
    if (!boss || boss.defeated) return;
    boss.hp -= amount;
    boss.hurt = 0.25;
    audio.sfx('hurtEnemy');
    this.stage.addShake(0.35);
    this.particles.burst('spark', boss.x, boss.y, 14, {
      color: this.level.biome.hazard.glow,
      spread: 6,
      life: 0.6,
      directionless: true,
    });
    this.particles.ring(boss.x, boss.y, 4, this.level.biome.accent, 0.4);
    const s = this.stage.worldToScreen(boss.x, boss.y + 1.6);
    this.ui.floater(kind === 'slam' ? 'PISADA!' : `-${amount}`, s.x, s.y, '');
    if (boss.hp <= 0) {
      boss.hp = 0;
      boss.defeated = true;
      boss.timer = 1.4;
      boss.exploded = false;
      audio.sfx('boss');
      this.stage.addShake(1.1);
      this.level.exit.ready = true;
      this.ui.bossBar(false);
      this.ui.flash(0.8);
      this.ui.floater('PORTAL ABERTO', this.stage.worldToScreen(this.level.exit.x, this.level.exit.y + 2).x, this.stage.worldToScreen(this.level.exit.x, this.level.exit.y + 2).y, '');
    }
  }

  /* ---------------------------------- eventos do jogador ---------------------------------- */
  onJump(p, isDouble) {
    this.ball.squash(isDouble ? -0.18 : -0.24);
    this.particles.burst('dust', p.x, p.y - p.r, isDouble ? 8 : 5, {
      color: this.level.biome.metal.light,
      spread: 2.2,
      life: 0.4,
      grav: 3,
      directionless: true,
    });
  }

  onLand(p, impact, flags = {}) {
    const strength = Math.min(1, Math.abs(impact) / 26);
    p.react(strength > 0.5 ? 'landHard' : 'land');
    // absorver (segurando salto) achata mais; super quique já estica
    // o impacto vem de BAIXO: a compressão nasce no pólo inferior da esfera
    this.ball.squash(flags.canBounce ? -0.18 : 0.16 + strength * 0.22 + (flags.absorbed ? 0.12 : 0), 0, -1);
    if (Math.abs(impact) > 16) this.ball.face.wince(Math.min(1, strength + 0.3));
    else if (Math.abs(impact) > 10) this.ball.blink();   // aterragem forte: olho fecha
    if (Math.abs(impact) > 8) {
      audio.sfx('land');
      this.particles.burst('dust', p.x, p.y - p.r, 4 + Math.round(strength * 10), {
        color: this.level.biome.metal.light,
        spread: 2 + strength * 3,
        life: 0.45,
        grav: 3.4,
        directionless: true,
      });
      if (strength > 0.55) {
        this.stage.addShake(strength * 0.3);
        // IMPACT RIPPLE: anel de choque no ponto exato do impacto
        this.particles.ring(p.x, p.y - p.r, 1.6 + strength * 2.4, this.level.biome.accent, 0.26 + strength * 0.2);
      }
    }
    if (p.slam) {
      this.slamImpact(p);
      p.slam = false;
    }
  }

  /** QUIQUE NATURAL: a bola caiu e voltou a subir (física de bola, sem apertar nada) */
  onBounce(p, impact, n = 1) {
    const strength = Math.min(1, impact / 24);
    this.ball.squash(0.1 + strength * 0.26, 0, -1);
    if (impact > 15) this.ball.face.wince(strength);       // >< no pico da compressão
    else if (impact > 9) this.ball.blink();                // fecha o olho no toque
    this.particles.burst('dust', p.x, p.y - p.r, 3 + Math.round(strength * 8), {
      color: this.level.biome.metal.light,
      spread: 1.6 + strength * 2.4,
      life: 0.32 + strength * 0.2,
      grav: 3.2,
      directionless: true,
    });
    // o som desce de tom a cada quique da mesma queda (bola perdendo energia)
    audio.sfx('bounce', { pitch: 1.12 - Math.min(0.4, impact * 0.012) - Math.min(0.2, (n - 1) * 0.05) });
    if (impact > 12) {
      this.particles.ring(p.x, p.y - p.r, 1.4 + strength * 1.8, this.level.biome.accent, 0.24);
    }
    if (impact > 15) this.stage.addShake(strength * 0.22);
    if (n === 1 && impact > 18) this.hitstop(0.025);
  }

  /** baque de cabeça no teto: a bola volta para baixo (física de bola) */
  onCeilingBounce(p, impact) {
    const strength = Math.min(1, impact / 24);
    this.ball.squash(-(0.1 + strength * 0.16), 0, 1);   // impacto no TETO
    this.particles.burst('dust', p.x, p.y + p.r, 5, {
      color: this.level.biome.metal.light,
      spread: 1.8 + strength * 2,
      life: 0.3,
      grav: -1.2,
      directionless: true,
    });
    audio.sfx('bounce', { pitch: 0.82 });
    this.stage.addShake(0.12 + strength * 0.14);
  }

  /**
   * RICOCHETE: reflexão exata na parede (V_saída = V_entrada − (1+e)(V·n)n).
   * Encadear ricochetes acende combo, acelera a bola e vira "pingue-pongue".
   */
  onRicochet(p, speed, n = 1, side = 1, rough = false) {
    const strength = Math.min(1, speed / 16);
    // MOLA NA PAREDE: amassa NO PONTO DE CONTATO (eixo X) + onda que viaja
    this.ball.wallBounce(side, strength);
    // a parede treme junto com o baque
    this.stage.addShake(0.08 + strength * 0.3);
    this.particles.ring(p.x + side * (p.r || 0.42), p.y, 0.9 + strength * 1.6, this.level.biome.accent, 0.22);
    const sc = this.stage.worldToScreen(p.x, p.y + 1.1);
    this.particles.burst('spark', p.x + side * p.r, p.y, 4 + Math.round(strength * 8), {
      color: this.level.biome.accent,
      spread: 2.4 + strength * 3,
      life: 0.26,
      directionless: false,
      dir: -side,
      grav: 1.2,
    });
    this.particles.burst('dust', p.x + side * p.r, p.y, 3, {
      color: this.level.biome.metal.light,
      spread: 1.6,
      life: 0.24,
      grav: 2.4,
      directionless: true,
    });
    // parede áspera faz um som seco; lisa faz um "ping" metálico
    audio.sfx('ricochet', { pitch: (rough ? 0.9 : 1.25) + Math.min(0.5, (n - 1) * 0.11) });
    if (n >= 2) {
      this.ui.floater(n >= 4 ? `PING-PONG x${n}` : `RICOCHETE x${n}`, sc.x, sc.y, 'good');
      this.particles.ring(p.x + side * p.r, p.y, 1.2 + n * 0.5, this.level.biome.accent, 0.3);
      this.stage.addShake(0.1 + n * 0.05);
      if (n >= 3) this.hitstop(0.018);
    }
  }

  /** MINI-QUIQUES: a sequência "trrrrr" de bola de pingue-pongue na mesa */
  onMicroBounce(p, impact, n = 1) {
    this.ball.squash(0.06 + Math.min(0.16, impact * 0.04), 0, -1);
    this.particles.burst('dust', p.x, p.y - p.r, 2, {
      color: this.level.biome.metal.light,
      spread: 1.1,
      life: 0.2,
      grav: 3,
      directionless: true,
    });
    // tom SOBE a cada mini-quique: "trrrrr-pum"
    audio.sfx('tick', { pitch: 0.9 + n * 0.13 });
  }

  /** RESTITUTION: apertou salto no instante da aterragem → quique ganho */
  onSuperBounce(p, impact) {
    const strength = Math.min(1, impact / 26);
    this.stage.addShake(0.18 + strength * 0.2);
    this.hitstop(0.03);
    this.particles.ring(p.x, p.y - p.r, 2.2 + strength * 2, this.level.biome.accent, 0.4);
    this.particles.burst('dust', p.x, p.y - p.r, 10 + Math.round(strength * 8), {
      color: this.level.biome.metal.light,
      spread: 3.4,
      life: 0.4,
      grav: 3,
      directionless: true,
    });
    const sc = this.stage.worldToScreen(p.x, p.y + 1.2);
    this.ui.floater('QUIQUE!', sc.x, sc.y, 'good');
  }

  /** DERRAPAGEM: inverteu a direção em velocidade → poeira para trás */
  onSkid(p, dir) {
    this.particles.burst('dust', p.x - dir * 0.3, p.y - p.r + 0.12, 6, {
      color: this.level.biome.terrain.top,
      spread: 1.6,
      life: 0.34,
      grav: 2.6,
      directionless: true,
    });
    this.ball.squash(0.12, dir, -0.35);   // batida lateral
    audio.sfx('skid');
  }

  /** CORNER CORRECTION: raspou a quina e o jogo empurrou para o lado livre */
  onCornerCorrect(p, side) {
    this.particles.burst('spark', p.x + side * (p.r + 0.1), p.y + p.r * 0.6, 5, {
      color: this.level.biome.metal.light,
      spread: 1.8,
      life: 0.24,
      directionless: true,
    });
    this.ball.squash(-0.12);
  }

  slamImpact(p) {
    const radius = p.slamRadius || 2.4;
    audio.sfx('stomp');
    this.stage.addShake(0.55);
    this.particles.ring(p.x, p.y - p.r, radius * 2.2, this.level.biome.accent, 0.5);
    this.particles.burst('dust', p.x, p.y - p.r, 22, {
      color: this.level.biome.terrain.top,
      spread: 7,
      up: 2,
      life: 0.7,
      directionless: true,
    });
    for (const e of this.level.enemies) {
      if (e.dead) continue;
      if (Math.hypot(e.x - p.x, e.y - p.y) < radius + 1) {
        this.onEnemyHit(e, 3, Math.sign(e.x - p.x) || 1, 'slam');
      }
    }
    for (const c of this.level.crates) {
      if (c.broken) continue;
      if (Math.hypot(c.x + c.w / 2 - p.x, c.y + c.h / 2 - p.y) < radius + 0.8) {
        this.onCrateBreak(c, p);
      }
    }
  }

  /** micro-congelamento no impacto: dá peso (Mario/Celeste fazem isso) */
  hitstop(t = 0.05) {
    this.freezeT = Math.max(this.freezeT || 0, t);
  }

  onBallBounce(p, where, impact) {
    this.stage.addShake(Math.min(0.5, 0.12 + impact * 0.012));
    this.ball.squash(where === 'ground' ? 0.34 : -0.22);
    this.particles.burst('dust', p.x, p.y + (where === 'ground' ? 0.1 : 0), 8, {
      color: this.level.biome.accent,
      spread: 2.6,
      life: 0.36,
      directionless: true,
      grav: 1.2,
    });
    if (impact > 12) this.hitstop(0.045);
  }

  /** pontinhos da trajetória prevista do arremesso (leitura do salto) */
  buildAimDots() {
    this.aimDots = [];
    const tex = toTexture(makeDotTexture('#fff1c9'));
    const geo = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = 25;
      mesh.visible = false;
      mesh.scale.setScalar(0.3);
      this.stage.scene.add(mesh);
      this.aimDots.push(mesh);
    }
  }

  hideAimDots() {
    if (!this.aimDots) return;
    for (const d of this.aimDots) d.visible = false;
  }

  updateAimDots() {
    if (!this.aimDots) return;
    const p = this.player;
    if (!p.charging) {
      this.hideAimDots();
      return;
    }
    // mesma conta do arremesso: impulsão + gravidade reduzida durante o voo
    const power = (16 + p.charge * 18) * (p.launchPower || 1);
    let x = p.x;
    let y = p.y;
    let vx = p.aimX * power;
    let vy = p.aimY * power;
    const life = p.launchDuration || 0.34;
    let t = 0;
    const step = 0.045;
    for (let i = 0; i < this.aimDots.length; i++) {
      const g = t < life ? 44 * 0.42 : 44;
      vy -= g * step;
      if (t < life) vx *= Math.pow(0.6, step);
      x += vx * step;
      y += vy * step;
      t += step;
      const d = this.aimDots[i];
      d.visible = true;
      d.position.set(x, y, 0.45);
      d.scale.setScalar(0.16 + p.charge * 0.1 - i * 0.004);
      d.material.opacity = 0.9 - i * 0.06;
    }
  }

  /* ---------------- qualidade adaptativa (anti-travamento) ---------------- */
  watchQuality(dt) {
    const q = (this.perf = this.perf || { ema: 16.7, slowT: 0, quality: 0 });
    const ms = dt * 1000;
    if (ms <= 0 || ms > 250) return;
    q.ema = q.ema * 0.92 + ms * 0.08;
    if (q.ema > 26) q.slowT += dt;
    else q.slowT = Math.max(0, q.slowT - dt * 0.5);
    if (q.slowT > 2.5) {
      q.slowT = 0;
      this.setQuality(q.quality + 1);
    }
  }

  setQuality(level) {
    const q = (this.perf = this.perf || { ema: 16.7, slowT: 0, quality: 0 });
    const n = Math.max(q.quality, Math.min(3, level | 0));
    if (n === q.quality) return;
    q.quality = n;
    if (n >= 1 && this.stage?.renderer?.setPixelRatio) this.stage.renderer.setPixelRatio(1);
    if (n >= 2 && this.ball?.shell) this.ball.shell.visible = false;
    if (n >= 3) {
      this.lowFx = true;
      this.ball?.setTrail?.(false);
    }
    console.info(`qualidade ${n} (frame ${q.ema.toFixed(1)} ms)`);
  }

  onSlamStart(p) {
    this.stage.addShake(0.12);
  }

  onWallJump(p) {
    this.particles.burst('dust', p.x + p.wallDir * 0.4, p.y, 8, {
      color: this.level.biome.metal.light,
      spread: 2.4,
      life: 0.45,
      directionless: true,
    });
    this.ball.squash(-0.14);
  }

  onWallBounce(p, impact) {
    this.stage.addShake(0.3);
    this.particles.burst('spark', p.x, p.y, 10, {
      color: this.level.biome.accent,
      spread: 4,
      life: 0.4,
      directionless: true,
    });
    this.particles.ring(p.x, p.y, 2.4, this.level.biome.accent, 0.3);
    audio.sfx('hurtEnemy');
  }

  onLaunch(p, dir, power) {
    audio.sfx('launch');
    this.ball.squash(-0.28);   // estica no disparo (o wind-up foi a carga)
    this.stage.addShake(0.22);
    this.particles.ring(p.x, p.y, 2.6, this.level.biome.accent, 0.32);
    this.particles.burst('spark', p.x - dir.x * 0.4, p.y - dir.y * 0.4, 16, {
      color: this.level.biome.accent,
      spread: 5,
      life: 0.5,
      directionless: true,
      drag: 0.9,
    });
    this.ui.flash(0.18);
  }

  onHurt(p) {
    if (this.run.shield > 0) {
      this.run.shield -= 1;
      p.invuln = 1.4;
      p.hurtT = 0;
      this.ball.setExpression('happy');
      this.ui.floater('casulo!', this.stage.worldToScreen(p.x, p.y + 1.4).x, this.stage.worldToScreen(p.x, p.y + 1.4).y, '');
      audio.sfx('heal');
      this.particles.ring(p.x, p.y, 3, this.level.biome.accent2, 0.5);
      return;
    }
    this.run.hp -= 1;
    // ---- PANCADA COM PESO ----
    // 1) HITSTOP: congela ~85 ms (no pico, o jogo inteiro trava e o golpe "senta")
    // 2) empurrão (Player.hurt já aplicou vx/vy) + 0.3 s sem controle
    // 3) flash/estilhaços para o dano ter leitura
    this.hitstop(0.085);
    this.ball.flashHurt();
    audio.sfx('hurt');
    this.stage.addShake(0.8);
    this.ui.hurtFlash();
    const sc = this.stage.worldToScreen(p.x, p.y + 1.2);
    this.ui.floater('-1', sc.x, sc.y, 'dano');
    this.particles.ring(p.x, p.y, 3.4, '#ff5470', 0.34);
    this.particles.burst('spark', p.x, p.y, 10, {
      color: '#ff9db0',
      spread: 7,
      life: 0.4,
      directionless: true,
    });
    this.ui.updateHud({
      hp: Math.max(0, this.run.hp),
      maxHp: this.run.maxHp,
      coins: this.run.coins,
      floor: this.run.floor,
      biomeName: this.level.biome.name,
      relics: this.run.relics,
    });
    this.particles.burst('spark', p.x, p.y, 16, {
      color: this.level.biome.hazard.glow,
      spread: 6,
      life: 0.55,
      directionless: true,
    });
    if (this.run.hp <= 0) {
      this.die();
    } else if (this.run.hp <= Math.max(1, Math.round(this.run.maxHp * 0.34))) {
      // vida baixa: o rosto avisa antes da barra
      this.player.react('danger');
    }
  }

  onCoin(coin) {
    if (coin.taken) return;
    coin.taken = true;
    const value = this.run.coinValue;
    this.run.coins += value;
    // reação: moeda é alegria; em sequência vira combo (game juice)
    const now = performance.now();
    this.coinStreak = now - (this.lastCoinAt || 0) < 1200 ? (this.coinStreak || 0) + 1 : 1;
    this.lastCoinAt = now;
    this.player.react(this.coinStreak >= 3 ? 'combo' : 'coin');
    audio.sfx('coin');
    this.particles.burst('glow', coin.x, coin.y, 5, {
      color: '#ffd27a',
      spread: 2.4,
      life: 0.5,
      grav: -1,
      directionless: true,
    });
    this.particles.ring(coin.x, coin.y, 1.4, '#ffe6b0', 0.3);
    const s = this.stage.worldToScreen(coin.x, coin.y + 0.6);
    this.ui.floater(`+${value}`, s.x, s.y, '');
    this.ui.updateHud({
      hp: this.run.hp,
      maxHp: this.run.maxHp,
      coins: this.run.coins,
      floor: this.run.floor,
      biomeName: this.level.biome.name,
      relics: this.run.relics,
    });
  }

  /* modo tapa: golpe em arco, com limite de ângulo (graus) */
  onTapa(p, side = 1) {
    audio.sfx('tapa');
    this.stage.addShake(0.16);
    this.ball.squash(-0.16);   // estica na direção do golpe
    const ARC_R = 2.25;
    const ARC_MAX = (68 * Math.PI) / 180; // limite de graus do golpe
    const base = side > 0 ? 0 : Math.PI;
    const col = this.level.biome.accent2;
    this.particles.burst('spark', p.x + side * 1.1, p.y + 0.1, 9, {
      color: col,
      spread: 3.2,
      life: 0.32,
      directionless: true,
      grav: -1.2,
    });
    this.particles.ring(p.x + side * 0.7, p.y, 1.9, col, 0.3);
    const inArc = (dx, dy) => {
      const d = Math.hypot(dx, dy);
      if (d > ARC_R) return false;
      const ang = Math.atan2(dy, dx) - base;
      const diff = Math.abs(Math.atan2(Math.sin(ang), Math.cos(ang)));
      return diff <= ARC_MAX || d < 0.9;
    };
    let hits = 0;
    for (const e of this.level.enemies) {
      if (e.dead) continue;
      if (!inArc(e.x - p.x, e.y - p.y)) continue;
      hits += 1;
      if (e.type === 'block') {
        // bloco vivo atordoa e se inclina dentro do limite de graus
        e.stun = 1.15;
        e.vx = side * 4.2;
        e.vy = Math.max(e.vy || 0, 3.4);
      }
      this.onEnemyHit(e, 2, side, 'tapa');
    }
    for (const c of this.level.crates) {
      if (!c.broken && inArc(c.x + c.w / 2 - p.x, c.y + c.h / 2 - p.y)) this.onCrateBreak(c, p);
    }
    for (const c of this.level.cranks) {
      if (c.active) continue;
      if (Math.hypot(c.x - p.x, c.y - p.y) < 2.6) this.onCrank(c);
    }
    if (hits) this.ui.floater('tapa!', this.stage.worldToScreen(p.x, p.y + 1.2).x, this.stage.worldToScreen(p.x, p.y + 1.2).y, 'accent');
    return hits;
  }

  onCrank(crank) {
    if (crank.active) return;
    crank.active = true;
    this.player.react('crankDone');
    crank.target = crank.angle + Math.PI * 3.2;
    crank.pulse = 0;
    audio.sfx('crank');
    this.stage.addShake(0.3);
    this.particles.burst('spark', crank.x, crank.y + 1, 14, {
      color: this.level.biome.accent,
      spread: 4,
      life: 0.6,
      directionless: true,
    });
    this.particles.ring(crank.x, crank.y + 1, 2.6, this.level.biome.accent, 0.4);
    this.level.crankDone += 1;
    const mech = crank.mechanism;
    if (mech?.type === 'gate' && mech.gate) {
      mech.gate.opening = true;
      setTimeout(() => audio.sfx('gate'), 260);
      const s = this.stage.worldToScreen(mech.gate.x + mech.gate.w / 2, mech.gate.y + mech.gate.h);
      this.ui.floater('portão aberto', s.x, s.y, '');
    } else if (mech?.type === 'bridge' && mech.bridge) {
      mech.bridge.active = true;
      setTimeout(() => audio.sfx('gate'), 260);
      const s = this.stage.worldToScreen(mech.bridge.x, mech.bridge.y + 1);
      this.ui.floater('ponte estendida', s.x, s.y, '');
    }
    const total = this.level.crankTotal;
    const done = this.level.crankDone;
    if (done >= total && !this.level.boss) {
      this.level.exit.ready = true;
      setTimeout(() => {
        audio.sfx('portal');
        this.ui.flash(0.3);
      }, 400);
      this.ui.floater('portal desperto', this.stage.worldToScreen(this.level.exit.x, this.level.exit.y + 2).x, this.stage.worldToScreen(this.level.exit.x, this.level.exit.y + 2).y, '');
    } else if (total > 0) {
      this.ui.floater(`manivelas ${done}/${total}`, this.stage.worldToScreen(this.player.x, this.player.y + 1.6).x, this.stage.worldToScreen(this.player.x, this.player.y + 1.6).y, '');
    }
  }

  onCrateBreak(crate, p) {
    if (crate.broken) return;
    crate.broken = true;
    crate.shake = 1;
    const idx = this.level.activeSolids.findIndex((s) => s.crate === crate);
    if (idx >= 0) this.level.activeSolids.splice(idx, 1);
    audio.sfx('break');
    this.stage.addShake(0.25);
    this.particles.burst('dust', crate.x + crate.w / 2, crate.y + crate.h / 2, 12, {
      color: this.level.biome.terrain.topShadow,
      spread: 4,
      life: 0.6,
      directionless: true,
    });
    const gained = crate.coins || 1;
    this.run.coins += gained * this.run.coinValue;
    this.particles.burst('glow', crate.x + crate.w / 2, crate.y + crate.h / 2, 6, {
      color: '#ffd27a',
      spread: 3,
      life: 0.6,
      grav: -1,
      directionless: true,
    });
    const s = this.stage.worldToScreen(crate.x + crate.w / 2, crate.y + 1);
    this.ui.floater(`+${gained * this.run.coinValue}`, s.x, s.y, '');
    this.ui.updateHud({
      hp: this.run.hp,
      maxHp: this.run.maxHp,
      coins: this.run.coins,
      floor: this.run.floor,
      biomeName: this.level.biome.name,
      relics: this.run.relics,
    });
  }

  onEnemyHit(enemy, dmg, dir, kind) {
    if (enemy.dead) return;
    if (kind === 'launch') {
      dmg = this.player.throwDmg || dmg;
      this.hitstop(0.06);
    } else if (kind === 'slam' || kind === 'tapa') {
      this.hitstop(0.035);
    }
    enemy.hp -= dmg;
    enemy.hurt = 0.25;
    this.player.react(enemy.hp <= 0 ? 'killEnemy' : 'hitEnemy');
    if (kind === 'launch' || kind === 'tapa') enemy.vx = dir * 7;
    audio.sfx('hurtEnemy');
    this.stage.addShake(0.2);
    const col = kind === 'slam' ? this.level.biome.terrain.top : this.level.biome.accent;
    this.particles.burst('spark', enemy.x, enemy.y, 12, {
      color: col,
      spread: 4.5,
      life: 0.45,
      directionless: true,
    });
    if (enemy.hp <= 0) {
      enemy.dead = true;
      enemy.deathT = 0;
      this.run.coins += this.run.coinValue;
      audio.sfx('break');
      this.particles.burst('dust', enemy.x, enemy.y, 16, {
        color: this.level.biome.hazard.dark,
        spread: 5,
        life: 0.7,
        directionless: true,
      });
      this.particles.ring(enemy.x, enemy.y, 2.6, this.level.biome.hazard.glow, 0.4);
      const s = this.stage.worldToScreen(enemy.x, enemy.y + 0.8);
      this.ui.floater('+1', s.x, s.y, '');
    }
  }

  onExit() {
    this.nextFloor();
  }

  // escape hatch: volta ao último checkpoint sem custo (tecla R)
  respawnAtCheckpoint() {
    const p = this.player;
    if (!p || p.dead || this.mode !== 'play') return;
    p.reset(p.respawn.x, p.respawn.y);
    p.invuln = 1.2;
    p.setExpression('hurt', 0.8);
    this.stage.snap(p.x, p.y + 1.2);
    this.particles.ring(p.x, p.y, 3, this.level.biome.accent, 0.5);
    audio.sfx('portal');
    this.showHint('voltando ao checkpoint (R)', 2.2);
  }

  fallIntoVoid() {
    const p = this.player;
    if (p.dead) return;
    audio.sfx('hurt');
    this.run.hp -= 1;
    this.ui.hurtFlash();
    this.stage.addShake(0.6);
    if (this.run.hp <= 0) {
      this.die();
      return;
    }
    p.reset(p.respawn.x, p.respawn.y);
    p.invuln = 1.4;
    p.setExpression('hurt', 1);
    this.ui.updateHud({
      hp: this.run.hp,
      maxHp: this.run.maxHp,
      coins: this.run.coins,
      floor: this.run.floor,
      biomeName: this.level.biome.name,
      relics: this.run.relics,
    });
    this.stage.snap(p.x, p.y + 1.2);
    this.particles.ring(p.x, p.y, 3, this.level.biome.accent, 0.5);
  }

  die() {
    if (this.mode === 'dead') return;
    this.mode = 'dead';
    this.player.dead = true;
    this.player.vy = 9;
    this.player.vx = (Math.random() - 0.5) * 4;
    this.ball.setExpression('dead');
    this.player.setExpression('dead', 99, 99);
    this.stage.addShake(1.2);
    audio.sfx('death');
    this.ui.hurtFlash();
    this.ui.flash(0.6);
    this.particles.burst('spark', this.player.x, this.player.y, 40, {
      color: this.level.biome.hazard.glow,
      spread: 9,
      life: 1.2,
      directionless: true,
    });
    this.saveBest();
    this.ui.setHud(false);
    setTimeout(() => {
      this.ui.showDeath(
        {
          floor: this.run.floor,
          coins: this.run.coins,
          relics: this.run.relics,
          onRestart: () => this.startRun(),
        },
        this.best,
      );
    }, 1100);
  }

  toggleMute() {
    this.muted = !this.muted;
    audio.setMuted(this.muted);
    const btn = document.querySelector('[data-mute]');
    if (btn) btn.classList.toggle('off', this.muted);
  }

  togglePause() {
    if (this.mode === 'play' || this.mode === 'intro') {
      this.mode = 'paused';
      this.ui.showPause({
        onResume: () => {
          this.ui.clearScreen();
          this.mode = 'play';
        },
        onRestart: () => this.startRun(),
        onMute: () => this.toggleMute(),
      });
    } else if (this.mode === 'paused') {
      this.ui.clearScreen();
      this.mode = 'play';
    }
  }

  /* ---------------------------------- laço ---------------------------------- */
  loop(now) {
    const raw = Math.max(0, (now - this.last) / 1000);
    const dt = Math.min(0.05, raw);
    this.watchQuality(raw);
    this.last = now;
    try {
      this.step(dt);
    } catch (err) {
      console.error('erro no laço:', err);
      window.dispatchEvent(new ErrorEvent('error', { error: err, message: err.message }));
      return;
    }
    requestAnimationFrame((t) => this.loop(t));
  }

  step(dt) {
    if (this.input.wasPressed('pause')) this.togglePause();
    if (this.input.wasPressed('mute')) this.toggleMute();
    // B: bancada de rampas (percurso de medição) / volta ao nível normal
    if (this.input.wasPressed('bench')) {
      this.bench = !this.bench;
      this.loadFloor(Math.max(0, this.run.floor - 1), {});
      this.showHint(this.bench ? 'BANCADA DE RAMPAS — B volta ao nível (T: indicadores)' : 'nível normal (B: bancada)', 3.2);
    }
    // T: indicadores de física (velocidade, estado, superfície, impulso)
    if (this.input.wasPressed('telemetry')) {
      this.telemetry = !this.telemetry;
      if (this.ui.setTelemetry) this.ui.setTelemetry(this.telemetry);
    }
    // 1..5: troca a sensação da bola ao vivo para se poder ESCOLHER a que fica
    for (let i = 1; i <= 5; i++) {
      if (this.input.wasPressed(`feel${i}`)) {
        const pf = setFeel(i - 1);
        this.showHint(`sensação ${pf.id}/5 · ${pf.name} — ${pf.pitch}`, 3.2);
      }
    }
    if (this.mode === 'play' && this.input.wasPressed('reset')) this.respawnAtCheckpoint();
    if (this.mode === 'title' && (this.input.wasPressed('confirm') || this.input.wasPressed('jump'))) {
      this.startRun();
    }
    this.update(dt);
    this.stage.updates(dt);
    this.stage.render();
    this.input.endFrame();
  }
}
