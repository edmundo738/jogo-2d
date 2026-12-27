// Áudio 100% procedural (WebAudio): trilha chiptune + efeitos.
// Nenhum arquivo externo — tudo nasce de osciladores e ruído.
const SCALES = {
  sakura: { root: 57, steps: [0, 2, 3, 5, 7, 9, 10], prog: [0, -3, -5, -7], bpm: 84 },
  jade: { root: 55, steps: [0, 2, 3, 5, 7, 8, 10], prog: [0, 2, -3, 5], bpm: 92 },
  forge: { root: 50, steps: [0, 1, 3, 5, 6, 8, 10], prog: [0, -2, -5, -7], bpm: 104 },
  sky: { root: 60, steps: [0, 2, 4, 7, 9, 11], prog: [0, 4, -3, 2], bpm: 88 },
  core: { root: 48, steps: [0, 1, 4, 5, 7, 8, 11], prog: [0, -1, -4, -6], bpm: 116 },
};

const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.muted = false;
    this.mood = 'sakura';
    this.step = 0;
    this.nextTime = 0;
    this.timer = null;
    this.intensity = 1;
  }

  async unlock() {
    if (this.ready) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    if (this.ctx.state === 'suspended') await this.ctx.resume();

    this.master = this.ctx.createGain();
    this.master.gain.value = 0.85;
    this.master.connect(this.ctx.destination);

    this.musicBus = this.ctx.createGain();
    this.musicBus.gain.value = 0.34;
    this.musicBus.connect(this.master);

    this.sfxBus = this.ctx.createGain();
    this.sfxBus.gain.value = 0.55;
    this.sfxBus.connect(this.master);

    // eco ambiente
    this.delay = this.ctx.createDelay(1.0);
    this.delay.delayTime.value = 0.26;
    this.feedback = this.ctx.createGain();
    this.feedback.gain.value = 0.26;
    this.delay.connect(this.feedback);
    this.feedback.connect(this.delay);
    const wet = this.ctx.createGain();
    wet.gain.value = 0.3;
    this.delay.connect(wet);
    wet.connect(this.master);

    this.noiseBuf = this._makeNoise(2.4);
    this.ready = true;
    this.nextTime = this.ctx.currentTime + 0.15;
    this.timer = setInterval(() => this._schedule(), 55);
  }

  _makeNoise(seconds) {
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = 0.86 * last + 0.14 * white;
      data[i] = last * 1.6;
    }
    return buf;
  }

  setMuted(m) {
    this.muted = m;
    if (!this.ready) return;
    this.master.gain.cancelScheduledValues(this.ctx.currentTime);
    this.master.gain.setTargetAtTime(m ? 0 : 0.85, this.ctx.currentTime, 0.08);
  }

  setMood(mood, intensity = 1) {
    if (SCALES[mood]) this.mood = mood;
    this.intensity = intensity;
    this.step = 0;
  }

  _schedule() {
    if (!this.ready || this.muted) return;
    const scale = SCALES[this.mood] || SCALES.sakura;
    const stepDur = 60 / scale.bpm / 4;
    while (this.nextTime < this.ctx.currentTime + 0.28) {
      this._playStep(this.step, this.nextTime, scale);
      this.step = (this.step + 1) % 64;
      this.nextTime += stepDur;
    }
  }

  _playStep(step, time, scale) {
    const bar = Math.floor(step / 16) % 4;
    const root = scale.root + scale.prog[bar];
    const scaleNote = (deg) => {
      const oct = Math.floor(deg / scale.steps.length);
      const idx = ((deg % scale.steps.length) + scale.steps.length) % scale.steps.length;
      return root + scale.steps[idx] + oct * 12;
    };

    // baixo
    if (step % 4 === 0) {
      this._blip(midiToFreq(root - 24), time, 0.36, 'sine', 0.2, 0.9);
    }
    // pad
    if (step % 16 === 0) {
      for (const deg of [0, 2, 4]) {
        this._blip(midiToFreq(scaleNote(deg)), time, 1.9, 'triangle', 0.045, 0.7, 6);
      }
    }
    // arpejo
    const arp = [0, 2, 4, 2, 1, 3, 5, 3];
    if (step % 2 === 0) {
      const deg = arp[(step / 2) % arp.length] + (step % 8 === 0 ? 7 : 0);
      this._blip(midiToFreq(scaleNote(deg) + 12), time, 0.16, 'square', 0.035, 0.55, 2, true);
    }
    // percussão suave
    if (step % 8 === 4) this._noise(time, 0.11, 0.05, 2800);
    if (step % 16 === 0) this._noise(time, 0.06, 0.05, 900);
    if (this.intensity > 1.2 && step % 4 === 2) this._noise(time, 0.05, 0.028, 6800);
  }

  _blip(freq, time, dur, type, gain = 0.08, attack = 0.01, filterHz = 0, sendEcho = false) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.exponentialRampToValueAtTime(Math.max(gain, 0.0002), time + attack + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    let node = osc;
    if (filterHz) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = filterHz;
      node.connect(f);
      node = f;
    }
    node.connect(env);
    env.connect(this.musicBus);
    if (sendEcho) env.connect(this.delay);
    osc.start(time);
    osc.stop(time + dur + 0.05);
  }

  _noise(time, dur, gain, hz) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = 1;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = hz;
    f.Q.value = 0.9;
    const env = ctx.createGain();
    env.gain.setValueAtTime(gain, time);
    env.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    src.connect(f);
    f.connect(env);
    env.connect(this.musicBus);
    src.start(time, Math.random() * 0.6);
    src.stop(time + dur + 0.02);
  }

  /**
   * PITCH RANDOMIZATION: cada disparo de som sai com um tom ligeiramente
   * diferente (±6%), como nos jogos de plataforma clássicos. Sem isso o
   * mesmo 'jump' 40 vezes seguidas soa a bug.
   */
  pitchJitter() {
    return 0.94 + Math.random() * 0.12;
  }

  sfx(name, opts = {}) {
    if (!this.ready || this.muted) return;
    const t = this.ctx.currentTime + 0.005;
    const ctx = this.ctx;
    const jit = opts.pitch ?? this.pitchJitter();
    this.lastPitch = jit;
    const blip = (freq0, dur, type, gain, glideTo0, detune = 0) => {
      const freq = freq0 * jit;
      const glideTo = glideTo0 ? glideTo0 * jit : 0;
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      if (glideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, glideTo), t + dur * 0.9);
      if (detune) osc.detune.value = detune;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(gain, t + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(env);
      env.connect(this.sfxBus);
      env.connect(this.delay);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    };
    const noise = (dur, gain, hz0, q = 1) => {
      const hz = hz0 * jit;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.setValueAtTime(hz, t);
      f.Q.value = q;
      const env = ctx.createGain();
      env.gain.setValueAtTime(gain, t);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f);
      f.connect(env);
      env.connect(this.sfxBus);
      env.connect(this.delay);
      src.start(t);
      src.stop(t + dur + 0.02);
    };

    switch (name) {
      case 'jump':
        blip(320, 0.16, 'triangle', 0.12, 620, 6);
        noise(0.08, 0.03, 1800);
        break;
      case 'doubleJump':
        blip(480, 0.18, 'square', 0.09, 880, 8);
        noise(0.1, 0.03, 2600);
        break;
      case 'land':
        // layered: corpo (baque) + terra (ruído) + um "toc" de borracha
        blip(120, 0.12, 'sine', 0.16, 60);
        noise(0.1, 0.06, 420, 0.7);
        noise(0.06, 0.035, 1500, 1.6);
        blip(220, 0.07, 'triangle', 0.05, 150, 1);
        break;
      case 'coin':
        blip(1180, 0.07, 'square', 0.07);
        setTimeout(() => this.sfxRaw(1560, 0.1, 'square', 0.06), 55);
        break;
      case 'heal':
        [660, 880, 1180].forEach((f, i) => setTimeout(() => this.sfxRaw(f, 0.22, 'triangle', 0.09), i * 70));
        break;
      case 'hurt':
        blip(300, 0.3, 'sawtooth', 0.14, 90, 0);
        noise(0.25, 0.09, 700, 0.6);
        break;
      case 'launch':
        noise(0.34, 0.12, 1500, 0.5);
        blip(180, 0.3, 'sawtooth', 0.09, 720, -10);
        break;
      case 'charge':
        blip(220, 0.12, 'triangle', 0.05, 300);
        break;
      case 'crank':
        noise(0.08, 0.1, 2400, 2.4);
        blip(520, 0.12, 'square', 0.06, 360);
        setTimeout(() => { this.sfxRaw(760, 0.16, 'square', 0.05); }, 90);
        break;
      case 'gate':
        noise(0.6, 0.1, 320, 0.5);
        blip(90, 0.55, 'sawtooth', 0.08, 140);
        break;
      case 'break':
        noise(0.28, 0.14, 1200, 0.4);
        blip(220, 0.16, 'square', 0.07, 90);
        break;
      case 'tapa':
        noise(0.07, 0.1, 1600, 1.4);
        blip(220, 0.07, 'square', 0.07, 120, 3);
        break;
      case 'crankClick':
        noise(0.035, 0.06, 3200, 2.2);
        blip(900, 0.03, 'square', 0.03, 700, 1);
        break;
      case 'stomp':
        noise(0.2, 0.12, 260, 0.6);
        blip(90, 0.2, 'sine', 0.14, 50);
        break;
      case 'portal':
        [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.sfxRaw(f, 0.5, 'triangle', 0.07), i * 90));
        break;
      case 'death':
        [420, 350, 280, 180].forEach((f, i) => setTimeout(() => this.sfxRaw(f, 0.4, 'sawtooth', 0.09), i * 120));
        break;
      case 'boss':
        blip(70, 0.9, 'sawtooth', 0.16, 40);
        noise(0.8, 0.1, 220, 0.4);
        break;
      case 'relic':
        [660, 990, 1320, 1760].forEach((f, i) => setTimeout(() => this.sfxRaw(f, 0.3, 'sine', 0.07), i * 80));
        break;
      case 'hurtEnemy':
        noise(0.14, 0.1, 900, 0.7);
        blip(380, 0.12, 'square', 0.07, 160);
        break;
      case 'bounce':
        // "boing" de borracha: sobe rápido no ataque e relaxa (não é 'jump')
        blip(150, 0.16, 'sine', 0.13, 330, 4);
        blip(255, 0.09, 'triangle', 0.045, 190, 2);
        noise(0.05, 0.028, 1300, 1.4);
        break;
      case 'ricochet':
        // "ping" de parede: metal curto (lisa) ou estalo seco (áspera, via pitch)
        blip(880, 0.1, 'triangle', 0.075, 1320, 6);
        blip(1320, 0.06, 'square', 0.03, 990, 8);
        noise(0.04, 0.02, 2400, 1.6);
        break;
      case 'tick':
        // mini-quique de pingue-pongue: estalo curtinho, sobe a cada toque
        blip(520, 0.05, 'triangle', 0.05, 700, 6);
        noise(0.025, 0.015, 2000, 1.4);
        break;
      case 'skid':
        noise(0.12, 0.07, 900, 0.8);
        blip(300, 0.09, 'triangle', 0.05, 180, 2);
        break;
      case 'ui':
        this.sfxRaw(720, 0.07, 'square', 0.05);
        break;
      default:
        break;
    }
  }

  sfxRaw(freq, dur, type, gain) {
    if (!this.ready || this.muted) return;
    const t = this.ctx.currentTime + 0.005;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(env);
    env.connect(this.sfxBus);
    env.connect(this.delay);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }
}

export const audio = new AudioEngine();
