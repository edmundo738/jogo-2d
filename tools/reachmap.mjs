import { simulateReach } from '../test/reach2.mjs';
import { LEVELS } from '../src/game/levels.js';
const idx = parseInt(process.argv[2] || '2', 10);
const L = LEVELS[idx];
const r = simulateReach(L);
const rs = new Set(r.reachSpots.map(r.keyOf));
let ruler = '    ';
for (let tx = 0; tx < L.w; tx++) ruler += (tx % 10 === 0 ? String(Math.floor(tx / 10)) : '.');
console.log(ruler);
for (let ty = L.h - 1; ty >= 0; ty--) {
  let row = String(ty).padStart(2) + '  ';
  for (let tx = 0; tx < L.w; tx++) {
    const c = r.grid[ty * L.w + tx];
    row += rs.has(`${tx + 0.5},${ty}`) ? 'o' : (c === '.' ? ' ' : c);
  }
  console.log(row);
}
console.log('problems:', r.problems);
