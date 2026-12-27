// Entrada unificada: teclado, mouse e toque.
const KEYMAP = {
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  Space: 'jump',
  KeyE: 'interact',
  KeyJ: 'launch',
  KeyK: 'tapa',
  KeyF: 'tapa',
  ShiftLeft: 'launch',
  ShiftRight: 'launch',
  KeyR: 'reset',
  Escape: 'pause',
  KeyP: 'pause',
  KeyM: 'mute',
  Enter: 'confirm',
  // 1..5 trocam a SENSACÃO da bola em tempo real (ver feel-profile.js)
  Digit1: 'feel1',
  Digit2: 'feel2',
  Digit3: 'feel3',
  Digit4: 'feel4',
  Digit5: 'feel5',
  KeyB: 'bench',      // bancada de rampas (?)
  KeyT: 'telemetry',  // indicadores de física
};

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.down = Object.create(null);
    this.pressed = Object.create(null);
    this.released = Object.create(null);
    this.pointer = { x: 0, y: 0, ndcX: 0, ndcY: 0, active: false, movedAt: 0 };
    this.launchPointer = false;
    this.touch = { enabled: false };
    this.anyInput = false;
    this._bind();
  }

  _bind() {
    window.addEventListener('keydown', (e) => {
      const action = KEYMAP[e.code];
      if (action) {
        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
        if (!this.down[action]) this.pressed[action] = true;
        this.down[action] = true;
        this.anyInput = true;
      }
    });

    window.addEventListener('keyup', (e) => {
      const action = KEYMAP[e.code];
      if (action) {
        this.down[action] = false;
        this.released[action] = true;
      }
    });

    const setPointer = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      this.pointer.x = e.clientX - rect.left;
      this.pointer.y = e.clientY - rect.top;
      this.pointer.ndcX = (this.pointer.x / rect.width) * 2 - 1;
      this.pointer.ndcY = -(this.pointer.y / rect.height) * 2 + 1;
      this.pointer.active = true;
      this.pointer.movedAt = performance.now();
    };

    this.canvas.addEventListener('pointermove', setPointer);
    this.canvas.addEventListener('pointerdown', (e) => {
      setPointer(e);
      this.anyInput = true;
      if (e.button === 2 || e.button === 0) {
        this.pointerDown = true;
        this.pressed.launch = true;
        this.down.launch = true;
      }
      this.pressed.confirm = this.pressed.confirm || true;
    });
    window.addEventListener('pointerup', () => {
      if (this.down.launch) this.released.launch = true;
      this.down.launch = false;
      this.pointerDown = false;
    });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('blur', () => {
      for (const k of Object.keys(this.down)) {
        if (this.down[k]) this.released[k] = true;
        this.down[k] = false;
      }
    });

    // toque: dpad + botões são montados pela UI e chamam setVirtual
    this.touch.enabled = window.matchMedia('(pointer: coarse)').matches;
  }

  setVirtual(action, state) {
    if (state && !this.down[action]) this.pressed[action] = true;
    if (!state && this.down[action]) this.released[action] = true;
    this.down[action] = state;
    this.anyInput = true;
  }

  isDown(action) {
    return !!this.down[action];
  }

  wasPressed(action) {
    return !!this.pressed[action];
  }

  wasReleased(action) {
    return !!this.released[action];
  }

  endFrame() {
    this.pressed = Object.create(null);
    this.released = Object.create(null);
  }
}
