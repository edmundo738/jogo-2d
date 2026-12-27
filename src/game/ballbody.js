// CORPO DE BOLA — o motor de física da bola (2D, círculo rígido com spin).
//
// Antes a colisão era feita eixo a eixo (`physics.collide`): o X resolvia a
// parede, o Y resolvia o chão, e cada caso (chão, teto, parede, quina) tinha o
// seu próprio bloco de "se bateu, faz isso" espalhado pelo `player.js`. Isso
// produzia buracos: cair na diagonal não quicava (o limiar de quique só valia
// para quem caía parado), quina era resolvida como se fosse parede reta, e a
// restituição de cada caso era um número mágico diferente.
//
// Aqui existe UM passo de simulação:
//   1. integra (gravidade, arrasto do ar, Magnus)
//   2. move em sub-passos (nunca avança mais que 1/3 do raio → não atravessa)
//   3. resolve contatos por DISTÂNCIA AO PONTO MAIS PRÓXIMO do retângulo, o que
//      dá a normal VERDADEIRA (reta no meio da face, diagonal na quina)
//   4. aplica impulso normal com restituição do MATERIAL + impulso tangencial
//      (Coulomb) acoplado ao spin — é isso que faz a bola "agarra e rola"
//   5. devolve a lista de contatos com impacto e material, para o jogo reagir
//      (squash, som, faísca, combo) sem recalcular física.
//
// Unidades do jogo: u e u/s. Raio da bola 0.42.

/** Restituição (e) e atrito (mu) por material. `rough` decide o som/faísca. */
export const MATERIAL = {
  metal: { e: 0.8, mu: 0.16, rough: false },
  gate: { e: 0.8, mu: 0.16, rough: false },
  terrain: { e: 0.55, mu: 0.34, rough: true },
  crate: { e: 0.56, mu: 0.44, rough: true },
  default: { e: 0.66, mu: 0.3, rough: true },
};

export const PHYS = {
  // Limiar de quique por tipo de contato (regra de GAME FEEL, não de física):
  // no chão um salto normal tem de assentar; parede/teto ricocheteiam com
  // qualquer pancada de verdade. Abaixo do limiar o material age como plástico.
  MIN_BOUNCE_GROUND: 6.0,    // correndo: quica de leve (a bola É uma bola)
  MIN_BOUNCE_IDLE: 4.0,      // parada: quica com qualquer queda
  MIN_BOUNCE_SIDE: 4.5,      // parede/teto: qualquer pancada de verdade volta
  MIN_BOUNCE_CORNER: 2.0,    // quina: é um ponto, não uma face → volta cedo
  IDLE_VX: 2.0,              // abaixo disso a bola é considerada parada
  MOVING_E: 0.25,            // correndo, a mola entrega 45 % da restituição:
                             // quica (é bola) sem tirar o controle do jogador
  STOP: 0.24,                // velocidade abaixo da qual ela "dorme" no contato
  MAX_SUBSTEP: 0.34,         // fração do raio por sub-passo (nada de tunelar)
  SUBSTEPS: 8,
  ITER: 3,                   // iterações por sub-passo (canto = 2 contatos)
  SKIN: 1e-4,                // folga para não ficar colado na superfície
};

const clampN = (v, a, b) => (v < a ? a : v > b ? b : v);

/** material do sólido */
export function materialOf(solid) {
  if (!solid) return MATERIAL.default;
  return MATERIAL[solid.tag] || MATERIAL[solid.type] || MATERIAL.default;
}

/**
 * Círculo × retângulo: devolve a normal (do sólido PARA a bola), a
 * profundidade e o ponto de contato. Fora do sólido, quanto mais perto da
 * quina, mais diagonal a normal — é o que faz a bola raspar e sair de lado.
 */
export function circleVsRect(x, y, r, s) {
  // AABB rápido
  if (x + r < s.x || x - r > s.x + s.w || y + r < s.y || y - r > s.y + s.h) return null;
  const cx = x < s.x ? s.x : x > s.x + s.w ? s.x + s.w : x;
  const cy = y < s.y ? s.y : y > s.y + s.h ? s.y + s.h : y;
  const dx = x - cx;
  const dy = y - cy;
  const d2 = dx * dx + dy * dy;
  if (d2 > r * r) return null;
  if (d2 > 1e-10) {
    const d = Math.sqrt(d2);
    // quina = os dois eixos ficaram fora do retângulo (o ponto mais próximo é
    // um VÉRTICE, não o pé de uma perpendicular numa face)
    return { nx: dx / d, ny: dy / d, depth: r - d, px: cx, py: cy, corner: dx !== 0 && dy !== 0 };
  }
  // centro DENTRO do retângulo: sai pela face mais próxima
  const left = x - s.x;
  const right = s.x + s.w - x;
  const bottom = y - s.y;
  const top = s.y + s.h - y;
  const m = Math.min(left, right, bottom, top);
  if (m === left) return { nx: -1, ny: 0, depth: r + left, px: s.x, py: y };
  if (m === right) return { nx: 1, ny: 0, depth: r + right, px: s.x + s.w, py: y };
  if (m === bottom) return { nx: 0, ny: -1, depth: r + bottom, px: x, py: s.y };
  return { nx: 0, ny: 1, depth: r + top, px: x, py: s.y + s.h };
}

/**
 * O corpo da bola. O `Player` é a "cabeça" (input, salto, regras de jogo);
 * isto aqui é a matéria (massa, mola, atrito, giro).
 */
export class BallBody {
  constructor(r = 0.42) {
    this.r = r;
    this.x = 0;
    this.y = 0;
    this.vx = 0;
    this.vy = 0;
    this.spin = 0;            // + = rolando para a direita (convenção do projeto)
    this.angle = 0;           // rotação acumulada (rad) — só visual
    this.hits = [];           // contatos deste quadro
    this.contacts = { ground: false, ceiling: false, wall: 0, groundSolid: null, wallSolid: null, ceilingSolid: null, impact: 0 };
    this.grounded = false;
    this.airT = 0;            // tempo desde o último contato (coyote é do Player)
  }

  get speed() {
    return Math.hypot(this.vx, this.vy);
  }

  beginFrame() {
    this.hits.length = 0;
    const c = this.contacts;
    c.ground = false;
    c.ceiling = false;
    c.wall = 0;
    c.groundSolid = null;
    c.wallSolid = null;
    c.ceilingSolid = null;
    c.impact = 0;
  }

  /**
   * Passo completo. `gravity` em u/s², `drag` por segundo (fração), `magnusK`
   * aplica a curva do giro. Devolve `this.hits`.
   */
  step(dt, opts = {}) {
    const solids = opts.solids || [];
    const r = this.r;
    this.movingE = opts.movingE;

    // ---- 1. forças de campo ----
    if (opts.gravity) this.vy -= opts.gravity * dt;
    if (opts.magnus && Math.abs(this.spin) > 0.4) {
      this.vy -= clampN((opts.magnusK || 0.02) * this.spin * this.vx, -10, 10) * dt;
    }
    if (opts.drag) {
      const k = Math.pow(1 - opts.drag, dt);
      this.vx *= k;
      this.vy *= k;
    }

    // ---- 2. sub-passos (sem tunelar) ----
    const travel = this.speed * dt;
    const n = clampN(Math.ceil(travel / (r * PHYS.MAX_SUBSTEP)), 1, PHYS.SUBSTEPS);
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.x += this.vx * h;
      this.y += this.vy * h;
      this.resolve(solids);
    }

    // ---- 3. estado de contato ----
    const c = this.contacts;
    this.grounded = c.ground;
    if (c.ground) {
      this.airT = 0;
      // dormir: parada no chão, sem tremer
      if (Math.abs(this.vy) < PHYS.STOP) this.vy = 0;
      if (Math.abs(this.vx) < PHYS.STOP && !opts.noSleep) this.vx = 0;
    } else {
      this.airT += dt;
    }
    this.angle += this.spin * dt;
    return this.hits;
  }

  /** resolve todos os sólidos, algumas iterações (canto = 2 contatos) */
  resolve(solids) {
    for (let it = 0; it < PHYS.ITER; it++) {
      let any = false;
      for (let i = 0; i < solids.length; i++) {
        const s = solids[i];
        if (s.oneway) {
          if (this.collideOneway(s)) any = true;
          continue;
        }
        const c = circleVsRect(this.x, this.y, this.r, s);
        if (!c) continue;
        this.contact(c, s);
        any = true;
      }
      if (!any) break;
    }
  }

  /** plataforma atravessável: só de cima e caindo */
  collideOneway(s) {
    if (this.vy > 0) return false;
    const prevBottom = this.y - this.r - this.vy * 0; // já integrado: usa folga
    if (!(this.x + this.r > s.x && this.x - this.r < s.x + s.w)) return false;
    const top = s.y + s.h;
    if (this.y - this.r > top + 0.06) return false;
    if (this.y - this.r < top - Math.abs(this.vy) - 0.06) return false;
    const c = { nx: 0, ny: 1, depth: top - (this.y - this.r), px: this.x, py: top };
    if (c.depth < -0.02) return false;
    this.contact(c, s);
    return true;
  }

  /**
   * Contato: separa na normal e aplica os impulsos.
   *   normal:  jn = -(1+e)·vn          (mola do material)
   *   tangente: jt = -slip/(1 + r²/I)   (Coulomb: |jt| ≤ μ·jn)
   *   spin:    Δω = -2·jt/r             (a bola "agarra" e rola)
   */
  contact(c, s) {
    const { nx, ny, depth } = c;
    this.x += nx * (depth + PHYS.SKIN);
    this.y += ny * (depth + PHYS.SKIN);

    const vn = this.vx * nx + this.vy * ny;
    const mat = materialOf(s);
    const from = Math.abs(ny) > Math.abs(nx) ? (ny > 0 ? 'ground' : 'ceiling') : 'wall';

    // registra o contato SEMPRE (mesmo parado): é o que dá chão/parede
    const cts = this.contacts;
    if (from === 'ground') {
      cts.ground = true;
      cts.groundSolid = s;
    } else if (from === 'ceiling') {
      cts.ceiling = true;
      cts.ceilingSolid = s;
    } else {
      cts.wall = nx < 0 ? 1 : -1;   // 1 = parede à direita da bola
      cts.wallSolid = s;
    }

    if (vn >= 0) return;            // já se afastando: não há impulso

    const impact = -vn;
    const moving = Math.abs(this.vx) > PHYS.IDLE_VX;
    // quina (normal diagonal) é um PONTO de contato: não sofre o limiar de face,
    // senão uma pancada de raspão na esquina morria em vez de ricochetear
    const corner = !!c.corner;
    const limiar = corner
      ? PHYS.MIN_BOUNCE_CORNER
      : from !== 'ground'
        ? PHYS.MIN_BOUNCE_SIDE
        : moving ? PHYS.MIN_BOUNCE_GROUND : PHYS.MIN_BOUNCE_IDLE;
    // restituição no chão a correr vem do PERFIL de sensação (0.18 rija …
    // 0.46 borracha); a parede usa sempre a mola do material
    const movingE = this.movingE ?? PHYS.MOVING_E;
    const e = impact > limiar ? (from === 'ground' && moving ? mat.e * movingE : mat.e) : 0;
    const jn = -(1 + e) * vn;
    this.vx += jn * nx;
    this.vy += jn * ny;

    // ---- atrito tangencial + spin (rolamento) ----
    // Parede com a bola só ENCOSTADA (impacto ~0) não recebe atrito: senão o
    // giro empurra a bola para cima a cada quadro e ela "escala" a parede.
    if (impact < 0.4 && from !== 'ground') return;
    const tx = ny;
    const ty = -nx;
    const vt = this.vx * tx + this.vy * ty;
    const slip = vt - this.spin * this.r;        // velocidade do ponto de contato
    const jtMax = mat.mu * jn + mat.mu * 1.2;    // um mínimo para arrancar a rolagem
    let jt = -slip / 3;                          // 1/m + r²/I com I = ½mr²
    jt = clampN(jt, -jtMax, jtMax);
    this.vx += jt * tx;
    this.vy += jt * ty;
    this.spin -= (2 * jt) / this.r;

    cts.impact = Math.max(cts.impact, impact);
    this.hits.push({
      nx,
      ny,
      from,
      impact,
      speed: Math.hypot(this.vx, this.vy),
      solid: s,
      mat,
      rough: !!mat.rough,
      corner,
      px: c.px,
      py: c.py,
    });
  }
}
