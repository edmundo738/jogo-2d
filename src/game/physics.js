// Deterministic 2-axis tile physics. No Three.js in here so it can be unit-tested.
import { PHYS, sign } from './constants.js';

const EPS = 1e-6;

export function moveBody(body, dx, dy, world) {
  return {
    hitX: sweep(body, 'x', dx, world),
    hitY: sweep(body, 'y', dy, world),
  };
}

function tileRange(body, axis, delta, world) {
  const { halfW: hw, halfH: hh } = body;
  if (axis === 'x') {
    const y0 = Math.floor(body.y - hh + EPS);
    const y1 = Math.floor(body.y + hh - EPS);
    if (delta > 0) return [Math.floor(body.x + hw + delta), Math.floor(body.x + hw - EPS), y0, y1];
    if (delta < 0) return [Math.floor(body.x - hw + EPS), Math.floor(body.x - hw + delta), y0, y1];
    const tx = Math.floor(body.x);
    return [tx, tx, y0, y1];
  } else {
    const x0 = Math.floor(body.x - hw + EPS);
    const x1 = Math.floor(body.x + hw - EPS);
    if (delta > 0) return [Math.floor(body.y + hh + delta), Math.floor(body.y + hh - EPS), x0, x1];
    if (delta < 0) return [Math.floor(body.y - hh + EPS), Math.floor(body.y - hh + delta), x0, x1];
    const ty = Math.floor(body.y);
    return [ty, ty, x0, x1];
  }
}

function sweep(body, axis, delta, world) {
  if (delta === 0) return 0;
  const [from, to, p0, p1] = tileRange(body, axis, delta, world);
  const step = delta > 0 ? 1 : -1;
  let hit = false;

  for (let n = from; step > 0 ? n <= to : n >= to; n += step) {
    let blocked = false;
    for (let p = p0; p <= p1; p++) {
      const tx = axis === 'x' ? n : p;
      const ty = axis === 'x' ? p : n;
      if (world.isSolid(tx, ty)) {
        blocked = true;
        break;
      }
    }
    if (!blocked) continue;
    hit = true;
    const half = axis === 'x' ? body.halfW : body.halfH;
    const dir = axis === 'x' ? Math.sign(delta) : Math.sign(delta);
    if (dir > 0) body[axis] = n - half - EPS;
    else body[axis] = n + 1 + half + EPS;
    return dir;
  }
  // no tile blocked: free move
  body[axis] += delta;
  return 0;
}

// Resolve overlaps that came from teleports/squash, keeps body out of walls.
export function unstick(body, world) {
  for (let iter = 0; iter < 4; iter++) {
    const x0 = Math.floor(body.x - body.halfW + EPS);
    const x1 = Math.floor(body.x + body.halfW - EPS);
    const y0 = Math.floor(body.y - body.halfH + EPS);
    const y1 = Math.floor(body.y + body.halfH - EPS);
    let fixed = false;
    for (let ty = y0; ty <= y1 && !fixed; ty++) {
      for (let tx = x0; tx <= x1 && !fixed; tx++) {
        if (!world.isSolid(tx, ty)) continue;
        // push out along smallest penetration
        const pxLeft = body.x + body.halfW - tx;
        const pxRight = tx + 1 - (body.x - body.halfW);
        const pyBot = body.y + body.halfH - ty;
        const pyTop = ty + 1 - (body.y - body.halfH);
        const m = Math.min(pxLeft, pxRight, pyBot, pyTop);
        if (m === pyTop) body.y = ty + 1 + body.halfH + EPS;
        else if (m === pyBot) body.y = ty - body.halfH - EPS;
        else if (m === pxLeft) body.x = tx - body.halfW - EPS;
        else body.x = tx + 1 + body.halfW + EPS;
        fixed = true;
      }
    }
    if (!fixed) break;
  }
}

export function makeBody(x, y) {
  return {
    x, y,
    vx: 0, vy: 0,
    halfW: PHYS.halfW,
    halfH: PHYS.halfH,
    grounded: false,
    groundTimer: 0,
    ceiling: false,
    wallDir: 0,
    wallTimer: 0,
    facing: 1,
    coyote: 0,
    jumpBuffered: 0,
    jumpsLeft: PHYS.maxJumps,
    wallJumpLock: 0,
    wallSlide: false,
    moving: 0,
    alive: true,
  };
}

/**
 * Advance the player body one step.
 * input: { move: -1..1, jumpDown: boolean, jumpPressed: boolean }
 * world: { isSolid(tx,ty), surfaceType?(tx,ty) }
 * Returns an events object for the renderer/audio.
 */
export function stepBody(body, input, dt, world, tuning = PHYS) {
  const events = {
    landed: false,
    landedV: 0,
    jumped: false,
    doubleJump: false,
    wallJump: false,
    hitWall: false,
    hitCeiling: false,
    stepped: false,
    fellOff: false,
    moving: false,
  };

  const wasGrounded = body.grounded;

  // --- horizontal intent
  const dir = sign(input.move) * Math.min(1, Math.abs(input.move));
  body.moving = dir;
  if (dir !== 0) body.facing = dir;

  const accel = body.grounded ? tuning.accelGround : tuning.accelAir;
  if (body.wallJumpLock > 0) {
    body.wallJumpLock = Math.max(0, body.wallJumpLock - dt);
  } else if (dir !== 0) {
    body.vx += dir * accel * dt;
    body.vx = Math.max(-tuning.runSpeed, Math.min(tuning.runSpeed, body.vx));
  } else {
    const fr = (body.grounded ? tuning.frictionGround : tuning.frictionAir) * dt;
    if (Math.abs(body.vx) <= fr) body.vx = 0;
    else body.vx -= sign(body.vx) * fr;
  }

  // --- jump buffering / coyote
  if (input.jumpPressed) body.jumpBuffered = tuning.jumpBuffer;
  else body.jumpBuffered = Math.max(0, body.jumpBuffered - dt);

  body.coyote = body.grounded ? tuning.coyote : Math.max(0, body.coyote - dt);

  if (body.jumpBuffered > 0) {
    const onWall = body.wallDir !== 0 && !body.grounded;
    if (body.coyote > 0) {
      body.vy = tuning.jumpVel;
      body.grounded = false;
      body.coyote = 0;
      body.jumpBuffered = 0;
      body.jumpsLeft = tuning.maxJumps - 1;
      events.jumped = true;
    } else if (onWall) {
      body.vx = -body.wallDir * tuning.wallJumpX;
      body.vy = tuning.wallJumpY;
      body.wallJumpLock = tuning.wallJumpLock;
      body.jumpBuffered = 0;
      body.jumpsLeft = tuning.maxJumps - 1;
      body.facing = -body.wallDir;
      events.wallJump = true;
    } else if (body.jumpsLeft > 0) {
      body.vy = tuning.jumpVel * 0.92;
      body.jumpsLeft--;
      body.jumpBuffered = 0;
      events.doubleJump = true;
    }
  }

  // variable jump height: release early => cut
  if (!input.jumpDown && body.vy > 0 && !body.jumpCutDone) {
    body.vy *= tuning.jumpCut;
    body.jumpCutDone = true;
  }
  if (input.jumpDown) body.jumpCutDone = false;

  // --- gravity
  body.vy -= tuning.gravity * dt;
  if (body.vy < -tuning.maxFall) body.vy = -tuning.maxFall;

  // --- integrate with swept tile collision
  const hitX = moveBody(body, body.vx * dt, 0, world).hitX;
  if (hitX !== 0) {
    body.vx = 0;
  }

  const prevVy = body.vy;
  const hitY = moveBody(body, 0, body.vy * dt, world).hitY;
  if (hitY > 0) {
    body.ceiling = true;
    body.vy = 0;
    events.hitCeiling = true;
  } else {
    body.ceiling = false;
  }
  if (hitY < 0) {
    if (prevVy < -2) {
      events.landed = true;
      events.landedV = -prevVy;
    }
    body.vy = 0;
  }

  // --- ground / wall probes
  const groundProbe = world.isSolid(body.x - body.halfW + EPS, body.y - body.halfH - 0.03) ||
    world.isSolid(body.x + body.halfW - EPS, body.y - body.halfH - 0.03) ||
    world.isSolid(body.x, body.y - body.halfH - 0.03);
  body.grounded = groundProbe && body.vy <= 0.001;
  if (body.grounded) {
    body.jumpsLeft = tuning.maxJumps;
    body.groundTimer = 0;
  } else {
    body.groundTimer += dt;
    if (wasGrounded) events.fellOff = true;
  }

  // wall detection (probe either side)
  const wallR = world.isSolid(body.x + body.halfW + 0.05, body.y - body.halfH + 0.1) ||
    world.isSolid(body.x + body.halfW + 0.05, body.y + body.halfH - 0.1);
  const wallL = world.isSolid(body.x - body.halfW - 0.05, body.y - body.halfH + 0.1) ||
    world.isSolid(body.x - body.halfW - 0.05, body.y + body.halfH - 0.1);
  if (!body.grounded && (wallL || wallR) && dir !== 0 && sign(dir) === (wallR ? 1 : -1)) {
    body.wallDir = wallR ? 1 : -1;
    body.wallSlide = body.vy < 0;
    if (body.vy < -tuning.wallSlide) body.vy = -tuning.wallSlide;
  } else {
    body.wallDir = 0;
    body.wallSlide = false;
  }

  // --- fall out of the world
  if (body.y < -14) body.alive = false;

  return events;
}
