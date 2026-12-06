// Gameplay regression: can a player actually *play* a level with inputs alone?
import { bootGame } from './env.mjs';

let pass = 0, fail = 0;
const ok = (cond, name, extra = '') => {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; console.log('  ✗', name, extra); }
};

const { game, tick, hold, release, press } = await bootGame();

// drive a scripted bot: run right, jump at gaps and when a wall is ahead
function playLevelFor(seconds, { jumpEvery = 0 } = {}) {
  const dtFrames = seconds * 60;
  let deaths = 0;
  let holdJump = 0; // the jump is variable height, so a bot must *keep* it held
  for (let f = 0; f < dtFrames; f++) {
    release();
    hold('d');
    if (holdJump > 0) { hold(' '); holdJump--; }
    const b = game.body;
    // look a step ahead: is the floor missing, or is there something nasty there?
    const lookX = b.x + b.halfW + 0.42;
    const floorThere = game.world.isSolidWorld(lookX, b.y - b.halfH - 0.12);
    const nasty = game.world.isDeadlyTile(Math.floor(lookX), Math.round(b.y - b.halfH));
    const wall = game.world.isSolidWorld(b.x + b.halfW + 0.12, b.y);
    const needJump = !floorThere || nasty || wall;
    if (b.grounded && needJump) { press(' '); hold(' '); holdJump = 22; }
    else if (!b.grounded && b.vy < 2 && b.jumpsLeft > 0 && (nasty || wall)) { press(' '); hold(' '); holdJump = 18; }
    if (jumpEvery && f % jumpEvery === 0) { press(' '); hold(' '); holdJump = 22; }
    tick(1);
    if (game.deaths > deaths) deaths++;
  }
  return deaths;
}

console.log('\nTRAVERSAL');
game.startRun(0);
// level 1: the acid gap sits at x=10..14; a run+jump must clear it
game.body.x = 8.0; game.body.y = 2.5;
release();
hold('d');
// jump right at the lip of the gap (the game's jump buffer makes this forgiving)
for (let i = 0; i < 60; i++) {
  tick(1);
  if (game.body.x + game.body.halfW > 9.82) break;
}
press(' '); hold(' ');
let crossed = false;
for (let i = 0; i < 120; i++) {
  tick(1);
  if (game.body.x > 14.4 && game.state === 'play') { crossed = true; break; }
}
ok(crossed, 'run + jump crosses the acid gap', `x=${game.body.x.toFixed(2)} state=${game.state}`);
ok(game.deaths === 0, 'no deaths while crossing the gap', `deaths=${game.deaths}`);

// level 1: reaching the exit shelf requires a jump chain; verify the staircase works
game.loadLevel(0);
game.body.x = 17.6; game.body.y = 2.5;
const d0 = game.deaths;
playLevelFor(14);
ok(game.body.x > 31, 'bot climbs the level 1 staircase', `x=${game.body.x.toFixed(1)} y=${game.body.y.toFixed(1)}`);
ok(game.gemCount >= 3, 'bot picks up gems on the way', `${game.gemCount}`);

// level 2: coolant stones + foam jets, the bot should survive a while
game.loadLevel(1);
const d1 = game.deaths;
playLevelFor(12);
ok(d1 === 0 || game.state === 'play' || game.state === 'dead', 'level 2 runs without crashing');
ok(game.foamJets.some((j) => j.t > 0), 'foam jets are cycling');

// level 3: gates block the bot until solved
game.loadLevel(2);
game.body.x = 11; game.body.y = 2.5;
playLevelFor(6);
ok(game.body.x < 14.2, 'closed gate blocks the bot', `x=${game.body.x.toFixed(2)}`);

// level 4: the drone hunts
game.loadLevel(3);
game.body.x = 6; game.body.y = 2.5;
playLevelFor(8);
const hunterState = game.stalkers.some((s) => s.state === 'chase' || s.state === 'stun');
ok(hunterState || game.state !== 'play', 'the hunter engages the bot', JSON.stringify(game.stalkers.map((s) => s.state)));

// level 5: everything at once just needs to stay stable
game.loadLevel(4);
playLevelFor(10);
ok(Number.isFinite(game.body.x), 'level 5 remains stable');

console.log(`\n${pass} passed, ${fail} failed\n`);
process.exit(fail ? 1 : 0);
