// HUD + all full-screen cards (title, pause, level complete, game complete).
import { audio } from '../audio/audio.js';
import { formatTime } from '../game/constants.js';
import { sprite } from '../render/textures.js';

const $ = (sel) => document.querySelector(sel);

export class HUD {
  constructor() {
    this.root = $('#hud');
    this.overlay = $('#overlay');
    this.flashEl = $('#flash');
    this.root.innerHTML = `
      <div class="hud-row">
        <div>
          <div class="brand"><span class="dot"></span><span id="hud-brand">ARANHA-9</span></div>
          <div class="level-chip">
            <span class="n" id="hud-level-n">NÍVEL 1</span>
            <span class="t" id="hud-level-t">BOOT SEQUENCE</span>
          </div>
        </div>
        <div class="stats">
          <div class="pill" id="pill-gem"><span class="ic gem"></span><span id="hud-gems">0/0</span></div>
          <div class="pill" id="pill-disc"><span class="ic disc"></span><span id="hud-discs">0/0</span></div>
          <div class="pill" id="pill-key" style="display:none"><span class="ic key"></span><span id="hud-keys">0/0</span></div>
          <div class="pill" id="pill-time"><span id="hud-time">0:00.0</span></div>
        </div>
      </div>
      <div style="display:flex; flex-direction:column; gap:10px; align-items:center;">
        <div class="hint" id="hud-hint"></div>
        <div class="keys">
          <span><kbd>A</kbd><kbd>D</kbd> andar</span>
          <span><kbd>ESPAÇO</kbd> pular / salto duplo</span>
          <span><kbd>R</kbd> reiniciar</span>
          <span><kbd>M</kbd> som</span>
          <span><kbd>ESC</kbd> pausa</span>
        </div>
      </div>
    `;
    this.gemsEl = $('#hud-gems');
    this.discsEl = $('#hud-discs');
    this.keysEl = $('#hud-keys');
    this.keyPill = $('#pill-key');
    this.timeEl = $('#hud-time');
    this.levelN = $('#hud-level-n');
    this.levelT = $('#hud-level-t');
    this.hintEl = $('#hud-hint');
    this.pillGem = $('#pill-gem');
    this.pillDisc = $('#pill-disc');
    this.hintTimer = 0;
    this.menuIndex = 0;
  }

  setLevel(index, level, gems, discs, keys) {
    this.levelN.textContent = `NÍVEL ${index + 1} / 5`;
    this.levelT.textContent = level.name;
    this.gemsEl.textContent = `0/${gems}`;
    this.discsEl.textContent = `0/${discs}`;
    if (keys > 0) {
      this.keyPill.style.display = '';
      this.keysEl.textContent = `0/${keys}`;
    } else {
      this.keyPill.style.display = 'none';
    }
    this.showHint(level.hint, 7);
  }

  updateStats({ gems, gemTotal, discs, discTotal, keys, keyTotal, time }) {
    this.gemsEl.textContent = `${gems}/${gemTotal}`;
    this.discsEl.textContent = `${discs}/${discTotal}`;
    if (keyTotal > 0) this.keysEl.textContent = `${keys}/${keyTotal}`;
    this.timeEl.textContent = formatTime(time);
  }

  pop(kind) {
    const el = kind === 'gem' ? this.pillGem : kind === 'disc' ? this.pillDisc : this.keyPill;
    el.classList.add('pop');
    setTimeout(() => el.classList.remove('pop'), 160);
  }

  showHint(text, seconds = 5) {
    if (!text) return;
    this.hintEl.innerHTML = text;
    this.hintEl.classList.remove('hidden');
    this.hintTimer = seconds;
  }

  update(dt) {
    if (this.hintTimer > 0) {
      this.hintTimer -= dt;
      if (this.hintTimer <= 0) this.hintEl.classList.add('hidden');
    }
  }

  screenFlash(color = '#fff', amount = 0.4, ms = 90) {
    this.flashEl.style.background = color;
    this.flashEl.style.transition = 'opacity 0ms';
    this.flashEl.style.opacity = String(amount);
    requestAnimationFrame(() => {
      this.flashEl.style.transition = `opacity ${ms}ms ease-out`;
      this.flashEl.style.opacity = '0';
    });
  }

  hide() { this.root.style.opacity = '0'; this.root.style.transition = 'opacity .3s'; }
  show() { this.root.style.opacity = '1'; }

  clearOverlay() {
    this.overlay.classList.remove('show');
    this.overlay.innerHTML = '';
  }

  /* ---------------------------------------------------------- title */
  showTitle(onStart, best = {}, onSelectLevel = null) {
    this._onSelectLevel = onSelectLevel;
    const art = document.createElement('canvas');
    art.width = 320; art.height = 200;
    const ctx = art.getContext('2d');
    const img = new Image();
    img.onload = () => {
      // little bouncing robot on the title card
      let t = 0;
      const draw = () => {
        if (!art.isConnected) return;
        ctx.clearRect(0, 0, 320, 200);
        const bob = Math.sin(t * 0.06) * 6;
        const sc = 1 + Math.sin(t * 0.12) * 0.02;
        ctx.save();
        ctx.translate(160, 112 + bob);
        ctx.scale(sc, sc);
        ctx.globalAlpha = 0.35;
        ctx.fillStyle = '#000';
        ctx.beginPath();
        ctx.ellipse(0, 54 - bob, 54, 12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.drawImage(img, -80, -84, 160, 160);
        ctx.restore();
        t += 1;
        requestAnimationFrame(draw);
      };
      draw();
    };
    img.src = sprite('robot').image.toDataURL();

    this.overlay.innerHTML = `
      <div class="card">
        <div class="title-art"></div>
        <div style="text-align:center">
          <div class="eyebrow">protocolo de fuga · setor 7</div>
          <h1>ARANHA-9</h1>
          <p style="margin-top:10px">Um mini robô de manutenção acordou no ninho errado. Use suas oito pernas,
          resolva os puzzles, evite as armadilhas e <b style="color:#ffd166">fuja</b>.</p>
        </div>
        <div class="stat-grid">
          <div class="stat gold"><div class="v">${best.discs ?? 0}</div><div class="k">discos</div></div>
          <div class="stat cyan"><div class="v">${best.gems ?? 0}</div><div class="k">cristais</div></div>
          <div class="stat green"><div class="v">${best.levels ?? 0}/5</div><div class="k">setores</div></div>
        </div>
        <button class="btn" id="btn-start">▸ ${(best.levels ?? 0) > 0 ? 'CONTINUAR PROTOCOLO' : 'INICIAR PROTOCOLO'}</button>
        <div class="badge-row" id="level-select"></div>
        <button class="btn ghost" id="btn-howto" style="margin-top:8px">COMO JOGAR</button>
      </div>
    `;
    this.overlay.querySelector('.title-art').appendChild(art);
    this.overlay.classList.add('show');
    audio.startMusic();
    $('#btn-start').onclick = () => { audio.uiSelect(); onStart(); };
    const unlocked = Math.min(5, Math.max(1, (best.levels ?? 0) + 1));
    if (onSelectLevel && unlocked > 1) {
      const box = $('#level-select');
      box.innerHTML = '<span class="badge" style="align-self:center">setores</span>';
      for (let i = 0; i < 5; i++) {
        const b = document.createElement('button');
        b.className = 'badge' + (i < unlocked ? ' on' : '');
        b.style.cursor = i < unlocked ? 'pointer' : 'not-allowed';
        b.style.background = 'transparent';
        b.style.font = 'inherit';
        b.textContent = String(i + 1).padStart(2, '0');
        if (i < unlocked) {
          b.onclick = () => { audio.uiSelect(); onSelectLevel(i); };
        }
        box.appendChild(b);
      }
    }
    $('#btn-howto').onclick = () => {
      audio.uiSelect();
      this.showHowTo(() => this.showTitle(onStart, best));
    };
  }

  showHowTo(back) {
    this.overlay.innerHTML = `
      <div class="card">
        <div class="eyebrow">manual do operador</div>
        <h2>Como jogar</h2>
        <p style="margin-bottom:10px">Você é <b>ARANHA-9</b>, um bot com oito pernas articuladas. Elas
        se plantam sozinhas no cenário — até em paredes e tetos.</p>
        <div class="badge-row">
          <span class="badge on">A D / ◀ ▶ — andar</span>
          <span class="badge on">ESPAÇO — pular · 2× no ar</span>
          <span class="badge on">parede + ESPAÇO — wall jump</span>
        </div>
        <p style="margin-top:14px">Objetivos:</p>
        <div class="badge-row" style="justify-content:flex-start">
          <span class="badge">cristais = velocidade</span>
          <span class="badge">discos = segredos</span>
          <span class="badge">botões / placas = grades</span>
          <span class="badge">caixas = peso e cobertura</span>
        </div>
        <p style="margin-top:14px">Cuidado: espinhos, ácido, espuma e os caçadores vermelhos.
        Quebre a linha de visão atrás das caixas. Pule na cabeça deles para atordoar.</p>
        <button class="btn gold" id="btn-back">ENTENDI</button>
      </div>
    `;
    this.overlay.classList.add('show');
    $('#btn-back').onclick = () => { audio.uiSelect(); back(); };
  }

  /* ---------------------------------------------------------- pause */
  showPause({ onResume, onRestart, onMenu, muted }) {
    this.overlay.innerHTML = `
      <div class="card">
        <div class="pause-title">PROTOCOLO EM ESPERA</div>
        <h2>Pausa</h2>
        <p>O ninho espera. Respire.</p>
        <div class="row">
          <button class="btn" id="btn-resume">CONTINUAR</button>
          <button class="btn ghost" id="btn-mute">${muted ? 'SOM OFF' : 'SOM ON'}</button>
        </div>
        <div class="badge-row" style="justify-content:flex-start; margin:6px 0 2px">
          <span class="badge on">A D — andar</span>
          <span class="badge on">ESPAÇO — pulo duplo</span>
          <span class="badge on">parede + ESPAÇO — wall jump</span>
          <span class="badge on">R — reiniciar</span>
        </div>
        <div class="row">
          <button class="btn ghost" id="btn-restart">REINICIAR NÍVEL</button>
          <button class="btn ghost" id="btn-menu">MENU</button>
        </div>
      </div>
    `;
    this.overlay.classList.add('show');
    const b = (id) => $('#' + id);
    b('btn-resume').onclick = () => { audio.uiSelect(); onResume(); };
    b('btn-restart').onclick = () => { audio.uiSelect(); onRestart(); };
    b('btn-menu').onclick = () => { audio.uiSelect(); onMenu(); };
    b('btn-mute').onclick = (e) => {
      audio.setMuted(!audio.muted);
      e.currentTarget.textContent = audio.muted ? 'SOM OFF' : 'SOM ON';
    };
  }

  /* ---------------------------------------------------------- level complete */
  showLevelComplete(data, { onNext, onRestart, onMenu, isLast }) {
    const perfect = data.gems === data.gemTotal && data.discs === data.discTotal;
    this.overlay.innerHTML = `
      <div class="card">
        <div class="eyebrow">setor ${String(data.index + 1).padStart(2, '0')} neutralizado</div>
        <h2 style="margin-top:6px">${isLast ? 'NINHO ESCAPADO' : 'SETOR LIMPO'}</h2>
        <p>${perfect ? 'Coleta perfeita. O ninho sentiu.' : 'Você saiu inteiro. Por enquanto.'}</p>
        <div class="stat-grid">
          <div class="stat gold"><div class="v">${data.discs}/${data.discTotal}</div><div class="k">discos</div></div>
          <div class="stat cyan"><div class="v">${data.gems}/${data.gemTotal}</div><div class="k">cristais</div></div>
          <div class="stat green"><div class="v">${formatTime(data.time)}</div><div class="k">tempo</div></div>
        </div>
        <div class="badge-row">
          ${data.combo >= 4 ? `<span class="badge on">combo x${data.combo}</span>` : ''}
          ${data.deaths === 0 ? `<span class="badge on">sem quedas</span>` : `<span class="badge">${data.deaths} recomeços</span>`}
          ${perfect ? `<span class="badge on">coleta perfeita</span>` : ''}
        </div>
        <div class="stat" style="text-align:center; margin:14px 0">
          <div class="v" id="score-count" style="font-size:30px; color:${perfect ? '#ffd166' : '#6ff2ff'}">0 pts</div>
          <div class="k">pontuação do setor</div>
        </div>
        ${isLast
          ? `<button class="btn gold" id="btn-done">▸ FINAL</button>`
          : `<button class="btn" id="btn-next">▸ PRÓXIMO SETOR</button>
             <button class="btn ghost" id="btn-retry">REPETIR</button>`}
      </div>
    `;
    this.overlay.classList.add('show');
    this.overlay.querySelector('.card').style.animation = 'rise .5s cubic-bezier(.2,.9,.3,1.2)';
    // count the score up: cheap dopamine, big payoff
    const el = this.overlay.querySelector('#score-count');
    const target = data.score;
    const t0 = performance.now();
    const step = () => {
      if (!el || !el.isConnected) return;
      const k = Math.min(1, (performance.now() - t0) / 900);
      const eased = 1 - Math.pow(1 - k, 3);
      el.textContent = `${Math.round(target * eased)} pts`;
      if (k < 1) requestAnimationFrame(step);
      else {
        el.animate?.([{ transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' });
      }
    };
    requestAnimationFrame(step);
    if (isLast) $('#btn-done').onclick = () => { audio.uiSelect(); onMenu(); };
    else {
      $('#btn-next').onclick = () => { audio.uiSelect(); onNext(); };
      $('#btn-retry').onclick = () => { audio.uiSelect(); onRestart(); };
    }
  }

  showWin(data, { onMenu }) {
    this.overlay.innerHTML = `
      <div class="card">
        <div class="eyebrow">transmissão recebida</div>
        <h1 style="font-size:40px">FUGIU.</h1>
        <p>Depois de 5 setores, a ARANHA-9 viu algo que não era paredes: o céu. Seja bem-vindo ao lado de fora, pequeno.</p>
        <div class="stat-grid">
          <div class="stat gold"><div class="v">${data.discs}</div><div class="k">discos</div></div>
          <div class="stat cyan"><div class="v">${data.gems}</div><div class="k">cristais</div></div>
          <div class="stat green"><div class="v">${formatTime(data.time)}</div><div class="k">tempo total</div></div>
        </div>
        <div class="badge-row">
          <span class="badge on">8 pernas funcionando</span>
          <span class="badge on">0 armadilhas fatais</span>
          <span class="badge on">${data.deaths} recomeços</span>
        </div>
        <button class="btn gold" id="btn-menu">VOLTAR AO INÍCIO</button>
      </div>
    `;
    this.overlay.classList.add('show');
    $('#btn-menu').onclick = () => { audio.uiSelect(); onMenu(); };
  }
}
