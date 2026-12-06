// Fully procedural audio: every sound is synthesized with WebAudio.
// A tiny music box loops a moody arpeggio, and the mix ducks on big moments.
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.muted = false;
    this.enabled = true;
    this.musicTimer = null;
    this.step = 0;
    this.musicOn = false;
    this.intensity = 0;
  }

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { this.enabled = false; return; }
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(this.ctx.destination);

    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 18;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.2;
    comp.connect(this.master);
    this.bus = comp;

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.85;
    this.sfxGain.connect(this.bus);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.0;
    this.musicGain.connect(this.bus);

    // a short reverb-ish delay for space
    this.delay = this.ctx.createDelay(0.5);
    this.delay.delayTime.value = 0.22;
    const fb = this.ctx.createGain();
    fb.gain.value = 0.28;
    const wet = this.ctx.createGain();
    wet.gain.value = 0.18;
    this.delay.connect(fb);
    fb.connect(this.delay);
    this.delay.connect(wet);
    wet.connect(this.bus);
    this.wetIn = this.delay;
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  get now() {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.now, 0.05);
  }

  noiseBuffer(dur = 0.6) {
    if (!this._noise) {
      const len = Math.floor(this.ctx.sampleRate * 1.0);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this._noise = buf;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = this._noise;
    src.loop = true;
    return src;
  }

  tone({
    type = 'sine', freq = 440, freqEnd = null, dur = 0.2, gain = 0.2,
    attack = 0.005, release = null, detune = 0, send = 0, delay = 0,
  } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.now + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
    osc.detune.value = detune;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    const rel = release ?? Math.max(0.03, dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.max(attack + 0.01, dur));
    osc.connect(g);
    g.connect(this.sfxGain);
    if (send > 0 && this.wetIn) {
      const s = this.ctx.createGain();
      s.gain.value = send;
      g.connect(s);
      s.connect(this.wetIn);
    }
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  noise({ dur = 0.2, gain = 0.2, filter = 1200, filterEnd = null, q = 1, type = 'lowpass', send = 0, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.now + delay;
    const src = this.noiseBuffer();
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(filter, t0);
    if (filterEnd) f.frequency.exponentialRampToValueAtTime(Math.max(60, filterEnd), t0 + dur);
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxGain);
    if (send > 0 && this.wetIn) {
      const s = this.ctx.createGain();
      s.gain.value = send;
      g.connect(s);
      s.connect(this.wetIn);
    }
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  /* ------------------------------------------------------------- sfx */
  jump() {
    this.tone({ type: 'triangle', freq: 330, freqEnd: 620, dur: 0.16, gain: 0.16 });
    this.noise({ dur: 0.1, gain: 0.05, filter: 2600, filterEnd: 900 });
  }
  doubleJump() {
    this.tone({ type: 'square', freq: 520, freqEnd: 980, dur: 0.16, gain: 0.09, send: 0.25 });
    this.tone({ type: 'sine', freq: 780, freqEnd: 1400, dur: 0.18, gain: 0.07, send: 0.3 });
    this.noise({ dur: 0.16, gain: 0.06, filter: 4000, filterEnd: 1200, type: 'highpass' });
  }
  land(velocity = 6) {
    const v = Math.min(1, velocity / 16);
    this.tone({ type: 'sine', freq: 130, freqEnd: 60, dur: 0.14, gain: 0.12 * (0.4 + v) });
    this.noise({ dur: 0.12, gain: 0.08 * (0.3 + v), filter: 900, filterEnd: 220 });
  }
  step() {
    this.noise({ dur: 0.045, gain: 0.022, filter: 2400, filterEnd: 1100, type: 'bandpass', q: 1.2 });
  }
  wallSlide() {
    this.noise({ dur: 0.12, gain: 0.03, filter: 1800, filterEnd: 900, type: 'bandpass' });
  }
  wallJump() {
    this.tone({ type: 'triangle', freq: 400, freqEnd: 760, dur: 0.15, gain: 0.12 });
    this.noise({ dur: 0.14, gain: 0.07, filter: 2200, filterEnd: 500 });
  }
  gem(pitch = 0) {
    const base = 880 * Math.pow(2, pitch / 12);
    this.tone({ type: 'sine', freq: base, dur: 0.24, gain: 0.14, send: 0.35 });
    this.tone({ type: 'sine', freq: base * 1.5, dur: 0.3, gain: 0.1, send: 0.4, delay: 0.05 });
    this.tone({ type: 'triangle', freq: base * 2, dur: 0.18, gain: 0.04, send: 0.4, delay: 0.02 });
  }
  disc() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => this.tone({ type: 'triangle', freq: f, dur: 0.5, gain: 0.1, delay: i * 0.07, send: 0.5 }));
    this.noise({ dur: 0.5, gain: 0.05, filter: 6000, filterEnd: 2000, type: 'highpass', send: 0.4 });
  }
  key() {
    [392, 523.25, 659.25, 880].forEach((f, i) => this.tone({ type: 'square', freq: f, dur: 0.35, gain: 0.06, delay: i * 0.08, send: 0.5 }));
  }
  button() {
    this.tone({ type: 'square', freq: 220, freqEnd: 160, dur: 0.09, gain: 0.1 });
    this.tone({ type: 'sine', freq: 660, dur: 0.14, gain: 0.07, delay: 0.05, send: 0.3 });
  }
  gateOpen() {
    this.noise({ dur: 0.5, gain: 0.1, filter: 400, filterEnd: 2400, type: 'bandpass', q: 3 });
    this.tone({ type: 'triangle', freq: 160, freqEnd: 320, dur: 0.45, gain: 0.07 });
  }
  gateClose() {
    this.noise({ dur: 0.35, gain: 0.1, filter: 1800, filterEnd: 300, type: 'bandpass', q: 2 });
    this.tone({ type: 'triangle', freq: 300, freqEnd: 120, dur: 0.3, gain: 0.07 });
  }
  checkpoint() {
    [659.25, 783.99, 987.77].forEach((f, i) => this.tone({ type: 'sine', freq: f, dur: 0.4, gain: 0.09, delay: i * 0.09, send: 0.6 }));
  }
  death() {
    this.tone({ type: 'sawtooth', freq: 300, freqEnd: 60, dur: 0.5, gain: 0.13 });
    this.noise({ dur: 0.4, gain: 0.12, filter: 2000, filterEnd: 200 });
    this.tone({ type: 'square', freq: 90, freqEnd: 40, dur: 0.45, gain: 0.07, delay: 0.05 });
  }
  hurt() {
    this.tone({ type: 'sawtooth', freq: 420, freqEnd: 180, dur: 0.22, gain: 0.1 });
  }
  spike() {
    this.noise({ dur: 0.18, gain: 0.14, filter: 4200, filterEnd: 1400, type: 'highpass' });
    this.tone({ type: 'square', freq: 120, freqEnd: 50, dur: 0.25, gain: 0.09 });
  }
  alert() {
    this.tone({ type: 'square', freq: 1200, freqEnd: 1500, dur: 0.09, gain: 0.06 });
    this.tone({ type: 'square', freq: 1500, freqEnd: 1200, dur: 0.09, gain: 0.06, delay: 0.1 });
  }
  hunterSlam() {
    this.noise({ dur: 0.35, gain: 0.16, filter: 1400, filterEnd: 150 });
    this.tone({ type: 'sine', freq: 90, freqEnd: 40, dur: 0.35, gain: 0.16 });
  }
  cratePush() {
    this.noise({ dur: 0.18, gain: 0.05, filter: 700, filterEnd: 400, type: 'bandpass', q: 2 });
  }
  spring() {
    this.tone({ type: 'sine', freq: 240, freqEnd: 900, dur: 0.28, gain: 0.13 });
    this.tone({ type: 'triangle', freq: 480, freqEnd: 1800, dur: 0.22, gain: 0.05, delay: 0.02 });
  }
  portal() {
    [392, 493.88, 587.33, 783.99, 987.77].forEach((f, i) =>
      this.tone({ type: 'sine', freq: f, dur: 0.7, gain: 0.08, delay: i * 0.1, send: 0.7 }));
    this.noise({ dur: 0.9, gain: 0.07, filter: 5000, filterEnd: 800, type: 'highpass', send: 0.6 });
  }
  uiMove() { this.tone({ type: 'square', freq: 700, dur: 0.05, gain: 0.04 }); }
  uiSelect() {
    this.tone({ type: 'square', freq: 880, dur: 0.09, gain: 0.06 });
    this.tone({ type: 'square', freq: 1320, dur: 0.12, gain: 0.04, delay: 0.06, send: 0.3 });
  }
  levelComplete() {
    const seq = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    seq.forEach((f, i) => {
      this.tone({ type: 'triangle', freq: f, dur: 0.6, gain: 0.11, delay: i * 0.11, send: 0.5 });
      this.tone({ type: 'sine', freq: f / 2, dur: 0.7, gain: 0.07, delay: i * 0.11, send: 0.4 });
    });
  }

  /* ----------------------------------------------------------- music */
  startMusic() {
    if (!this.ctx || this.musicOn) return;
    this.musicOn = true;
    this.musicGain.gain.setTargetAtTime(0.5, this.now, 1.2);
    const bpm = 84;
    const spb = 60 / bpm / 2;
    const scale = [0, 3, 5, 7, 10];
    const root = 110;
    const tick = () => {
      if (!this.musicOn) return;
      const t = this.now;
      const s = this.step % 16;
      const bar = Math.floor(this.step / 16);
      // bass pulse
      if (s % 4 === 0) {
        this.musicNote(root * (bar % 2 === 0 ? 1 : 1.1892), t, 0.55, 'sine', 0.20);
      }
      // arp
      const deg = scale[(s * 3 + bar * 2) % scale.length];
      const note = root * Math.pow(2, (deg + (s % 8 < 4 ? 12 : 24)) / 12);
      this.musicNote(note, t, 0.34, 'triangle', 0.055 + this.intensity * 0.03);
      if (s === 0 || s === 8) {
        this.musicNote(note * 1.5, t, 0.9, 'sine', 0.04);
      }
      // hat
      if (s % 2 === 1) this.musicNoise(t, 0.03, 0.012);
      this.step++;
      this.musicTimer = setTimeout(tick, spb * 1000);
    };
    tick();
  }

  musicNote(freq, t, dur, type, gain) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.musicGain);
    if (this.wetIn) {
      const s = this.ctx.createGain();
      s.gain.value = 0.35;
      g.connect(s);
      s.connect(this.wetIn);
    }
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  musicNoise(t, dur, gain) {
    const src = this.noiseBuffer();
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 7000;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.musicGain);
    src.start(t); src.stop(t + dur + 0.02);
  }

  setIntensity(v) {
    this.intensity = Math.max(0, Math.min(1, v));
  }

  stopMusic() {
    this.musicOn = false;
    if (this.musicTimer) clearTimeout(this.musicTimer);
    if (this.musicGain) this.musicGain.gain.setTargetAtTime(0.0001, this.now, 0.3);
  }
}

export const audio = new AudioEngine();
