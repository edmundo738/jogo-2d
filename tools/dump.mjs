import { LEVELS } from '../src/game/levels.js';
import { makeLevelGrid, TileWorld } from '../src/game/world.js';

const mark = new Map();
for (const L of LEVELS) {
  const { grid, w, h } = makeLevelGrid(L);
  const world = new TileWorld(grid, w, h);
  const lines = [];
  const put = (x, y, ch) => {
    const tx = Math.floor(x), ty = Math.floor(y);
    mark.set(`${tx},${ty}`, ch);
  };
  mark.clear();
  put(L.spawn.x, L.spawn.y, 'S');
  put(L.exit.x, L.exit.y, 'E');
  for (const g of L.gems || []) put(g.x, g.y, '*');
  for (const d of L.discs || []) put(d.x, d.y, 'D');
  for (const k of L.keys || []) put(k.x, k.y, 'K');
  for (const b of L.buttons || []) put(b.x, b.y, 'B');
  for (const p of L.plates || []) put(p.x, p.y, 'P');
  for (const c of L.crates || []) put(c.x, c.y, 'C');
  for (const s of L.stalkers || []) put(s.x, s.y, 'H');
  for (const c of L.checkpoints || []) put(c.x, c.y, 'x');
  for (const gt of L.gates || []) for (let j = 0; j < gt.h; j++) for (let i = 0; i < gt.w; i++) put(gt.x + i, gt.y + j, 'G');

  console.log(`\n=== ${L.name} (${w}x${h}) spawn=${L.spawn.x},${L.spawn.y} exit=${L.exit.x},${L.exit.y}`);
  for (let ty = h - 1; ty >= 0; ty--) {
    let row = String(ty).padStart(2) + ' ';
    for (let tx = 0; tx < w; tx++) {
      const mk = mark.get(`${tx},${ty}`);
      row += mk || grid[ty * w + tx];
    }
    lines.push(row);
  }
  console.log(lines.join('\n'));
  let ruler = '   ';
  for (let tx = 0; tx < w; tx++) ruler += (tx % 10 === 0 ? String(Math.floor(tx / 10)) : tx % 10 === 5 ? '+' : '.');
  console.log(ruler);
}
