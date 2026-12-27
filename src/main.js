import { Game } from './game/game.js';
import { audio } from './core/audio.js';

const canvas = document.getElementById('stage');
vigiarConsola();

// reporta o erro para o dev server (grava em .vite-errors.log) — só em dev
function report(kind, err) {
  try {
    if (!import.meta.env || !import.meta.env.DEV) return;
    const payload = {
      kind,
      msg: String((err && err.message) || err || ''),
      stack: String((err && err.stack) || '').split('\n').slice(0, 8).join(' | '),
      ua: navigator.userAgent,
      hasGPU: !!(navigator.gpu),
    };
    fetch('/__log', { method: 'POST', body: JSON.stringify(payload), keepalive: true }).catch(() => {});
  } catch {}
}

// erros que o three escreve na consola (ex.: shader WGSL inválido) não passam
// pelo window.onerror — este gancho apanha-os, com deduplicação e limite.
function vigiarConsola() {
  try {
    if (!import.meta.env || !import.meta.env.DEV) return;
    const vistos = new Set();
    const original = console.error.bind(console);
    console.error = (...args) => {
      original(...args);
      try {
        const txt = args.map((a) => String((a && a.message) || a)).join(' ');
        const chave = txt.slice(0, 120);
        if (vistos.size >= 8 || vistos.has(chave)) return;
        vistos.add(chave);
        report('console', new Error(txt));
      } catch {}
    };
    window.addEventListener('error', (e) => report('window', e.error || e.message));
    window.addEventListener('unhandledrejection', (e) => report('promise', e.reason));
  } catch {}
}

function fail(err) {
  console.error(err);
  report('boot-fail', err);
  const boot = document.getElementById('boot');
  if (!boot) return;
  boot.classList.remove('gone');
  const msg = String((err && err.message) || err || 'erro desconhecido');
  const stack = String((err && err.stack) || '').split('\n').slice(0, 6).join('\n');
  boot.innerHTML = `
    <div class="boot-mark">BOUNCE</div>
    <div class="boot-sub" style="max-width:640px;text-align:center;line-height:1.7">
      Não foi possível iniciar o renderizador.<br>
      Abra no Chrome/Edge recente (WebGPU) ou em um navegador com WebGL2.<br>
      <span style="opacity:.6">${msg}</span>
      <details style="margin-top:10px;opacity:.55;text-align:left">
        <summary style="cursor:pointer">detalhes técnicos</summary>
        <pre style="white-space:pre-wrap;font:11px/1.5 ui-monospace,monospace;margin:6px 0 0">${stack || '(sem stack)'}</pre>
      </details>
      <button id="boot-retry" style="margin-top:14px;padding:8px 16px;border-radius:999px;border:1px solid rgba(255,200,150,.5);background:rgba(255,200,150,.12);color:#ffe6cc;font:inherit;cursor:pointer">tentar de novo</button>
    </div>`;
  const retry = document.getElementById('boot-retry');
  if (retry) retry.addEventListener('click', () => location.reload());
}

// WebAudio só nasce de um gesto do usuário
const unlock = () => {
  audio.unlock();
  window.removeEventListener('pointerdown', unlock);
  window.removeEventListener('keydown', unlock);
};
window.addEventListener('pointerdown', unlock);
window.addEventListener('keydown', unlock);

// erros em tempo de execução aparecem na tela (em vez de congelar em silêncio)
let erroMostrado = false;
function runtimeError(err) {
  console.error(err);
  report('runtime-error', err);
  if (erroMostrado) return;
  erroMostrado = true;
  const box = document.createElement('div');
  box.style.cssText = `
    position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:99;
    max-width:min(760px,92vw);padding:12px 18px;border-radius:12px;
    background:rgba(40,8,22,.94);border:1px solid rgba(255,110,140,.6);
    color:#ffe0e8;font:12px/1.6 ui-monospace,monospace;white-space:pre-wrap;
    box-shadow:0 12px 40px rgba(0,0,0,.6);`;
  box.textContent = `erro: ${err && err.message ? err.message : err}`;
  document.body.appendChild(box);
}
window.addEventListener('error', (e) => runtimeError(e.error || e.message));
window.addEventListener('unhandledrejection', (e) => runtimeError(e.reason));

let game = null;
try {
  game = new Game(canvas);
  window.__bounce = game;
} catch (err) {
  fail(err);
}
if (game) Promise.resolve().then(() => game.init()).catch(fail);
