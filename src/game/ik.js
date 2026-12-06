// Two-bone inverse kinematics + the spider leg gait controller.
// All maths is 2D (x, y) in world units; the renderer maps it to 3D.

/**
 * Solve a two-bone chain.
 * @returns {{jx:number, jy:number, reach:number, clamped:boolean}}
 */
export function solveTwoBone(hx, hy, fx, fy, l1, l2, bend = 1) {
  let dx = fx - hx;
  let dy = fy - hy;
  let dist = Math.hypot(dx, dy);
  const maxDist = (l1 + l2) * 0.999;
  const minDist = Math.abs(l1 - l2) + 0.0001;
  let clamped = false;
  if (dist > maxDist) {
    const s = maxDist / (dist || 1);
    dx *= s;
    dy *= s;
    dist = maxDist;
    clamped = true;
  } else if (dist < minDist) {
    const s = minDist / (dist || 1);
    dx *= s;
    dy *= s;
    dist = minDist;
  }
  const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const ux = dx / dist;
  const uy = dy / dist;
  const mx = hx + ux * a;
  const my = hy + uy * a;
  const jx = mx - uy * h * bend;
  const jy = my + ux * h * bend;
  return { jx, jy, reach: dist, clamped };
}

/**
 * Spider gait: 8 legs, alternating tetrapod. Feet re-plant when they drift
 * too far from their rest position, each step is an eased arc.
 */
export class SpiderLegs {
  constructor(world, opts = {}) {
    this.world = world;
    this.count = opts.count ?? 8;
    this.L1 = opts.L1 ?? 0.46;
    this.L2 = opts.L2 ?? 0.46;
    this.restRadius = opts.restRadius ?? 0.6;
    this.stepThreshold = opts.stepThreshold ?? 0.22;
    this.stepTime = opts.stepTime ?? 0.085;
    this.stepLift = opts.stepLift ?? 0.17;
    this.legs = [];
    const perSide = this.count / 2;
    for (let i = 0; i < this.count; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const idx = Math.floor(i / 2);
      // hips spread along the body, front legs slightly forward
      const t = perSide === 1 ? 0 : idx / (perSide - 1);
      const hipX = (-0.5 + t) * 0.34;
      const group = (idx + (side === 1 ? 0 : 1)) % 2;
      this.legs.push({
        side,
        idx,
        group,
        hipX,
        foot: { x: 0, y: -1 },
        from: { x: 0, y: 0 },
        target: { x: 0, y: 0 },
        lift: 0,
        stepping: false,
        time: Math.random() * 0.2,
        planted: false,
        surf: 'floor',
      });
    }
  }

  setWorld(world) {
    this.world = world;
  }

  restPoint(leg, bodyX, bodyY, motionLean = 0) {
    const front = leg.idx === 0 ? 1 : 0;
    const spread = this.restRadius * (1 + leg.idx * 0.07);
    return {
      x: bodyX + leg.hipX + leg.side * spread + motionLean * (front ? 0.18 : -0.06),
      y: bodyY - 0.3 + leg.idx * 0.015,
    };
  }

  /** places all feet instantly (used on spawn / teleport) */
  plantAll(bodyX, bodyY) {
    for (const leg of this.legs) {
      const rest = this.restPoint(leg, bodyX, bodyY, 0);
      const surf = this.world.findSurface(rest.x, bodyY, 1.15);
      leg.foot.x = surf ? surf.x + (surf.kind === 'left' ? -0.02 : surf.kind === 'right' ? 0.02 : 0) : rest.x;
      leg.foot.y = surf ? surf.y + (surf.kind === 'floor' ? 0.02 : surf.kind === 'ceiling' ? -0.02 : 0) : rest.y;
      leg.planted = true;
      leg.stepping = false;
      leg.lift = 0;
    }
  }

  /** Called when jumping: feet tuck up for a moment. */
  tuck() {
    for (const leg of this.legs) {
      leg.stepping = false;
      leg.lift = 0.24 + Math.random() * 0.06;
    }
  }

  update(dt, bodyX, bodyY, bodyVx, grounded) {
    const speed = Math.abs(bodyVx);
    const lean = (bodyVx / 6.4) * 0.22;
    const stepTime = this.stepTime * (grounded ? 1 : 0.7);
    const threshold = this.stepThreshold * (grounded ? 1 : 1.7);

    for (const leg of this.legs) {
      leg.time += dt;
      if (leg.stepping) {
        const t = Math.min(1, (leg.time - leg.stepStart) / (leg.stepDur || stepTime));
        const e = 1 - Math.pow(1 - t, 3);
        leg.foot.x = leg.from.x + (leg.target.x - leg.from.x) * e;
        leg.foot.y = leg.from.y + (leg.target.y - leg.from.y) * e;
        leg.lift = Math.sin(Math.PI * t) * this.stepLift;
        if (t >= 1) {
          leg.stepping = false;
          leg.lift = 0;
          leg.foot.x = leg.target.x;
          leg.foot.y = leg.target.y;
          leg.planted = true;
        }
        continue;
      }

      // idle lift decays
      if (leg.lift > 0) {
        leg.lift = Math.max(0, leg.lift - dt * 2.4);
      }

      // idle feet that drifted out of reach snap back toward the body
      const hipYidle = bodyY - 0.02;
      const idleDx = leg.foot.x - (bodyX + leg.hipX);
      const idleDy = leg.foot.y - hipYidle;
      const idleLen = Math.hypot(idleDx, idleDy);
      const idleMax = (this.L1 + this.L2) * 0.9;
      if (idleLen > idleMax) {
        leg.foot.x = bodyX + leg.hipX + (idleDx / idleLen) * idleMax;
        leg.foot.y = hipYidle + (idleDy / idleLen) * idleMax;
      }

      const rest = this.restPoint(leg, bodyX, bodyY, lean);
      const dx = rest.x - leg.foot.x;
      const dy = rest.y - leg.foot.y;
      const drift = Math.hypot(dx, dy);
      // partner leg in same group must not be stepping (alternating gait)
      const partnerBusy = this.legs.some(
        (o) => o !== leg && o.group === leg.group && o.stepping
      );
      const animBusy = this.legs.filter((o) => o.stepping).length > this.count / 2;
      // keep the foot inside the leg's reach even while waiting for its turn
      const hipY = bodyY - 0.02;
      const reachNow = Math.hypot(leg.foot.x - (bodyX + leg.hipX), leg.foot.y - hipY);
      const desperate = reachNow > (this.L1 + this.L2) * 0.86;
      if ((drift > threshold && !partnerBusy && !animBusy) || desperate) {
        // aim slightly ahead of the rest point when running
        const target = {
          x: rest.x + Math.sign(bodyVx) * speed * 0.035,
          y: rest.y,
        };
        const surf = this.world.findSurface(target.x, bodyY, 1.9);
        if (surf) {
          if (surf.kind === 'floor') {
            target.x = surf.x;
            target.y = surf.y + 0.02;
          } else if (surf.kind === 'ceiling') {
            target.x = surf.x;
            target.y = surf.y - 0.02;
          } else {
            target.y = surf.y;
            target.x = surf.x + (surf.kind === 'left' ? -0.03 : 0.03);
          }
          leg.surf = surf.kind;
        }
        // clamp the target into the reachable annulus around the hip
        const hipX = bodyX + leg.hipX;
        const hx = target.x - hipX;
        const hy = target.y - hipY;
        const len = Math.hypot(hx, hy) || 1;
        const maxLen = (this.L1 + this.L2) * 0.8;
        const minLen = 0.18;
        const cl = Math.max(minLen, Math.min(maxLen, len));
        if (cl !== len) {
          target.x = hipX + (hx / len) * cl;
          target.y = hipY + (hy / len) * cl;
        }
        // never let the foot travel further than the leg can follow
        const hipX2 = bodyX + leg.hipX;
        const toX = leg.foot.x - hipX2;
        const toY = leg.foot.y - hipY;
        const fromLen = Math.hypot(toX, toY) || 1;
        const fromCl = Math.max(0.2, Math.min((this.L1 + this.L2) * 0.9, fromLen));
        leg.from.x = hipX2 + (toX / fromLen) * fromCl;
        leg.from.y = hipY + (toY / fromLen) * fromCl;
        leg.foot.x = leg.from.x;
        leg.foot.y = leg.from.y;
        leg.target.x = target.x;
        leg.target.y = target.y;
        leg.stepStart = leg.time;
        leg.stepDur = stepTime * (0.8 + Math.random() * 0.5);
        // if the foot is already outside the leg's reach, teleport it home instead
        if (Math.hypot(leg.from.x - hipX2, leg.from.y - hipY) > (this.L1 + this.L2) * 0.88) {
          leg.from.x = leg.target.x;
          leg.from.y = leg.target.y;
        }
        // guarantee the whole arc stays reachable: keep both ends close to the hip
        const clampArc = (pt) => {
          const dxa = pt.x - hipX2;
          const dya = pt.y - hipY;
          const la = Math.hypot(dxa, dya) || 1;
          const targetLen = Math.min(la, (this.L1 + this.L2) * 0.72);
          pt.x = hipX2 + (dxa / la) * targetLen;
          pt.y = hipY + (dya / la) * targetLen;
        };
        clampArc(leg.from);
        clampArc(leg.target);
        leg.foot.x = leg.from.x;
        leg.foot.y = leg.from.y;
        leg.stepping = true;
        leg.planted = false;
      }
    }
  }

  /** hips for rendering, in world 2D */
  hips(bodyX, bodyY) {
    return this.legs.map((leg) => ({
      x: bodyX + leg.hipX,
      y: bodyY - 0.02,
      side: leg.side,
      idx: leg.idx,
      group: leg.group,
    }));
  }
}

/** Where should the visual body sit relative to the physics feet? */
export function bodyOffset(legs, hipHeight) {
  return hipHeight;
}
