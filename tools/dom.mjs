// DOM mínimo (sem jsdom) para rodar o jogo fora do navegador
class Ctx {
  constructor() { this.globalAlpha = 1; this.fillStyle = '#000'; this.strokeStyle = '#000'; this.lineWidth = 1; this.imageSmoothingEnabled = false; this.canvas = null; }
  fillRect() {} clearRect() {} beginPath() {} closePath() {} moveTo() {} lineTo() {} arc() {} ellipse() {} rect() {} fill() {} stroke() {}
  save() {} restore() {} clip() {} translate() {} scale() {} rotate() {} setLineDash() {}
  createLinearGradient() { return { addColorStop() {} }; }
  createRadialGradient() { return { addColorStop() {} }; }
  createPattern() { return null; }
  fillText() {} measureText() { return { width: 10 }; }
  getImageData(x, y, w, h) { return { data: new Uint8ClampedArray(Math.max(4, w * h * 4)), width: w, height: h }; }
  putImageData() {} drawImage() {}
}
class El {
  constructor(tag = 'div') {
    this.tagName = tag.toUpperCase();
    this.style = new Proxy({}, { get: () => '', set: () => true });
    this.children = [];
    this.dataset = {};
    this.width = 300; this.height = 150;
    this.clientWidth = 1280; this.clientHeight = 720;
    this.classList = { add() {}, remove() {}, toggle() {}, contains: () => false };
    this._ctx = tag === 'canvas' ? new Ctx() : null;
  }
  getContext() { return this._ctx || new Ctx(); }
  appendChild(c) { this.children.push(c); return c; }
  removeChild(c) { return c; }
  remove() {}
  addEventListener() {} removeEventListener() {}
  setAttribute() {} getAttribute() { return null; }
  querySelector() { return new El(); }
  querySelectorAll() { return []; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 1280, height: 720 }; }
  set innerHTML(v) { this._html = v; }
  get innerHTML() { return this._html || ''; }
  set textContent(v) { this._text = v; }
  get textContent() { return this._text || ''; }
}
export function installDom() {
  const byId = new Map();
  const get = (id) => {
    if (!byId.has(id)) byId.set(id, new El(id === 'stage' ? 'canvas' : 'div'));
    return byId.get(id);
  };
  globalThis.document = {
    createElement: (t) => new El(t),
    getElementById: get,
    querySelector: () => new El(),
    querySelectorAll: () => [],
    addEventListener() {}, removeEventListener() {},
    body: new El('body'),
    documentElement: new El('html'),
  };
  globalThis.window = {
    innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1,
    addEventListener() {}, removeEventListener() {},
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    location: { href: 'http://localhost/', reload() {} },
  };
  globalThis.requestAnimationFrame = () => 0;
  globalThis.cancelAnimationFrame = () => {};
  globalThis.performance = globalThis.performance || { now: () => Date.now() };
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  globalThis.AudioContext = class { constructor() { this.currentTime = 0; this.destination = {}; this.state = 'running'; } createGain() { return { gain: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, disconnect() {} }; } createOscillator() { return { type: '', frequency: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, start() {}, stop() {}, onended: null }; } createBiquadFilter() { return { type: '', frequency: { value: 0, setValueAtTime() {} }, Q: { value: 0, setValueAtTime() {} }, connect() {} }; } createBuffer() { return { getChannelData: () => new Float32Array(64), length: 64 }; } createBufferSource() { return { buffer: null, connect() {}, start() {} }; } resume() {} };
  return get;
}
