// Física de plataforma com colisão por eixos e subpassos.
// A bola é tratada como um quadrado de meia-aresta r (o suficiente para
// plataformas de tiles e muito mais estável que círculo-vs-AABB por eixo).

export function makeSolid(x, y, w, h, opts = {}) {
  return {
    x,
    y,
    w,
    h,
    type: opts.type || 'terrain',
    oneway: !!opts.oneway,
    bounce: opts.bounce ?? 0,
    mover: opts.mover || null,
    tag: opts.tag || null,
    dx: 0,
    dy: 0,
  };
}

/**
 * RAMPA: um triângulo de verdade, não um retângulo inclinado no desenho.
 * `dir = 1` sobe para a direita, `dir = -1` sobe para a esquerda.
 * A hipotenusa é a face onde a bola rola; as outras duas faces continuam a
 * bloquear (não se atravessa uma rampa por baixo nem pelo lado alto).
 */
export function makeRamp(x, y, w, h, dir = 1, opts = {}) {
  const base = makeSolid(x, y, w, h, { type: 'terrain', tag: 'ground', ...opts });
  const points = dir > 0
    ? [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }]
    : [{ x, y }, { x: x + w, y }, { x, y: y + h }];
  base.ramp = dir;
  base.points = points;
  // bico da rampa (o vértice onde a bola entra): serve para o "auxílio de
  // entrada" do motor, senão a aresta fina catapultava a bola em vez de a deixar
  // subir (medido: bola a 7.6 u/s saía da rampa com vy 2.6 em vez de rolar)
  base.entry = { x: dir > 0 ? x : x + w, y };
  base.slope = Math.atan2(h, w);          // inclinação em rad (para o HUD/testes)
  return base;
}

export function overlapsRect(body, r) {
  return (
    body.x + body.r > r.x &&
    body.x - body.r < r.x + r.w &&
    body.y + body.r > r.y &&
    body.y - body.r < r.y + r.h
  );
}

export function circleRectDist(body, r) {
  const cx = Math.max(r.x, Math.min(body.x, r.x + r.w));
  const cy = Math.max(r.y, Math.min(body.y, r.y + r.h));
  return Math.hypot(body.x - cx, body.y - cy);
}

const EPS = 1e-4;

// Resolve o movimento do corpo contra a lista de sólidos.
// contacts: { ground, ceiling, wall, groundSolid, wallSolid, impact }
export function collide(body, solids, dt, contacts = {}) {
  contacts.ground = false;
  contacts.ceiling = false;
  contacts.wall = 0;
  contacts.groundSolid = null;
  contacts.wallSolid = null;
  contacts.ceilingSolid = null;
  contacts.impact = 0;

  const r = body.r;
  const speed = Math.hypot(body.vx, body.vy);
  const steps = Math.max(1, Math.ceil((speed * dt) / Math.max(0.08, r * 0.55)));
  const h = dt / steps;

  for (let step = 0; step < steps; step++) {
    // ---------------- eixo X ----------------
    const prevBottom = body.y - r;
    body.x += body.vx * h;
    for (const s of solids) {
      if (s.oneway) continue;
      if (
        body.x + r > s.x + EPS &&
        body.x - r < s.x + s.w - EPS &&
        body.y + r > s.y + EPS &&
        body.y - r < s.y + s.h - EPS
      ) {
        if (body.vx > 0) {
          body.x = s.x - r;
        } else if (body.vx < 0) {
          body.x = s.x + s.w + r;
        } else {
          const penLeft = body.x + r - s.x;
          const penRight = s.x + s.w - (body.x - r);
          body.x += penLeft < penRight ? -penLeft : penRight;
        }
        contacts.wall = Math.sign(body.vx) || 1;
        contacts.wallSolid = s;
        contacts.impact = Math.max(contacts.impact, Math.abs(body.vx));
        if (s.bounce > 0) body.vx = -body.vx * s.bounce;
        else body.vx = 0;
      }
    }

    // ---------------- eixo Y ----------------
    body.y += body.vy * h;
    for (const s of solids) {
      const horizontallyIn =
        body.x + r > s.x + EPS && body.x - r < s.x + s.w - EPS;
      if (!horizontallyIn) continue;

      if (s.oneway) {
        // plataforma atravessável: só colide caindo e vindo de cima
        if (body.vy <= 0 && prevBottom >= s.y + s.h - 0.06 && body.y - r < s.y + s.h) {
          body.y = s.y + s.h + r;
          contacts.impact = Math.max(contacts.impact, Math.abs(body.vy));
          contacts.ground = true;
          contacts.groundSolid = s;
          if (s.bounce > 0) body.vy = -body.vy * s.bounce;
          else body.vy = 0;
        }
        continue;
      }

      if (
        body.y + r > s.y + EPS &&
        body.y - r < s.y + s.h - EPS
      ) {
        if (body.vy > 0) {
          body.y = s.y - r;
          contacts.ceiling = true;
          contacts.ceilingSolid = s;
        } else if (body.vy < 0) {
          body.y = s.y + s.h + r;
          contacts.ground = true;
          contacts.groundSolid = s;
          contacts.impact = Math.max(contacts.impact, Math.abs(body.vy));
        } else {
          const penTop = body.y + r - s.y;
          const penBottom = s.y + s.h - (body.y - r);
          if (penTop < penBottom) {
            body.y -= penTop;
            contacts.ceiling = true;
            contacts.ceilingSolid = s;
          } else {
            body.y += penBottom;
            contacts.ground = true;
            contacts.groundSolid = s;
          }
        }
        if (contacts.ground && s.bounce > 0 && body.vy < 0) body.vy = -body.vy * s.bounce;
        else if (contacts.ground) body.vy = 0;
        else body.vy = 0;
      }
    }
  }

  return contacts;
}

export function checkGroundProbe(body, solids, dist = 0.08) {
  for (const s of solids) {
    const inX = body.x + body.r * 0.8 > s.x && body.x - body.r * 0.8 < s.x + s.w;
    if (!inX) continue;
    if (s.oneway) {
      if (body.y - body.r >= s.y + s.h - 0.12 && body.y - body.r <= s.y + s.h + dist) {
        return s;
      }
    } else if (body.y - body.r <= s.y + s.h + dist && body.y - body.r >= s.y) {
      return s;
    }
  }
  return null;
}
