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
    this.L1 = opts.L1 ?? 0.56;
    this.L2 = opts.L2 ?? 0.56;
    this.restRadius = opts.restRadius ?? 0.5;
    this.stepThreshold = opts.stepThreshold ?? 0.22;
    this.stepTime = opts.stepTime ?? 0.085;
    this.stepLift = opts.stepLift ?? 0.17;
    // How far above the physics body centre the hips sit (the renderer hangs the
    // chassis here too). Keeping IK and rendering on the same hip height is what
    // makes the legs bend instead of always being stretched to their limit.
    this.hipHeight = opts.hipHeight ?? 0.24;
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

  hipY(bodyY) {
    return bodyY + this.hipHeight;
  }

  /** Where a foot would rest on the ground under its rest point. */
  restY(leg, bodyX, bodyY, motionLean = 0) {
    const x = bodyX + leg.hipX + leg.side * this.restRadius * (1 + leg.idx * 0.05) + motionLean * (leg.idx === 0 ? 0.18 : -0.06);
    const surf = this.world.findSurface(x, bodyY, 1.5);
    if (surf && surf.kind === 'floor') return surf.y + 0.02;
    return bodyY - this.hipHeight - 0.16 + leg.idx * 0.015;
  }

  /**
   * Pulls a foot back inside the leg's reach. It prefers to slide *along the
   * floor* instead of onto an imaginary circle in the air, so a plant always
   * looks like it is touching the ground.
   */
  projectOntoReach(x, y, hipX, hipY, maxReach) {
    const dx = x - hipX;
    const dy = y - hipY;
    const len = Math.hypot(dx, dy);
    if (len <= maxReach) return { x, y };
    const surf = this.world.findSurface(x, hipY - this.hipHeight, 1.5);
    if (surf && surf.kind === 'floor') {
      const fy = surf.y + 0.02;
      const dyF = fy - hipY;
      // only slide along the floor if the floor is inside the leg's reach at
      // all -- otherwise fall back to the plain circular clamp below
      if (Math.abs(dyF) < maxReach - 0.02) {
        const dxMax = Math.sqrt(Math.max(0, maxReach * maxReach - dyF * dyF));
        return { x: hipX + Math.max(-dxMax, Math.min(dxMax, dx)), y: fy };
      }
    }
    return { x: hipX + (dx / len) * maxReach, y: hipY + (dy / len) * maxReach };
  }

  restPoint(leg, bodyX, bodyY, motionLean = 0) {
    const front = leg.idx === 0 ? 1 : 0;
    const spread = this.restRadius * (1 + leg.idx * 0.05);
    return {
      x: bodyX + leg.hipX + leg.side * spread + motionLean * (front ? 0.18 : -0.06),
      // slight stagger keeps the silhouette lively when standing still
      y: bodyY - this.hipHeight - 0.16 + leg.idx * 0.015,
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

  /**
   * Called when jumping: feet tuck up for a moment, but they are pulled in
   * towards the body first so no limb is left stretched to its limit.
   */
  tuck(bodyX = 0, bodyY = 0) {
    for (const leg of this.legs) {
      leg.stepping = false;
      const hipX = bodyX + leg.hipX;
      const hipY = this.hipY(bodyY);
      const rest = this.restPoint(leg, bodyX, bodyY, 0);
      // curl the legs in under the body for the airborne pose
      const want = { x: hipX + (rest.x - hipX) * 0.72, y: hipY + (rest.y - hipY) * 0.72 };
      const p = this.projectOntoReach(want.x, want.y, hipX, hipY, (this.L1 + this.L2) * 0.78);
      leg.foot.x = p.x;
      leg.foot.y = p.y;
      leg.from.x = p.x;
      leg.from.y = p.y;
      leg.target.x = p.x;
      leg.target.y = p.y;
      leg.lift = 0.2 + Math.random() * 0.06;
    }
  }

  /**
   * A step keeps its arc while the body runs on, so a foot can drift out of the
   * leg's reach. Re-aim it onto the circle the leg can actually draw; the drawn
   * limb then never looks hyper-extended or disconnected from the hip.
   */
  clampReach(leg, bodyX, bodyY) {
    const hipX = bodyX + leg.hipX;
    const hyp = this.hipY(bodyY);
    const p = this.projectOntoReach(leg.foot.x, leg.foot.y, hipX, hyp, (this.L1 + this.L2) * 0.95);
    if (p.x === leg.foot.x && p.y === leg.foot.y) return;
    leg.foot.x = p.x;
    leg.foot.y = p.y;
    if (leg.stepping) {
      leg.stepping = false;
      leg.planted = true;
      leg.lift = 0;
      leg.from.x = p.x;
      leg.from.y = p.y;
      leg.target.x = p.x;
      leg.target.y = p.y;
    }
  }

  update(dt, bodyX, bodyY, bodyVx, grounded) {
    const speed = Math.abs(bodyVx);
    const lean = (bodyVx / 6.4) * 0.22;
    const stepTime = this.stepTime * (grounded ? 1 : 0.75);
    const threshold = this.stepThreshold * (grounded ? 1 : 1.7);
    // A real spider keeps half of its legs on the ground while the other half
    // reaches forward, alternating. That is the rule that makes the walk read as
    // a spider instead of a jitter of eight independent legs.
    const maxAir = Math.floor(this.count / 2);

    // Airborne: the legs curl up under the chassis instead of dangling from
    // stretched limbs. It reads as a jump and keeps every foot in reach.
    if (!grounded) {
      for (const leg of this.legs) {
        leg.time += dt;
        leg.stepping = false;
        leg.planted = false;
        const hipX = bodyX + leg.hipX;
        const hipY = this.hipY(bodyY);
        const rest = this.restPoint(leg, bodyX, bodyY, 0);
        const ox = (rest.x - hipX) * 0.8;
        const oy = (rest.y - hipY) * 0.8;
        const p = this.projectOntoReach(hipX + ox, hipY + oy, hipX, hipY, (this.L1 + this.L2) * 0.8);
        // ease the foot towards the tucked pose so it does not teleport
        const k = 1 - Math.exp(-14 * dt);
        leg.foot.x += (p.x - leg.foot.x) * k;
        leg.foot.y += (p.y - leg.foot.y) * k;
        leg.lift = Math.max(0, leg.lift - dt * 3.5);
        // hard guarantee: a limb is never drawn longer than it can be
        this.clampReach(leg, bodyX, bodyY);
      }
      return;
    }

    // 1. finish / advance steps in progress
    for (const leg of this.legs) {
      leg.time += dt;
      if (!leg.stepping) continue;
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
      this.clampReach(leg, bodyX, bodyY);
    }

    // 2. decide which planted legs need to step, worst drift first
    let air = this.legs.reduce((n, l) => n + (l.stepping ? 1 : 0), 0);
    const candidates = [];
    for (const leg of this.legs) {
      leg.time += 0;
      if (leg.stepping) continue;
      if (leg.lift > 0) leg.lift = Math.max(0, leg.lift - dt * 2.4);
      this.clampReach(leg, bodyX, bodyY);
      const rest = this.restPoint(leg, bodyX, bodyY, lean);
      const drift = Math.hypot(rest.x - leg.foot.x, rest.y - leg.foot.y);
      const reachNow = Math.hypot(leg.foot.x - (bodyX + leg.hipX), leg.foot.y - this.hipY(bodyY));
      const desperate = reachNow > (this.L1 + this.L2) * 0.86;
      if (drift > threshold || desperate) candidates.push({ leg, drift: desperate ? 99 : drift, rest });
    }
    candidates.sort((a, b) => b.drift - a.drift);

    for (const { leg, rest } of candidates) {
      if (air >= maxAir) break;
      // the mirrored leg on the same hip row must stay down (alternating tripod)
      const partnerBusy = this.legs.some((o) => o !== leg && o.group === leg.group && o.stepping);
      if (partnerBusy) continue;

      const hipX = bodyX + leg.hipX;
      const hipY = this.hipY(bodyY);
      // aim slightly ahead of the rest point when running
      const target = { x: rest.x + Math.sign(bodyVx) * speed * 0.035, y: rest.y };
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
      const p = this.projectOntoReach(target.x, target.y, hipX, hipY, (this.L1 + this.L2) * 0.9);
      leg.from.x = leg.foot.x;
      leg.from.y = leg.foot.y;
      leg.target.x = p.x;
      leg.target.y = p.y;
      leg.foot.x = leg.from.x;
      leg.foot.y = leg.from.y;
      leg.stepStart = leg.time;
      leg.stepDur = stepTime * (0.8 + Math.random() * 0.5);
      leg.stepping = true;
      leg.planted = false;
      air++;
    }
  }

  /** hips for rendering, in world 2D */
  hips(bodyX, bodyY) {
    return this.legs.map((leg) => ({
      x: bodyX + leg.hipX,
      y: this.hipY(bodyY),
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
