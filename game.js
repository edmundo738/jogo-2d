const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const restartBtn = document.getElementById('restart');

const WORLD = { width: canvas.width, height: canvas.height };

const keys = new Set();
window.addEventListener('keydown', (e) => keys.add(e.key.toLowerCase()));
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

const level = {
  walls: [
    { x: 160, y: 70, w: 25, h: 360 },
    { x: 320, y: 0, w: 25, h: 280 },
    { x: 320, y: 340, w: 25, h: 180 },
    { x: 500, y: 90, w: 25, h: 430 },
    { x: 690, y: 0, w: 25, h: 320 },
    { x: 690, y: 380, w: 25, h: 140 },
    { x: 760, y: 210, w: 100, h: 25 },
  ],
  switches: [
    { x: 250, y: 455, w: 32, h: 32, active: false },
    { x: 600, y: 35, w: 32, h: 32, active: false },
  ],
  portalGate: { x: 830, y: 330, w: 16, h: 110, open: false },
  goal: { x: 850, y: 355, w: 36, h: 60 },
  lasers: [
    {
      x: 215,
      y: 130,
      w: 100,
      h: 14,
      dir: 1,
      speed: 1.8,
      minY: 130,
      maxY: 240,
    },
    {
      x: 530,
      y: 330,
      w: 140,
      h: 14,
      dir: -1,
      speed: 2.2,
      minY: 220,
      maxY: 410,
    },
  ],
};

const player = {
  x: 45,
  y: 70,
  radius: 16,
  vx: 0,
  vy: 0,
  accel: 0.6,
  maxSpeed: 5,
  friction: 0.92,
};

let won = false;

function circleRectCollision(cx, cy, r, rect) {
  const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy < r * r;
}

function reset() {
  player.x = 45;
  player.y = 70;
  player.vx = 0;
  player.vy = 0;
  won = false;
  level.switches.forEach((s) => (s.active = false));
  level.portalGate.open = false;
  statusEl.textContent = 'Colete os 2 botões para abrir o portal.';
}

function updatePortalState() {
  const activeCount = level.switches.filter((s) => s.active).length;
  level.portalGate.open = activeCount === level.switches.length;
  if (!won) {
    statusEl.textContent = level.portalGate.open
      ? 'Portal aberto! Vá até a bandeira verde.'
      : `Botões ativados: ${activeCount}/${level.switches.length}`;
  }
}

function updatePlayer() {
  if (won) return;

  const up = keys.has('w') || keys.has('arrowup');
  const down = keys.has('s') || keys.has('arrowdown');
  const left = keys.has('a') || keys.has('arrowleft');
  const right = keys.has('d') || keys.has('arrowright');

  if (up) player.vy -= player.accel;
  if (down) player.vy += player.accel;
  if (left) player.vx -= player.accel;
  if (right) player.vx += player.accel;

  player.vx *= player.friction;
  player.vy *= player.friction;
  player.vx = Math.max(-player.maxSpeed, Math.min(player.maxSpeed, player.vx));
  player.vy = Math.max(-player.maxSpeed, Math.min(player.maxSpeed, player.vy));

  player.x += player.vx;
  resolveCollisions('x');
  player.y += player.vy;
  resolveCollisions('y');

  player.x = Math.max(player.radius, Math.min(WORLD.width - player.radius, player.x));
  player.y = Math.max(player.radius, Math.min(WORLD.height - player.radius, player.y));
}

function resolveCollisions(axis) {
  const blockers = [...level.walls];
  if (!level.portalGate.open) blockers.push(level.portalGate);

  for (const rect of blockers) {
    if (!circleRectCollision(player.x, player.y, player.radius, rect)) continue;

    const nearestX = Math.max(rect.x, Math.min(player.x, rect.x + rect.w));
    const nearestY = Math.max(rect.y, Math.min(player.y, rect.y + rect.h));
    const dx = player.x - nearestX;
    const dy = player.y - nearestY;

    if (axis === 'x') {
      if (dx > 0) player.x = rect.x + rect.w + player.radius;
      else player.x = rect.x - player.radius;
      player.vx *= -0.55;
    }

    if (axis === 'y') {
      if (dy > 0) player.y = rect.y + rect.h + player.radius;
      else player.y = rect.y - player.radius;
      player.vy *= -0.55;
    }
  }
}

function updateSwitchesAndHazards() {
  if (won) return;

  for (const laser of level.lasers) {
    laser.y += laser.speed * laser.dir;
    if (laser.y <= laser.minY || laser.y >= laser.maxY) laser.dir *= -1;

    if (circleRectCollision(player.x, player.y, player.radius, laser)) {
      statusEl.textContent = 'Você foi atingido por um laser. Tentando de novo...';
      reset();
      return;
    }
  }

  for (const sw of level.switches) {
    if (!sw.active && circleRectCollision(player.x, player.y, player.radius, sw)) {
      sw.active = true;
      updatePortalState();
    }
  }

  if (
    level.portalGate.open &&
    circleRectCollision(player.x, player.y, player.radius, level.goal)
  ) {
    won = true;
    statusEl.textContent = 'Parabéns! Você escapou e chegou ao destino!';
  }
}

function drawRect(rect, color) {
  ctx.fillStyle = color;
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
}

function draw() {
  ctx.clearRect(0, 0, WORLD.width, WORLD.height);

  drawRect({ x: 0, y: 0, w: WORLD.width, h: WORLD.height }, '#12162f');

  level.walls.forEach((w) => drawRect(w, '#2a304f'));

  level.switches.forEach((sw) => {
    drawRect(sw, sw.active ? '#30e2ff' : '#1d7e93');
    ctx.strokeStyle = '#d8f7ff';
    ctx.strokeRect(sw.x + 4, sw.y + 4, sw.w - 8, sw.h - 8);
  });

  level.lasers.forEach((laser) => {
    drawRect(laser, '#ff3b5d');
    ctx.fillStyle = '#ffa2b2';
    ctx.fillRect(laser.x + 8, laser.y + 3, laser.w - 16, laser.h - 6);
  });

  drawRect(level.portalGate, level.portalGate.open ? '#3c4c75' : '#cc4f6f');
  drawRect(level.goal, '#49d574');
  ctx.fillStyle = '#0d381a';
  ctx.fillRect(level.goal.x + 8, level.goal.y + 8, 20, 44);

  ctx.beginPath();
  ctx.arc(player.x, player.y, player.radius, 0, Math.PI * 2);
  ctx.fillStyle = '#ff4f4f';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#ffc2c2';
  ctx.stroke();
}

function loop() {
  updatePlayer();
  updateSwitchesAndHazards();
  draw();
  requestAnimationFrame(loop);
}

restartBtn.addEventListener('click', reset);

reset();
loop();
