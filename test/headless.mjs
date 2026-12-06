// Headless smoke test: runs the real game against jsdom + a fake WebGL context.
import { bootGame } from './env.mjs';

let pass = 0, fail = 0;
const ok = (cond, name, extra = '') => {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; console.log('  ✗', name, extra); }
};

console.log('\nBOOT');
let game, input, tick, press, hold, release, errors, THREE;
try {
  ({ game, input, tick, press, hold, release, errors, THREE } = await bootGame());
  ok(true, 'game constructs');
} catch (e) {
  console.log('  ✗ game constructs', e.stack);
  process.exit(1);
}
ok(game.state === 'title', 'starts on title screen');

game.startRun(0);
ok(game.state === 'play', 'starts playing level 1');
ok(!!game.body && !!game.world, 'player body + world exist');
ok(game.gems.length > 0, 'gems spawned', String(game.gems.length));
ok(game.player.legs.legs.length === 8, 'robot has 8 IK legs');

console.log('\nSIMULATED PLAY (level 1)');
const x0 = game.body.x;
hold('d');
tick(30);
ok(game.body.x > x0 + 2.2, 'robot moves right when holding D', `x=${game.body.x.toFixed(2)}`);
ok(game.body.grounded || game.body.y > 2, 'robot runs along the floor');
const yBefore = game.body.y;
press(' '); hold(' ');
tick(12);
ok(game.body.y > yBefore + 0.5, 'jumping gains height', `${yBefore.toFixed(2)} -> ${game.body.y.toFixed(2)}`);
tick(8);
release();
tick(60);
ok(Number.isFinite(game.body.x) && Number.isFinite(game.body.y), 'position stays finite after 5s');

const gem = game.gems.find((g) => !g.taken);
if (gem) {
  game.body.x = gem.x; game.body.y = gem.y;
  tick(2);
  ok(gem.taken || game.gemCount > 0, 'gem can be collected');
} else ok(false, 'a gem exists to collect');

game.body.x = 18.5; game.body.y = 3.2;
tick(6);
ok(game.state === 'dead' || game.deaths > 0, 'spikes kill the robot', `state=${game.state}`);
for (let i = 0; i < 200 && game.state !== 'play'; i++) tick(1);
ok(game.state === 'play', 'robot respawns after death', game.state);

game.body.x = game.portal.x; game.body.y = game.portal.y;
tick(4);
ok(game.state === 'complete', 'touching the exit completes the level', game.state);

console.log('\nALL LEVELS LOAD + RUN');
for (let i = 0; i < 5; i++) {
  try {
    game.loadLevel(i);
    ok(game.state === 'play', `level ${i + 1} (${game.level.name}) loads`);
    ok(game.player.legs.legs.length === 8, `level ${i + 1}: legs rebuilt`);
    for (let f = 0; f < 180; f++) {
      release();
      if (f < 90) hold('d'); else hold('a');
      if (f % 45 === 0) { press(' '); hold(' '); }
      else if (f % 45 === 12) release();
      tick(1);
    }
    ok(Number.isFinite(game.body.x), `level ${i + 1}: no numeric explosion`);
  } catch (e) {
    ok(false, `level ${i + 1} runs`, e.stack);
  }
}

console.log('\nHAZARDS');
{
  game.loadLevel(1);
  const jet = game.foamJets[0];
  ok(!!jet, 'foam jets exist in level 2');
  jet.t = jet.phase;
  game.body.x = jet.x; game.body.y = jet.y + 0.9;
  for (let f = 0; f < 80 && game.state === 'play'; f++) tick(1);
  ok(game.state === 'dead' || game.deaths > 0, 'a foam jet kills the robot');
}
{
  game.loadLevel(3);
  const s = game.stalkers[0];
  ok(!!s, 'stalkers exist in level 4');
  game.body.x = s.x - 1.4; game.body.y = s.y;
  let chased = false;
  for (let f = 0; f < 40; f++) { tick(1); if (s.state === 'chase' || s.alert > 0) chased = true; }
  ok(chased, 'drone notices the player in line of sight');
  game.state = 'play'; game.deathT = 0;
  game.body.x = s.x; game.body.y = s.y + 1.1; game.body.vy = -9;
  tick(4);
  ok(s.state === 'stun', 'stomping a drone stuns it', s.state);
}

const realErrors = errors.filter((e) => {
  const s = String(e);
  return !s.includes('WebGL') && !s.includes('not implemented') && !s.includes('THREE.');
});
console.log('\nERRORS');
ok(realErrors.length === 0, 'no runtime errors', realErrors.slice(0, 4).join('\n'));

console.log(`\n${pass} passed, ${fail} failed\n`);
process.exit(fail ? 1 : 0);
