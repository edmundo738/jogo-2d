// DEFORMAÇÃO DE CORPO MOLE DA BOLA — compressão LOCAL no ponto de impacto +
// onda que viaja para as zonas menos atingidas.
//
// Porquê geometria e não só escala: escalar o grupo achata a esfera inteira por
// igual (efeito "adesivo a esticar"). Uma bola de verdade comprime ONDE bateu e
// a energia corre pela superfície como onda — o resto do corpo reage depois.
//
// Implementação: um único campo radial avaliado nos vértices da esfera.
//  • `dent`  → gaussiana em torno da direção do impacto (compressão), relaxa.
//  • `wave`  → ondulação que se afasta do ponto de impacto (frente viajando).
//  • `bulge` → contrapressão nas zonas opostas (volume não desaparece).
// A malha gira (rolagem da pele), por isso a direção do vértice é convertida
// para o espaço do GRUPO antes de avaliar o campo — assim a deformação fica
// presa ao mundo e não roda junto com a textura.
import * as THREE from 'three/webgpu';

const MAX_IMPACTS = 3;
const DENT = 0.17;      // profundidade máxima da compressão (fração do raio)
const WAVE = 0.075;     // amplitude da ondulação que viaja
const BULGE = 0.035;    // contrapressão (outro lado do corpo)
const DENT_SIGMA = 0.62; // abertura angular da compressão (rad)
const WAVE_SPEED = 5.6;  // rad/s da frente de onda
const WAVE_FREQ = 5.2;   // nº de ondulações por radiano

export class BallDeform {
  constructor(geometry, radius = 1) {
    this.geo = geometry;
    this.radius = radius;
    const pos = geometry.attributes.position;
    this.attr = pos;
    this.count = pos.count;
    this.base = Float32Array.from(pos.array);
    // direção unitária de cada vértice (esfera centrada na origem)
    this.dir = new Float32Array(this.count * 3);
    for (let i = 0; i < this.count; i++) {
      const x = this.base[i * 3];
      const y = this.base[i * 3 + 1];
      const z = this.base[i * 3 + 2];
      const l = Math.hypot(x, y, z) || 1;
      this.dir[i * 3] = x / l;
      this.dir[i * 3 + 1] = y / l;
      this.dir[i * 3 + 2] = z / l;
    }
    this.impacts = [];
    this.dirty = false;
    this.busy = false;
  }

  /**
   * Novo impacto. `dx,dy` = direção da batida no espaço do grupo (ex.: 0,-1 chão).
   * `amp` é a força em fração do raio (0.2 = pancada leve, 0.6 = queda).
   */
  impact(dx, dy, amp = 0.4) {
    const l = Math.hypot(dx, dy) || 1;
    this.impacts.push({
      x: dx / l,
      y: dy / l,
      t: 0,
      amp: Math.max(0.05, Math.min(1, Math.abs(amp))),
      life: 1.1,
    });
    if (this.impacts.length > MAX_IMPACTS) this.impacts.shift();
    this.busy = true;
    this.dirty = true;
    return this;
  }

  /** deslocamento radial (fração do raio) na direção do grupo (wx,wy,wz) */
  field(wx, wy, wz, out) {
    let d = 0;
    for (let k = 0; k < this.impacts.length; k++) {
      const im = this.impacts[k];
      // ângulo entre a direção do vértice e a direção do impacto (plano XY)
      const dot = Math.max(-1, Math.min(1, wx * im.x + wy * im.y));
      const ang = Math.acos(dot);
      const decay = Math.exp(-im.t * 2.6);
      // compressão presa ao ponto de impacto
      const dent = -DENT * im.amp * Math.exp(-((ang / DENT_SIGMA) ** 2)) * Math.exp(-im.t * 6.5);
      // onda que se afasta (a frente viaja com WAVE_SPEED)
      const front = ang - WAVE_SPEED * im.t;
      const wave = WAVE * im.amp * decay * Math.cos(WAVE_FREQ * front) * Math.exp(-Math.abs(front) * 1.5);
      // contra-pressão: o resto do corpo empurra de volta
      const bulge = BULGE * im.amp * Math.exp(-im.t * 3.2) * (1 - Math.exp(-((ang / 1.15) ** 2)));
      d += dent + wave + bulge;
    }
    out[0] = Math.max(-0.22, Math.min(0.16, d));
    return out[0];
  }

  /** reescreve a geometria; `roll` = rotação atual da malha (para prender ao mundo) */
  update(dt, roll = 0) {
    if (!this.busy) return false;
    let alive = 0;
    for (const im of this.impacts) {
      im.t += dt;
      im.life -= dt;
      if (im.life > 0) alive++;
    }
    if (!alive) {
      this.impacts.length = 0;
      this.reset();
      return false;
    }
    const ca = Math.cos(roll);
    const sa = Math.sin(roll);
    const pos = this.attr.array;
    const tmp = [0];
    if (!this.f) this.f = new Float32Array(this.count);
    const f = this.f;
    let sum = 0;
    for (let i = 0; i < this.count; i++) {
      const lx = this.dir[i * 3];
      const ly = this.dir[i * 3 + 1];
      const lz = this.dir[i * 3 + 2];
      // direção no espaço do grupo (mesma rotação Z aplicada ao mesh)
      const wx = lx * ca - ly * sa;
      const wy = lx * sa + ly * ca;
      f[i] = this.field(wx, wy, lz, tmp);
      sum += f[i];
    }
    // PRESERVAÇÃO DE VOLUME: deslocamento radial de média zero não muda o
    // volume (1ª ordem). Onde amassa, o resto do corpo infla na mesma medida.
    const mean = sum / this.count;
    for (let i = 0; i < this.count; i++) {
      const k = 1 + (f[i] - mean);
      pos[i * 3] = this.base[i * 3] * k;
      pos[i * 3 + 1] = this.base[i * 3 + 1] * k;
      pos[i * 3 + 2] = this.base[i * 3 + 2] * k;
    }
    this.attr.needsUpdate = true;
    this.geo.computeVertexNormals();
    return true;
  }

  /** volta a esfera perfeita */
  reset() {
    if (!this.dirty) return this;
    this.attr.array.set(this.base);
    this.attr.needsUpdate = true;
    this.geo.computeVertexNormals();
    this.dirty = false;
    this.busy = false;
    return this;
  }

  /** maior compressão agora (para testes e para o som) */
  peak() {
    let m = 0;
    for (const im of this.impacts) m = Math.max(m, im.amp * Math.exp(-im.t * 3));
    return m;
  }
}

export const DEFORM_TUNING = { DENT, WAVE, BULGE, DENT_SIGMA, WAVE_SPEED, WAVE_FREQ, MAX_IMPACTS };
