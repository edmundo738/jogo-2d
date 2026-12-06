// Software-rendered scene preview (SVGRenderer + resvg). Not the final look, but it
// verifies composition, camera framing, leg posing and level readability.
import { JSDOM } from 'jsdom';
import { createCanvas } from '@napi-rs/canvas';
import { Resvg } from '@resvg/resvg-js';
import fs from 'fs';
import * as THREE from 'three';

const dom = new JSDOM('<body><canvas id="game"></canvas><div id="hud"></div><div id="overlay"></div><div id="flash"></div></body>', { pretendToBeVisual: true, url: 'http://localhost/' });
global.window = dom.window; global.document = dom.window.document;
Object.defineProperty(global, 'navigator', { value: dom.window.navigator, configurable: true });

const wdesc = Object.getOwnPropertyDescriptor(window.HTMLCanvasElement.prototype, 'width');
const hdesc = Object.getOwnPropertyDescriptor(window.HTMLCanvasElement.prototype, 'height');
const canvases = new WeakMap();
window.HTMLCanvasElement.prototype.getContext = function (t) {
  if (t === '2d') {
    let c = canvases.get(this);
    if (!c) {
      let w = 300, h = 150;
      try { w = wdesc.get.call(this); h = hdesc.get.call(this); } catch {}
      c = createCanvas(w, h);
      canvases.set(this, c);
    }
    return c.getContext('2d');
  }
  return null;
};
for (const [prop, desc] of [['width', wdesc], ['height', hdesc]]) {
  Object.defineProperty(window.HTMLCanvasElement.prototype, prop, {
    get() { try { return desc.get.call(this); } catch { return this['__' + prop] ?? 300; } },
    set(v) { try { desc.set.call(this, v); } catch {} this['__' + prop] = v; },
  });
}
window.HTMLCanvasElement.prototype.toDataURL = function () {
  const c = canvases.get(this) || createCanvas(1, 1);
  return c.toDataURL('image/png');
};
window.Image = function () { return window.document.createElement('img'); };
global.Image = window.Image;
global.requestAnimationFrame = (cb) => setTimeout(() => cb(0), 0);
global.localStorage = { getItem: () => null, setItem() {} };
global.devicePixelRatio = 1;
window.devicePixelRatio = 1;
class FakeNode {
  constructor() { this.gain = { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {} }; this.frequency = { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }; this.detune = { value: 0 }; this.Q = { value: 0 }; this.threshold = { value: 0 }; this.knee = { value: 0 }; this.ratio = { value: 0 }; this.attack = { value: 0 }; this.release = { value: 0 }; this.delayTime = { value: 0 }; this.type=''; }
  connect() { return this; } start() {} stop() {}
}
class FakeCtx {
  constructor() { this.currentTime = 0; this.state = 'running'; this.sampleRate = 44100; this.destination = new FakeNode(); }
  resume() {} createGain() { return new FakeNode(); } createOscillator() { return new FakeNode(); }
  createBiquadFilter() { return new FakeNode(); } createDynamicsCompressor() { return new FakeNode(); }
  createBufferSource() { return new FakeNode(); } createDelay() { return new FakeNode(); }
  createBuffer(c, l) { return { getChannelData: () => new Float32Array(l) }; }
}
window.AudioContext = FakeCtx;
THREE.WebGLRenderer.prototype.render = function () {};
const { makeGLStub } = await import('./glstub.mjs');
const glStub = makeGLStub();
const baseCtx = window.HTMLCanvasElement.prototype.getContext;
window.HTMLCanvasElement.prototype.getContext = function (t, a) {
  if (typeof t === 'string' && t.startsWith('webgl')) return glStub;
  return baseCtx.call(this, t, a);
};
window.WebGLRenderingContext = function () {}; window.WebGL2RenderingContext = function () {};

const { SVGRenderer } = await import('three/addons/renderers/SVGRenderer.js');
const { Game } = await import('../src/game/game.js');
const { audio } = await import('../src/audio/audio.js');
audio.enabled = false;

const game = new Game();
// swap the GPU renderer for an SVG one that we can rasterise
const svg = new SVGRenderer();
const W = 960, H = 540;
svg.setSize(W, H);
svg.setClearColor(new THREE.Color(0x0a1424));
game.engine.composer.render = () => svg.render(game.engine.scene, game.engine.camera);
game.engine.renderer.setSize = () => {};
game.engine.composer.setSize = () => {};

const levelArg = process.argv[2] ? parseInt(process.argv[2], 10) : 0;
const frames = process.argv[3] ? parseInt(process.argv[3], 10) : 6;
game.startRun(levelArg);
for (let i = 0; i < frames; i++) {
  game.input.down.clear();
  game.input.pressed.clear();
  game.loop(performance.now() + i * 16);
}
// colourise so the SVG preview is readable (SVG ignores textures)
const colorize = (root) => {
  root.traverse((o) => {
    if (!o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (m.map) {
        m.__key = m.map.__key;
        m.map = null;
        // pick a colour from the sprite's dominant pixel
        const key = (m.__key || '').toString();
        const palette = { robot: 0xffcc66, gem: 0x6ff2ff, disc: 0xffd166, key: 0xffb347, drone: 0xff5d73, portal: 0x67ffb0, flag: 0x9fe8ff, glow: 0x335577, smoke: 0xaaccee, shadow: 0x000000, spark: 0xfff2c9, confetti: 0xffffff, chevron: 0x6ff2ff };
        m.color.setHex(palette[key] ?? 0x88aacc);
      }
    }
  });
};
const zoom = process.argv[4] ? parseFloat(process.argv[4]) : 1;
const camOverride = process.argv[5];

// teleport to a specific spot for the shot
if (process.argv[6]) {
  const [px, py] = process.argv[6].split(',').map(Number);
  game.body.x = px; game.body.y = py;
}
// force the camera to settle
game.engine.camBase.x = game.body.x;
game.engine.camBase.y = game.body.y + 1;
game.engine.updateCamera(1, { x: game.body.x, y: game.body.y }, { w: game.levelW, h: game.levelH }, { snap: true, zoom });
if (process.env.NOCOLOR !== '1') colorize(game.engine.scene);
svg.render(game.engine.scene, game.engine.camera);
const svgStr = new window.XMLSerializer().serializeToString(svg.domElement);
if (!svgStr || !svgStr.includes('<svg')) { console.log('svg empty:', svgStr.slice(0,200)); }
const resvg = new Resvg(svgStr, { fitTo: { mode: 'width', value: W }, background: '#0a1424' });
fs.writeFileSync(`preview-level${levelArg + 1}.png`, resvg.render().asPng());
console.log('wrote preview-level' + (levelArg + 1) + '.png', svgStr.length, 'chars');
