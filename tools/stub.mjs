// stub mínimo de canvas 2D para testar a arte procedural sem navegador
class Grad { addColorStop() {} }
class Ctx {
  constructor() { this.globalAlpha = 1; this.fillStyle = '#000'; this.imageSmoothingEnabled = false; }
  fillRect() {}
  ellipse() {}
  setLineDash() {}
  createImageData() { return { data: new Uint8ClampedArray(4) }; }
  getImageData(x, y, w, h) { return { data: new Uint8ClampedArray(Math.max(4, w * h * 4)), width: w, height: h }; }
  putImageData() {}
  clearRect() {}
  beginPath() {} closePath() {} moveTo() {} lineTo() {} arc() {} rect() {} fill() {} stroke() {}
  save() {} restore() {} clip() {} translate() {} scale() {} rotate() {}
  createLinearGradient() { return new Grad(); }
  createRadialGradient() { return new Grad(); }
  createPattern() { return null; }
  fillText() {} measureText() { return { width: 10 }; }
  drawImage() {}
}
class Canvas {
  constructor() { this.width = 1; this.height = 1; this.style = {}; this._ctx = new Ctx(); }
  getContext() { return this._ctx; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 1280, height: 720 }; }
  addEventListener() {} removeEventListener() {}
}
export function installStub() {
  const win = {
    addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false }),
    devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720,
    requestAnimationFrame: () => 0,
  };
  globalThis.window = win;
  globalThis.document = { createElement: (t) => (t === 'canvas' ? new Canvas() : new Canvas()) };
  globalThis.requestAnimationFrame = () => 0;
  globalThis.performance = globalThis.performance || { now: () => Date.now() };
  globalThis.localStorage = { getItem: () => null, setItem: () => {} };
}
