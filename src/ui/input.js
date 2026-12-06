// Keyboard + touch input with a tiny action-buffer so presses never get lost.
export class Input {
  constructor() {
    this.down = new Set();
    this.pressed = new Set();
    this.released = new Set();
    this.touch = { move: 0, jump: 0 };
    this.touchJumpPressed = false;
    this.touchActive = false;
    this.anyPress = false;

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' ', 'spacebar'].includes(k)) e.preventDefault();
      this.down.add(k);
      this.pressed.add(k);
      this.anyPress = true;
    });
    window.addEventListener('keyup', (e) => {
      const k = e.key.toLowerCase();
      this.down.delete(k);
      this.released.add(k);
    });
    window.addEventListener('blur', () => {
      this.down.clear();
      this.touch.move = 0;
      this.touch.jump = 0;
    });
    this.setupTouch();
  }

  get isTouch() {
    return ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  }

  setupTouch() {
    const root = document.createElement('div');
    root.id = 'touch';
    root.innerHTML = `
      <div class="tbtn left" data-act="left">◀</div>
      <div class="tbtn right" data-act="right">▶</div>
      <div class="tbtn jump" data-act="jump">SALTAR</div>
      <div class="tbtn pause" data-act="pause">❚❚</div>
    `;
    document.body.appendChild(root);
    this.touchRoot = root;
    const held = new Map();
    const setAct = (act, on) => {
      this.touchActive = true;
      if (act === 'left') this.touch.move = on ? -1 : (this.touch.move === -1 ? 0 : this.touch.move);
      if (act === 'right') this.touch.move = on ? 1 : (this.touch.move === 1 ? 0 : this.touch.move);
      if (act === 'jump') {
        this.touch.jump = on ? 1 : 0;
        if (on) { this.touchJumpPressed = true; this.anyPress = true; }
      }
      if (act === 'pause' && on) this.pressed.add('escape');
      const el = root.querySelector(`[data-act="${act}"]`);
      if (el) el.classList.toggle('down', on);
    };
    for (const el of root.querySelectorAll('.tbtn')) {
      const act = el.dataset.act;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        held.set(e.pointerId, act);
        el.setPointerCapture?.(e.pointerId);
        setAct(act, true);
      });
      const up = (e) => {
        const a = held.get(e.pointerId);
        if (a) { setAct(a, false); held.delete(e.pointerId); }
      };
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('pointerleave', up);
    }
    if (this.isTouch) root.classList.add('on');
  }

  showTouch(show) {
    if (this.touchRoot) this.touchRoot.classList.toggle('on', show);
  }

  get move() {
    if (this.touch.move !== 0) return this.touch.move;
    const l = this.down.has('a') || this.down.has('arrowleft');
    const r = this.down.has('d') || this.down.has('arrowright');
    return (r ? 1 : 0) - (l ? 1 : 0);
  }

  get jumpDown() {
    return this.touch.jump > 0 || this.down.has(' ') || this.down.has('w') || this.down.has('arrowup') || this.down.has('z');
  }

  get jumpPressed() {
    if (this.touchJumpPressed) return true;
    return this.pressed.has(' ') || this.pressed.has('w') ||
      this.pressed.has('arrowup') || this.pressed.has('z');
  }

  action(name) {
    const map = {
      pause: ['escape', 'p'],
      confirm: ['enter', ' '],
      restart: ['r'],
      mute: ['m'],
      menu: ['escape', 'p'],
    };
    return (map[name] || []).some((k) => this.pressed.has(k));
  }

  wasPressed(k) { return this.pressed.has(k); }

  endFrame() {
    this.pressed.clear();
    this.released.clear();
    this.touchJumpPressed = false;
    this.anyPress = false;
  }
}
