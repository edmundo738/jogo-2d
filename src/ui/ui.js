// Interface: HUD, telas (título, relíquias, morte, vitória, pausa), cinemáticas.
export class UI {
  constructor(root, opts = {}) {
    this.root = root;
    this.opts = opts;
    this.stage = opts.stage;
    this.input = opts.input;
    this.audio = opts.audio;
    this.screenEl = null;
    this.hud = null;
    this.floats = null;
    this.chargeEl = null;
    this.hintEl = null;
    this.bossEl = null;
    this.lastHeartCount = -1;
    this.buildHud();
    this.buildTouch();
    this.buildSpeedLines();
  }

  /* ---------------------------------- HUD ---------------------------------- */
  buildHud() {
    const hud = document.createElement('div');
    hud.className = 'hud';
    hud.innerHTML = `
      <div class="hud-top">
        <div class="hud-left">
          <div class="hearts" data-hearts></div>
          <div class="pill"><span class="coin-glyph"></span><span class="num" data-coins>0</span><span>moedas</span></div>
        </div>
        <div class="hud-right">
          <div class="pill"><span class="sigil-glyph"></span><span data-floor>Andar 1</span></div>
          <div class="floor-label" data-biome>Vila Sakura</div>
          <div class="relics" data-relics></div>
        </div>
      </div>
      <div class="charge" data-charge><div class="charge-fill" data-chargefill></div></div>
      <div class="hint" data-hint></div>
      <div class="hud-tools">
        <button class="icon-btn" data-mute title="Som (M)">♪</button>
        <button class="icon-btn" data-pause title="Pausa (Esc)">❚❚</button>
      </div>
    `;
    this.root.appendChild(hud);
    this.hud = hud;
    this.heartsEl = hud.querySelector('[data-hearts]');
    this.coinsEl = hud.querySelector('[data-coins]');
    this.floorEl = hud.querySelector('[data-floor]');
    this.biomeEl = hud.querySelector('[data-biome]');
    this.relicsEl = hud.querySelector('[data-relics]');
    this.chargeEl = hud.querySelector('[data-charge]');
    this.chargeFill = hud.querySelector('[data-chargefill]');
    this.hintEl = hud.querySelector('[data-hint]');
    hud.querySelector('[data-mute]').addEventListener('click', () => this.opts.onMute?.());
    hud.querySelector('[data-pause]').addEventListener('click', () => this.opts.onPause?.());

    this.floats = document.createElement('div');
    this.floats.className = 'floaters';
    this.root.appendChild(this.floats);

    // barra de vida do chefe
    this.bossEl = document.createElement('div');
    this.bossEl.style.cssText = `
      position:absolute;left:50%;top:78px;transform:translateX(-50%);
      width:min(420px,60vw);opacity:0;transition:opacity .4s ease;pointer-events:none;`;
    this.bossEl.innerHTML = `
      <div style="font-size:10px;letter-spacing:.34em;text-transform:uppercase;text-align:center;
        color:#ffd9e8;text-shadow:0 2px 8px #000;margin-bottom:5px">Rei Espinho</div>
      <div style="height:9px;border-radius:99px;background:rgba(12,4,18,.8);
        border:1px solid rgba(255,120,160,.55);overflow:hidden">
        <div data-bossfill style="height:100%;width:100%;background:linear-gradient(90deg,#ff9ad5,#ff2f6d);
          box-shadow:0 0 14px rgba(255,60,120,.8);transition:width .25s ease"></div>
      </div>`;
    this.root.appendChild(this.bossEl);
    this.bossFill = this.bossEl.querySelector('[data-bossfill]');

    // telemetria (tecla T): criada escondida, estilo próprio para não mexer no CSS
    this.telOn = false;
    this.telEl = document.createElement('div');
    this.telEl.style.cssText = 'position:absolute;left:12px;bottom:12px;padding:8px 10px;'
      + 'font:11px/1.45 ui-monospace,monospace;color:#d7f2ff;background:rgba(8,10,16,0.74);'
      + 'border:1px solid rgba(255,255,255,0.14);border-radius:6px;white-space:pre;'
      + 'display:none;pointer-events:none;z-index:30;letter-spacing:0.02em';
    (this.root || document.body).appendChild(this.telEl);

    this.rotateHint = document.createElement('div');
    this.rotateHint.className = 'rotate-hint';
    this.rotateHint.textContent = 'gire o dispositivo para jogar em paisagem';
    this.root.appendChild(this.rotateHint);
  }

  buildTouch() {
    if (!this.input?.touch?.enabled) return;
    const wrap = document.createElement('div');
    wrap.className = 'touch on';
    wrap.innerHTML = `
      <div class="touch-dpad">
        <div class="tbtn up" data-a="up">▲</div>
        <div class="tbtn left" data-a="left">◀</div>
        <div class="tbtn right" data-a="right">▶</div>
        <div class="tbtn down" data-a="down">▼</div>
      </div>
      <div class="touch-actions">
        <div class="tbig" data-a="jump">saltar</div>
        <div class="tbig launch" data-a="launch">lançar</div>
        <div class="tbig tapa" data-a="tapa">tapa</div>
      </div>`;
    this.root.appendChild(wrap);
    for (const btn of wrap.querySelectorAll('[data-a]')) {
      const action = btn.dataset.a;
      const on = (e) => {
        e.preventDefault();
        btn.classList.add('active');
        this.input.setVirtual(action, true);
      };
      const off = (e) => {
        e.preventDefault();
        btn.classList.remove('active');
        this.input.setVirtual(action, false);
      };
      btn.addEventListener('pointerdown', on);
      btn.addEventListener('pointerup', off);
      btn.addEventListener('pointercancel', off);
      btn.addEventListener('pointerleave', off);
    }
  }

  setHud(on) {
    this.hud.classList.toggle('on', on);
  }

  updateHud(state) {
    const { hp, maxHp, coins, floor, biomeName, relics } = state;
    if (this.lastHeartCount !== maxHp) {
      this.heartsEl.innerHTML = '';
      for (let i = 0; i < maxHp; i++) {
        const h = document.createElement('div');
        h.className = 'heart';
        this.heartsEl.appendChild(h);
      }
      this.lastHeartCount = maxHp;
    }
    const hearts = this.heartsEl.children;
    for (let i = 0; i < hearts.length; i++) {
      hearts[i].classList.toggle('empty', i >= hp);
    }
    if (coins !== this.lastCoins) {
      this.coinsEl.textContent = coins;
      this.coinsEl.classList.remove('bump');
      void this.coinsEl.offsetWidth;
      this.coinsEl.classList.add('bump');
      this.lastCoins = coins;
    }
    this.floorEl.textContent = `Andar ${floor}`;
    this.biomeEl.textContent = biomeName || '';
    const key = (relics || []).map((r) => r.id).join(',');
    if (key !== this._relicKey) {
      this._relicKey = key;
      this.relicsEl.innerHTML = '';
      for (const r of relics || []) {
        const d = document.createElement('div');
        d.className = 'relic';
        d.textContent = r.glyph;
        d.title = `${r.name} — ${r.desc}`;
        this.relicsEl.appendChild(d);
      }
    }
  }

  heartPulse(index) {
    const h = this.heartsEl.children[index];
    if (!h) return;
    h.classList.add('pop');
    setTimeout(() => h.classList.remove('pop'), 240);
  }

  charge(v, show) {
    this.chargeEl.classList.toggle('on', !!show);
    this.chargeFill.style.width = `${Math.round(v * 100)}%`;
  }

  /* ------------------- TELEMETRIA DE FÍSICA (tecla T) ------------------- */
  // Indicadores para MEDIR a jogar: velocidade, estado, superfície e o impulso
  // da última colisão (antes → depois). Ligado/desligado com T.
  setTelemetry(on) {
    this.telOn = !!on;
    if (!this.telEl) return;
    this.telEl.style.display = this.telOn ? 'block' : 'none';
  }

  telemetry(txt) {
    if (!this.telOn || !this.telEl || !txt) return;
    if (this.telEl.textContent !== txt) this.telEl.textContent = txt;
  }

  hint(text) {
    if (text) {
      if (this.hintEl.textContent !== text) this.hintEl.textContent = text;
      this.hintEl.classList.add('on');
      this._hintT = 0.1;
    }
  }

  tickHint(dt) {
    if (this._hintT !== undefined) {
      this._hintT -= dt;
      if (this._hintT <= 0) {
        this.hintEl.classList.remove('on');
        this._hintT = undefined;
      }
    }
  }

  floater(text, x, y, cls = '') {
    const el = document.createElement('div');
    el.className = `floater ${cls}`;
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    this.floats.appendChild(el);
    setTimeout(() => el.remove(), 950);
  }

  /* ------------------------------- speed lines ------------------------------- */

  /** listras radiais nas bordas do ecrã (efeito de velocidade) */
  buildSpeedLines() {
    const el = typeof document !== 'undefined' ? document.getElementById('fx-speed') : null;
    this.speedEl = el && el.getContext ? el : null;
    this.speedK = 0;
    this.speedT = 0;
    if (!this.speedEl) return;
    this.speedCtx = this.speedEl.getContext('2d');
    // ângulos fixos: se sortear a cada frame, o efeito "ferve" (taste ruim)
    this.speedRays = [];
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * Math.PI * 2 + (i % 2 ? 0.08 : -0.05);
      this.speedRays.push({ a, r: 0.52 + ((i * 37) % 100) / 150, len: 0.1 + ((i * 53) % 100) / 260 });
    }
    this.resizeSpeedLines();
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('resize', () => this.resizeSpeedLines());
    }
  }

  resizeSpeedLines() {
    if (!this.speedEl) return;
    const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    const w = (typeof window !== 'undefined' && window.innerWidth) || 1280;
    const h = (typeof window !== 'undefined' && window.innerHeight) || 720;
    this.speedEl.width = Math.round(w * dpr);
    this.speedEl.height = Math.round(h * dpr);
    this.speedDpr = dpr;
  }

  /**
   * k = 0..1 (intensidade). vy inclina as listras: caindo rápido, elas sobem.
   * Chamado a cada frame; desenha no canvas de overlay (barato).
   */
  speedLines(k = 0, vy = 0) {
    if (!this.speedEl) return;
    this.speedK = Math.max(k, this.speedK * 0.88);
    const g = this.speedCtx;
    const W = this.speedEl.width;
    const H = this.speedEl.height;
    g.clearRect(0, 0, W, H);
    const inten = this.speedK;
    if (inten < 0.03) return;
    this.speedT += 0.016;
    const cx = W / 2;
    const cy = H / 2;
    const R = Math.hypot(W, H) * 0.5;
    const tilt = Math.max(-0.45, Math.min(0.45, -vy * 0.03));
    g.save();
    g.translate(cx, cy);
    g.rotate(tilt);
    g.lineCap = 'round';
    for (let i = 0; i < this.speedRays.length; i++) {
      const ray = this.speedRays[i];
      const pulse = 0.65 + 0.35 * Math.sin(this.speedT * 9 + i * 1.7);
      const a = inten * 0.5 * pulse;
      if (a < 0.02) continue;
      const r0 = R * ray.r;
      const r1 = r0 + R * ray.len * (0.7 + inten * 1.5);
      g.strokeStyle = `rgba(255, 244, 224, ${a.toFixed(3)})`;
      g.lineWidth = (1 + inten * 2.2) * (this.speedDpr || 1);
      g.beginPath();
      g.moveTo(Math.cos(ray.a) * r0, Math.sin(ray.a) * r0);
      g.lineTo(Math.cos(ray.a) * r1, Math.sin(ray.a) * r1);
      g.stroke();
    }
    g.restore();
  }

  flash(strength = 0.55) {
    const el = document.getElementById('fx-flash');
    el.style.transition = 'none';
    el.style.opacity = String(strength);
    requestAnimationFrame(() => {
      el.style.transition = 'opacity .4s ease-out';
      el.style.opacity = '0';
    });
  }

  hurtFlash() {
    const el = document.getElementById('fx-hurt');
    el.style.transition = 'none';
    el.style.opacity = '1';
    requestAnimationFrame(() => {
      el.style.transition = 'opacity .55s ease-out';
      el.style.opacity = '0';
    });
  }

  setCinema(on) {
    document.body.classList.toggle('cinema', on);
  }

  bossBar(show, hp = 0, maxHp = 1) {
    this.bossEl.style.opacity = show ? '1' : '0';
    if (show) this.bossFill.style.width = `${Math.max(0, (hp / maxHp) * 100)}%`;
  }

  floorTitle(act, name, sub) {
    const el = document.createElement('div');
    el.className = 'floor-title show';
    el.innerHTML = `<div class="act">${act}</div><div class="name">${name}</div><div class="sub">${sub}</div>`;
    this.root.appendChild(el);
    setTimeout(() => el.remove(), 3300);
  }

  wipe(cb) {
    const el = document.createElement('div');
    el.className = 'wipe run';
    this.root.appendChild(el);
    setTimeout(() => {
      cb && cb();
    }, 360);
    setTimeout(() => el.remove(), 900);
  }

  /* ---------------------------------- telas ---------------------------------- */
  clearScreen() {
    if (this.screenEl) {
      const el = this.screenEl;
      el.classList.add('out');
      setTimeout(() => el.remove(), 320);
      this.screenEl = null;
    }
  }

  screen(html, after) {
    this.clearScreen();
    const el = document.createElement('div');
    el.className = 'screen';
    el.innerHTML = `<div class="panel">${html}</div>`;
    this.root.appendChild(el);
    this.screenEl = el;
    after && after(el);
    return el;
  }

  showTitle({ best, backend, onStart }) {
    this.screen(
      `
      <h1 class="title">BOUNCE<span>A BOLA VERMELHA</span></h1>
      <p class="lede" style="text-align:center;margin-top:18px">
        Um roguelite de plataforma <b>2.5D</b> desenhado em pixel art e renderizado com
        <b>${backend}</b>. Atravesse ${5} andares procedurais, gire manivelas, colete moedas
        e sobreviva aos blocos vivos pontiagudos.
      </p>
      <div class="keys">
        <div class="keyrow"><kbd>← →</kbd><span>correr</span></div>
        <div class="keyrow"><kbd>↑</kbd><span>saltar / escalar</span></div>
        <div class="keyrow"><kbd>↓</kbd><span>queda pesada</span></div>
        <div class="keyrow"><kbd>E</kbd><span>girar manivela</span></div>
        <div class="keyrow"><kbd>segure clique</kbd><span>mirar e lançar a bola</span></div>
        <div class="keyrow"><kbd>Esc</kbd><span>pausa</span></div>
      </div>
      <div class="panel-actions">
        <button class="btn" data-start>começar a descida</button>
        <span class="best">recorde: <b>${best ? `andar ${best.floor} · ${best.coins} moedas` : '—'}</b></span>
      </div>
      `,
      (el) => {
        el.querySelector('[data-start]').addEventListener('click', () => {
          this.audio.sfx('ui');
          onStart();
        });
      },
    );
  }

  showRelicChoice(relics, onPick) {
    const cards = relics
      .map(
        (r, i) => `
      <button class="card" data-i="${i}">
        <span class="rarity">${r.rarity || 'comum'}</span>
        <span class="glyph">${r.glyph}</span>
        <h3>${r.name}</h3>
        <p>${r.desc}</p>
      </button>`,
      )
      .join('');
    this.screen(
      `
      <h2>O andar se abre</h2>
      <p class="lede">A bola vermelha absorve uma relíquia. Escolha com sabedoria — a descida é longa.</p>
      <div class="cards">${cards}</div>
      `,
      (el) => {
        el.querySelectorAll('.card').forEach((c) => {
          c.addEventListener('click', () => {
            this.audio.sfx('relic');
            onPick(relics[Number(c.dataset.i)]);
          });
        });
      },
    );
  }

  showDeath({ floor, coins, relics, onRestart }, best) {
    this.screen(
      `
      <h2 style="color:#ff8fa6">A bola rachou</h2>
      <p class="lede">O andar ${floor} cobrou o preço. Mas ela sempre volta a rolar.</p>
      <div class="stats">
        <div class="stat"><div class="k">andar</div><div class="v">${floor}</div></div>
        <div class="stat"><div class="k">moedas</div><div class="v">${coins}</div></div>
        <div class="stat"><div class="k">relíquias</div><div class="v">${relics.length}</div></div>
      </div>
      <div class="panel-actions">
        <button class="btn" data-restart>tentar de novo</button>
        <span class="best">recorde: <b>${best ? `andar ${best.floor} · ${best.coins} moedas` : '—'}</b></span>
      </div>
      `,
      (el) => el.querySelector('[data-restart]').addEventListener('click', onRestart),
    );
  }

  showVictory({ floor, coins, relics, onRestart }, best) {
    this.screen(
      `
      <h2 style="color:#ffe9bd">O Núcleo silenciou</h2>
      <p class="lede">A bola vermelha atravessou os cinco andares e apagou o coração do Espinho.
      As pétalas voltaram a cair devagar.</p>
      <div class="stats">
        <div class="stat"><div class="k">andares</div><div class="v">${floor}</div></div>
        <div class="stat"><div class="k">moedas</div><div class="v">${coins}</div></div>
        <div class="stat"><div class="k">relíquias</div><div class="v">${relics.length}</div></div>
      </div>
      <div class="panel-actions">
        <button class="btn" data-restart>rolar de novo</button>
        <span class="best">recorde: <b>${best ? `andar ${best.floor} · ${best.coins} moedas` : '—'}</b></span>
      </div>
      `,
      (el) => el.querySelector('[data-restart]').addEventListener('click', onRestart),
    );
  }

  showPause({ onResume, onRestart, onMute }) {
    this.screen(
      `
      <h2>Pausa</h2>
      <p class="lede">Respire. As manivelas esperam.</p>
      <div class="panel-actions">
        <button class="btn" data-resume>continuar</button>
        <button class="btn ghost" data-restart>recomeçar a corrida</button>
        <button class="btn ghost" data-mute>som</button>
      </div>
      `,
      (el) => {
        el.querySelector('[data-resume]').addEventListener('click', onResume);
        el.querySelector('[data-restart]').addEventListener('click', onRestart);
        el.querySelector('[data-mute]').addEventListener('click', onMute);
      },
    );
  }
}
