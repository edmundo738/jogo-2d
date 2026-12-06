// Tile world: grid + query helpers. Pure logic, no rendering.
import { TILE } from './constants.js';

export const T = {
  EMPTY: '.',
  STONE: '#',
  METAL: '=',
  SPIKE: '^',
  SPIKE_DOWN: 'v',
  ACID: '~',
  FOAM: ':',       // deadly coolant foam
  HAZARD: '!',     // generic deadly
};

const SOLID = new Set([T.STONE, T.METAL]);
const DEADLY = new Set([T.SPIKE, T.SPIKE_DOWN, T.ACID, T.FOAM, T.HAZARD]);

export class TileWorld {
  constructor(grid, w, h) {
    this.w = w;
    this.h = h;
    this.grid = grid; // Uint8? use string array of chars for simplicity
    this.gates = [];
  }

  charAt(tx, ty) {
    if (tx < 0 || ty < 0 || tx >= this.w || ty >= this.h) return T.EMPTY;
    return this.grid[ty * this.w + tx];
  }

  setChar(tx, ty, ch) {
    if (tx < 0 || ty < 0 || tx >= this.w || ty >= this.h) return;
    this.grid[ty * this.w + tx] = ch;
  }

  isSolid(tx, ty) {
    const ch = this.charAt(Math.floor(tx), Math.floor(ty));
    if (SOLID.has(ch)) return true;
    // closed gates act as walls
    if (this.closedGateAt && this.closedGateAt(tx, ty)) return true;
    return false;
  }

  isSolidWorld(x, y) {
    return this.isSolid(Math.floor(x / TILE), Math.floor(y / TILE));
  }

  isDeadlyTile(tx, ty) {
    return DEADLY.has(this.charAt(tx, ty));
  }

  // solid surface information used by spider legs (finds a nearby surface point)
  findSurface(x, y, maxDist = 1.0) {
    const probes = [
      [0, -1, 'floor'],
      [0, 1, 'ceiling'],
      [-1, 0, 'left'],
      [1, 0, 'right'],
    ];
    let best = null;
    for (const [dx, dy, kind] of probes) {
      for (let d = 0.02; d <= maxDist; d += 0.04) {
        const px = x + dx * d;
        const py = y + dy * d;
        if (this.isSolidWorld(px, py)) {
          best = { x: px, y: py, kind, dist: d };
          break;
        }
      }
      if (best) break;
    }
    return best;
  }

  // raycast straight down from (x,y) to find a floor top
  floorBelow(x, y, maxDist = 2.4) {
    for (let d = 0; d <= maxDist; d += 0.02) {
      const py = y - d;
      if (this.isSolidWorld(x, py)) {
        return { x, y: Math.floor(py / TILE) * TILE + TILE, dist: d };
      }
    }
    return null;
  }

  ceilingAbove(x, y, maxDist = 2.4) {
    for (let d = 0; d <= maxDist; d += 0.02) {
      const py = y + d;
      if (this.isSolidWorld(x, py)) {
        return { x, y: Math.floor(py / TILE) * TILE, dist: d };
      }
    }
    return null;
  }
}

export function makeLevelGrid(level) {
  const { w, h, build } = level;
  const grid = new Array(w * h).fill(T.EMPTY);
  const helper = {
    w,
    h,
    set(x, y, ch) {
      if (x < 0 || y < 0 || x >= w || y >= h) return helper;
      grid[y * w + x] = ch;
      return helper;
    },
    rect(x, y, rw, rh, ch) {
      for (let j = y; j < y + rh; j++) {
        for (let i = x; i < x + rw; i++) helper.set(i, j, ch);
      }
      return helper;
    },
    row(y, ch) {
      return helper.rect(0, y, w, 1, ch);
    },
    floor(y, ch = T.STONE) {
      return helper.rect(0, y, w, h - y, ch);
    },
    line(x0, y0, x1, y1, ch) {
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      for (let i = 0; i <= n; i++) {
        helper.set(
          Math.round(x0 + ((x1 - x0) * i) / n),
          Math.round(y0 + ((y1 - y0) * i) / n),
          ch
        );
      }
      return helper;
    },
    clear(x, y, rw, rh) {
      return helper.rect(x, y, rw, rh, T.EMPTY);
    },
  };
  build && build(helper);
  return { grid, w, h };
}
