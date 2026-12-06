// Shared headless environment: jsdom + node-canvas + a fake WebGL context, so the
// real game code (three.js included) can boot and run without a browser.
import { JSDOM } from 'jsdom';
import { createCanvas } from '@napi-rs/canvas';
import * as THREE from 'three';
import { makeGLStub } from './glstub.mjs';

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

// Composer and the engine draw through RenderPass, so neuter every render entrypoint
const _render = THREE.WebGLRenderer.prototype.render;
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


export { THREE };

export async function bootGame() {
  const { Game } = await import('../src/game/game.js');
  const { audio } = await import('../src/audio/audio.js');
  audio.enabled = false;
  const errors = [];
  console.error = (...args) => { errors.push(args.join(' ')); };
  const game = new Game();
  // fully inert rendering: patch the instance so shadow-map / composer passes are skipped
  game.engine.composer.render = () => {};
  const input = game.input;
  // deterministic frame driver
  const tick = (n = 1, dt = 16) => {
    for (let i = 0; i < n; i++) game.loop(performance.now() + (game.__f = (game.__f || 0) + dt));
  };
  const press = (key) => input.pressed.add(key);
  const hold = (key, on = true) => { if (on) input.down.add(key); else input.down.delete(key); };
  const release = () => { input.down.clear(); };
  return { game, input, tick, press, hold, release, errors, THREE };
}
