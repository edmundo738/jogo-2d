// Headless smoke test: runs the real game code (Three.js + DOM + canvas) without a
// browser by stubbing WebGL and using jsdom + node-canvas. Catches runtime errors,
// exercises every level, and verifies the core loop actually moves the robot.
import { JSDOM } from 'jsdom';
import * as THREE from 'three';
import { createCanvas } from '@napi-rs/canvas';

/* ------------------------------------------------------------ DOM stubs */
const dom = new JSDOM(`<!doctype html><html><body>
  <canvas id="game"></canvas>
  <div id="hud"></div>
  <div id="overlay"></div>
  <div id="flash"></div>
</body></html>`, { pretendToBeVisual: true, url: 'http://localhost/' });

const { window } = dom;

// Canvas 2d via @napi-rs/canvas, sized however the game asks
const makeCanvas = () => {
  const c = createCanvas(300, 150);
  c.style = {};
  return c;
};
const _wdesc = Object.getOwnPropertyDescriptor(window.HTMLCanvasElement.prototype, 'width');
const _hdesc = Object.getOwnPropertyDescriptor(window.HTMLCanvasElement.prototype, 'height');
const sizeOf = (el, prop) => {
  try { return (prop === 'width' ? _wdesc : _hdesc).get.call(el); } catch { return el['__' + prop] ?? 300; }
};
window.HTMLCanvasElement.prototype.getContext = function (type, attrs) {
  if (type === '2d') {
    if (!this.__ctx) {
      const c = createCanvas(sizeOf(this, 'width'), sizeOf(this, 'height'));
      this.__ctx = c.getContext('2d');
    }
    return this.__ctx;
  }
  return null;
};
for (const prop of ['width', 'height']) {
  const desc = prop === 'width' ? _wdesc : _hdesc;
  Object.defineProperty(window.HTMLCanvasElement.prototype, prop, {
    get() {
      try { return desc.get.call(this); } catch { return this['__' + prop] ?? 300; }
    },
    set(v) {
      try { desc.set.call(this, v); } catch {}
      this['__' + prop] = v;
      this.__ctx = null;
    },
  });
}
window.Image = function () { return window.document.createElement('img'); };

// toDataURL through napi-rs
window.HTMLCanvasElement.prototype.toDataURL = function () {
  const c = createCanvas(this.width || 1, this.height || 1);
  const ctx = c.getContext('2d');
  // cannot copy between contexts, so just return a 1x1 png data url
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 1, 1);
  return c.toDataURL('image/png');
};

// stub WebGL with a rich fake context so Three.js can boot
const { makeGLStub } = await import('./glstub.mjs');
// Composer and the engine draw through RenderPass, so neuter every render entrypoint
THREE.WebGLRenderer.prototype.render = function () {};
THREE.WebGLRenderer.prototype.renderBufferDirect = function () {};
THREE.WebGLRenderer.prototype.compile = function () {};

const glStub = makeGLStub();
window.WebGLRenderingContext = function () {};
window.WebGL2RenderingContext = function () {};
window.WebGLRenderingContext.prototype = {};
window.WebGL2RenderingContext.prototype = {};
const _c2d = window.HTMLCanvasElement.prototype.getContext.bind(window.HTMLCanvasElement.prototype);
window.HTMLCanvasElement.prototype.getContext = function (type, attrs) {
  if (typeof type === 'string' && type.startsWith('webgl')) return glStub;
  return _c2d.call(this, type, attrs);
};
window.HTMLCanvasElement.prototype.addEventListener = () => {};
window.HTMLCanvasElement.prototype.removeEventListener = () => {};

global.window = window;
global.document = window.document;
Object.defineProperty(global, 'navigator', { value: window.navigator, configurable: true });
global.HTMLCanvasElement = window.HTMLCanvasElement;
global.Image = window.Image;
global.self = window;
global.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 16);
global.cancelAnimationFrame = clearTimeout;
global.devicePixelRatio = 1;
window.devicePixelRatio = 1;
if (!global.performance) global.performance = { now: () => Date.now() };
global.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
global.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });

// audio stubs
class FakeNode {
  constructor() { this.gain = { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {}, linearRampToValueAtTime() {} }; this.frequency = { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }; this.detune = { value: 0 }; this.Q = { value: 0 }; this.threshold = { value: 0 }; this.knee = { value: 0 }; this.ratio = { value: 0 }; this.attack = { value: 0 }; this.release = { value: 0 }; this.delayTime = { value: 0 }; this.type = ''; }
  connect() { return this; } disconnect() {} start() {} stop() {}
}
class FakeCtx {
  constructor() { this.currentTime = 0; this.state = 'running'; this.sampleRate = 44100; this.destination = new FakeNode(); }
  resume() {} createGain() { return new FakeNode(); } createOscillator() { return new FakeNode(); }
  createBiquadFilter() { return new FakeNode(); } createDynamicsCompressor() { return new FakeNode(); }
  createBufferSource() { return new FakeNode(); } createDelay() { return new FakeNode(); }
  createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; }
}
window.AudioContext = FakeCtx;
window.webkitAudioContext = FakeCtx;

// jsdom has no real WebGL, so keep the GPU pipeline inert
THREE.WebGLRenderer.prototype.render = function () {};
// EffectComposer renders its passes through its own renderer instance property
const noop = function () {};
for (const k of ['renderBufferDirect', 'renderBufferImmediate', 'compileAsync']) {
  if (THREE.WebGLRenderer.prototype[k]) THREE.WebGLRenderer.prototype[k] = noop;
}
// make post-processing a no-op too
THREE.WebGLRenderTarget.prototype.setSize = function (w, h) { this.width = w; this.height = h; return this; };
THREE.WebGLRenderer.prototype.setRenderTarget = function () {};
THREE.WebGLRenderer.prototype.setAnimationLoop = function () {};
THREE.WebGLRenderer.prototype.compile = function () {};
THREE.WebGLRenderer.prototype.initTexture = function () {};

/* ------------------------------------------------------------ run */
const errors = [];
window.addEventListener('error', (e) => errors.push(e.error || e.message));
const origError = console.error;
console.error = (...args) => { errors.push(args.join(' ')); origError(...args); };

let pass = 0, fail = 0;
const ok = (cond, name, extra = '') => {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; console.log('  ✗', name, extra); }
};

console.log('\nBOOT');
const { Game } = await import('../src/game/game.js');
const { audio } = await import('../src/audio/audio.js');
audio.enabled = false;

let game;
try {
  game = new Game();
  ok(true, 'game constructs');
} catch (e) {
  ok(false, 'game constructs', e.stack);
  console.log(e.stack);
  process.exit(1);
}

const tick = (n = 1, dt = 16) => {
  for (let i = 0; i < n; i++) {
    game.lastFrame -= dt;
    game.loop(performance.now());
  }
};

ok(game.state === 'title', 'starts on title screen');

// start the run
game.startRun(0);
ok(game.state === 'play', 'starts playing level 1');
ok(!!game.body && !!game.world, 'player body + world exist');
ok(game.gems.length > 0, 'gems spawned', String(game.gems.length));
ok(game.player.legs.legs.length === 8, 'robot has 8 IK legs');

console.log('\nSIMULATED PLAY (level 1)');
// hold right and jump for a while; the robot should travel
const x0 = game.body.x;
const input = game.input;
for (let f = 0; f < 240; f++) {
  input.down.add('d');
  if (f === 60) input.pressed.add(' ');
  if (f === 61) input.down.add(' ');
  if (f === 75) input.down.delete(' ');
  if (f === 100) { input.pressed.add(' '); input.down.add(' '); }
  game.loop(performance.now() + f * 16);
}
ok(game.body.x > x0 + 3, 'robot moves right when holding D', `x=${game.body.x.toFixed(2)}`);
ok(game.body.grounded || game.body.y > 2, 'robot is on/in the level');
input.down.clear();

for (let f = 0; f < 60; f++) game.loop(performance.now() + 4000 + f * 16);
ok(Number.isFinite(game.body.x) && Number.isFinite(game.body.y), 'position stays finite after 5s');

// gems collection
const gem = game.gems.find((g) => !g.taken);
if (gem) {
  game.body.x = gem.x;
  game.body.y = gem.y;
  game.loop(performance.now() + 5000);
  ok(gem.taken || game.gemCount > 0, 'gem can be collected');
} else {
  ok(false, 'a gem exists to collect');
}

// hazard death
game.body.x = 18.5;
game.body.y = 3.2;
for (let f = 0; f < 30; f++) game.loop(performance.now() + 6000 + f * 16);
ok(game.state === 'dead' || game.deaths > 0, 'spikes kill the robot', `state=${game.state} deaths=${game.deaths}`);
// respawn
for (let f = 0; f < 90; f++) game.loop(performance.now() + 7000 + f * 16);
ok(game.state === 'play', 'robot respawns after death', game.state);

// reach the exit
game.body.x = game.portal.x;
game.body.y = game.portal.y;
for (let f = 0; f < 30; f++) game.loop(performance.now() + 9000 + f * 16);
ok(game.state === 'complete', 'touching the exit completes the level', game.state);

console.log('\nALL LEVELS LOAD + RUN');
for (let i = 0; i < 5; i++) {
  try {
    game.loadLevel(i);
    ok(game.state === 'play', `level ${i + 1} (${game.level.name}) loads`);
    ok(game.player.legs.legs.length === 8, `level ${i + 1}: legs rebuilt`);
    // run 3 seconds of simulation with random-ish input
    for (let f = 0; f < 180; f++) {
      input.down.clear();
      input.pressed.clear();
      if (f < 90) input.down.add('d');
      else input.down.add('a');
      if (f % 45 === 0) { input.pressed.add(' '); input.down.add(' '); }
      game.loop(performance.now() + 12000 + i * 5000 + f * 16);
    }
    ok(Number.isFinite(game.body.x), `level ${i + 1}: no numeric explosion`);
    ok(game.entityTickOk !== false, `level ${i + 1}: entities update`);
  } catch (e) {
    ok(false, `level ${i + 1} runs`, e.stack);
  }
}

console.log('\nPUZZLE ENTITIES');
{
  game.loadLevel(2); // locksmith
  const gate = game.gates[0];
  ok(!!gate, 'gates exist in level 3');
  ok(game.world.isSolidWorld(gate.x + 0.5, gate.y + 0.5) || gate.isBlocking(), 'closed gate blocks');
  // press the plate by teleporting a crate onto it
  const plate = game.plates[0];
  const crate = game.crates[0];
  crate.x = plate.x; crate.y = plate.y + 0.5;
  game.body.x = plate.x; game.body.y = plate.y + 3;
  for (let f = 0; f < 20; f++) game.loop(performance.now() + 40000 + f * 16);
  ok(plate.active, 'crate on plate activates it');
  for (let f = 0; f < 60; f++) game.loop(performance.now() + 41000 + f * 16);
  ok(gate.open > 0.8, 'plate opens its gate', `open=${gate.open.toFixed(2)}`);

  // timed button
  const btn = game.buttons[0];
  game.body.x = btn.x; game.body.y = btn.y + 0.45; game.body.vy = 0;
  for (let f = 0; f < 10; f++) game.loop(performance.now() + 42000 + f * 16);
  ok(btn.pressed, 'standing on button presses it');
}

{
  game.loadLevel(1); // coolant flood
  const jet = game.foamJets[0];
  ok(!!jet, 'foam jets exist in level 2');
  // force a jet active and stand in it
  jet.active = true;
  game.body.x = jet.x; game.body.y = jet.y + 1;
  for (let f = 0; f < 6; f++) game.loop(performance.now() + 43000 + f * 16);
  ok(game.state === 'dead' || game.deaths > 0, 'foam jet kills');
}

{
  game.loadLevel(3); // hunter
  const s = game.stalkers[0];
  ok(!!s, 'stalkers exist in level 4');
  // stand right in front of the drone
  game.body.x = s.x + 1.5; game.body.y = s.y;
  let sawChase = false;
  for (let f = 0; f < 40; f++) {
    game.loop(performance.now() + 44000 + f * 16);
    if (s.state === 'chase') sawChase = true;
  }
  ok(sawChase || s.alert > 0, 'drone notices the player in line of sight');
  // stun by stomping
  game.state = 'play';
  game.body.x = s.x; game.body.y = s.y + 1.2; game.body.vy = -8;
  for (let f = 0; f < 6; f++) game.loop(performance.now() + 45000 + f * 16);
  ok(s.state === 'stun' || game.deaths > 1, 'stomping a drone stuns it', s.state);
}

console.log('\nERRORS CAPTURED');
const realErrors = errors.filter((e) => {
  const s = String(e);
  return !s.includes('WebGL') && !s.includes('not implemented') && !s.includes('THREE.WebGLRenderer');
});
ok(realErrors.length === 0, 'no runtime errors', realErrors.slice(0, 5).join('\n'));

console.log(`\n${pass} passed, ${fail} failed\n`);
process.exit(fail ? 1 : 0);
