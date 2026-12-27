// SUÍTE 23 — ARRANQUE: a UI e os módulos de entrada não podem explodir.
// Foi exactamente esta classe de erro ("root is not defined") que deixou o jogo
// sem arrancar no browser sem nenhum teste vermelho.
import { installDom } from './dom.mjs';
installDom();
let ok = 0, falhas = 0;
const t = (n, c, d = '') => { if (c) { ok++; console.log('ok   ' + n + (d ? '  ' + d : '')); } else { falhas++; console.log('FALHA ' + n + '  ' + d); } };

const { UI } = await import('../src/ui/ui.js');
const root = document.createElement('div');
const stage = { worldToScreen: () => ({ x: 0, y: 0 }), addShake: () => {} };
const input = { isDown: () => false, wasPressed: () => false, wasReleased: () => false };
let ui = null;
try {
  ui = new UI(root, { stage, input, audio: { play() {}, setMuted() {} }, onMute() {}, onPause() {} });
  t('UI constrói sem rebentar (HUD, toque, linhas de velocidade)', true);
} catch (e) {
  t('UI constrói sem rebentar', false, e.message);
}
if (ui) {
  t('HUD existe e foi pendurado na raiz', !!ui.hud && root.children.some((c) => c === ui.hud));
  // a lista NÃO é escrita à mão: sai do próprio game.js (this.ui.X(...))
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../src/game/game.js', import.meta.url), 'utf8') + fs.readFileSync(new URL('../src/game/player.js', import.meta.url), 'utf8');
  const api = [...new Set([...src.matchAll(/this\.ui\.([a-zA-Z_]+)\(/g)].map((m) => m[1]))];
  const faltam = api.filter((k) => typeof ui[k] !== 'function');
  t('API que o Game chama existe toda (' + api.length + ' métodos usados)', faltam.length === 0, faltam.join(',') || 'nenhum em falta');
  try {
    ui.updateHud({ hearts: 3, coins: 7, floor: 3, biome: 'Céu', relics: [] });
    ui.setTelemetry(true);
    ui.telemetry('v 7.6  chão  RAMPA');
    ui.telemetry('v 7.6  chão  RAMPA');
    ui.floater('+1', 10, 10, '#fff');
    ui.flash('#fff', 0.2);
    ui.hint('teste', 0.5);
    t('telemetria e avisos correm sem lançar', true);
  } catch (e) {
    t('telemetria e avisos correm sem lançar', false, e.message);
  }
  t('telemetria liga e desliga', (() => {
    try { ui.setTelemetry(false); ui.setTelemetry(true); return true; } catch { return false; }
  })());
}

// módulos de jogo: importar não pode falhar (erros de import passam despercebidos)
for (const m of ['game/physics.js', 'game/ballbody.js', 'game/player.js', 'game/refino.js', 'game/feel-profile.js', 'game/testbench.js', 'game/levelgen.js', 'core/input.js', 'game/ball.js', 'art/ballskin.js']) {
  try { await import('../src/' + m); t('importa ' + m, true); }
  catch (e) { t('importa ' + m, false, e.message); }
}
console.log(falhas ? `ARRANQUE: ${falhas} FALHAS` : `ARRANQUE OK (${ok})`);
process.exit(falhas ? 1 : 0);
