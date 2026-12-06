// Level definitions: terrain + puzzle entities. Pure data, no rendering.
// Y is UP. Row 0 is the bottom of the map. A solid tile at row R means you
// stand on top of it at y = R + 1.
import { T } from './world.js';

function base(w, h) {
  return {
    w, h,
    spawn: { x: 3, y: 3 },
    exit: { x: w - 5, y: 3 },
    gems: [], discs: [], keys: [],
    gates: [], buttons: [], plates: [],
    crates: [], stalkers: [], foamJets: [],
    lamps: [], checkpoints: [], decor: [],
    tint: 0x9fe8ff,
    accent: 0x6ff2ff,
  };
}

/* ------------------------------------------------------------------ */
/* 1 — BOOT SEQUENCE : movement, jumping, first spikes                */
/* ------------------------------------------------------------------ */
const level1 = () => {
  const w = 44, h = 16;
  const L = base(w, h);
  L.name = 'BOOT SEQUENCE';
  L.subtitle = 'sistema: acordando';
  L.hint = 'A / D para andar · ESPAÇO para pular · ESPAÇO no ar = salto duplo';
  L.tint = 0x8fd0ff;
  L.accent = 0x6ff2ff;
  L.spawn = { x: 2.6, y: 2.5 };
  L.exit = { x: 39, y: 9.45 };
  L.build = (g) => {
    g.rect(0, 0, w, 2, T.STONE);            // ground, surface y=2
    g.rect(0, 0, 1, h, T.STONE);
    g.rect(w - 1, 0, 1, h, T.STONE);
    g.rect(0, h - 1, w, 1, T.STONE);

    // wide, readable acid gap (x=10..14) with a stone island in the middle
    g.clear(10, 0, 4, 2);
    g.rect(10, 0, 4, 2, T.ACID);
    g.rect(11, 2, 2, 1, T.STONE);           // island surface y=3, breaks the gap in two

    // spikes
    g.rect(18, 2, 2, 1, T.SPIKE);

    // staircase up to the exit shelf
    g.rect(21, 3, 4, 1, T.METAL);           // surface 4
    g.rect(26, 5, 4, 1, T.METAL);           // surface 6
    g.rect(31, 7, 4, 1, T.METAL);           // surface 8
    g.rect(34, 8, 7, 1, T.STONE);           // surface 9, exit shelf

    // meta perch
    g.rect(36, 11, 3, 1, T.METAL);          // surface 12

    // scenery
    g.rect(6, 2, 1, 2, T.STONE);
    g.rect(24, 2, 2, 3, T.STONE);
  };
  L.gems = [
    { x: 4.6, y: 3.45 }, { x: 7.6, y: 3.45 },
    { x: 11.5, y: 4.2 }, { x: 13, y: 3.45 },
    { x: 18.5, y: 3.45 },
    { x: 22.5, y: 4.45 }, { x: 27.5, y: 6.45 }, { x: 32, y: 8.45 },
    { x: 36.5, y: 9.45 }, { x: 37, y: 12.45 },
  ];
  L.discs = [{ x: 37, y: 12.45 }];
  L.lamps = [
    { x: 8, y: 8, color: 0x6ff2ff, intensity: 24 },
    { x: 24, y: 10, color: 0xffb3f0, intensity: 20 },
    { x: 38, y: 12, color: 0x67ffb0, intensity: 20 },
  ];
  L.checkpoints = [{ x: 22.5, y: 4.45 }];
  L.decor = [
    { x: 5, y: 2, type: 'pipes' }, { x: 16, y: 2, type: 'vent' },
    { x: 29, y: 2, type: 'pipes' }, { x: 41, y: 2, type: 'vent' },
  ];
  return L;
};

/* ------------------------------------------------------------------ */
/* 2 — COOLANT FLOOD : timed foam jets + climb shaft                  */
/* ------------------------------------------------------------------ */
const level2 = () => {
  const w = 46, h = 17;
  const L = base(w, h);
  L.name = 'COOLANT FLOOD';
  L.subtitle = 'setor: refrigeração';
  L.hint = 'Espuma mata. Espere o ritmo, pule as pedras e suba o poço de manutenção.';
  L.tint = 0x7fb6ff;
  L.accent = 0x9fe8ff;
  L.spawn = { x: 3.2, y: 2.5 };
  L.exit = { x: 42.5, y: 2.45 };
  L.build = (g) => {
    g.rect(0, 0, w, 2, T.STONE);
    g.rect(0, 0, 1, h, T.STONE);
    g.rect(w - 1, 0, 1, h, T.STONE);
    g.rect(0, h - 1, w, 1, T.STONE);

    // coolant floor
    g.clear(9, 0, 22, 2);
    g.rect(9, 0, 22, 2, T.FOAM);

    // stepping stones over the flood
    g.rect(10, 3, 3, 1, T.METAL);
    g.rect(14, 4, 3, 1, T.METAL);
    g.rect(19, 3, 3, 1, T.METAL);
    g.rect(24, 4, 3, 1, T.METAL);
    g.rect(28, 5, 3, 1, T.METAL);

    // --- maintenance shaft (bonus climb, disc at the top)
    g.rect(20, 6, 1, 10, T.METAL);          // left wall  y=6..15
    g.rect(24, 6, 1, 10, T.METAL);          // right wall
    g.rect(21, 4, 1, 1, T.METAL);           // first step (top y=5)
    g.rect(23, 7, 1, 1, T.METAL);           // nub, top y=8
    g.rect(21, 10, 1, 1, T.METAL);          // nub, top y=11
    g.rect(23, 13, 1, 1, T.METAL);          // nub, top y=14

    // platforms toward the exit
    g.rect(31, 4, 3, 1, T.METAL);
    g.rect(35, 3, 4, 1, T.METAL);
    g.rect(38, 0, 7, 2, T.STONE);           // right ground
    g.rect(39, 2, 1, 1, T.SPIKE);

    g.rect(5, 6, 2, 1, T.METAL);            // little roof
  };
  L.foamJets = [
    { x: 11.5, y: 2, period: 2.0, phase: 0.0, on: 0.9, height: 3.4 },
    { x: 15.5, y: 2, period: 2.0, phase: 0.6, on: 0.9, height: 3.8 },
    { x: 20.5, y: 1, period: 2.2, phase: 1.2, on: 0.9, height: 4.2 },
    { x: 25.5, y: 2, period: 2.2, phase: 0.3, on: 0.9, height: 4.0 },
    { x: 29.5, y: 2, period: 2.4, phase: 1.0, on: 0.9, height: 4.2 },
  ];
  L.gems = [
    { x: 6.5, y: 3.45 }, { x: 8, y: 7.45 },
    { x: 11.5, y: 4.45 }, { x: 15.5, y: 5.45 }, { x: 20.5, y: 4.45 },
    { x: 25.5, y: 5.45 },
    { x: 22.5, y: 6.5 }, { x: 23.5, y: 8.45 }, { x: 22.5, y: 10.4 },
    { x: 21.5, y: 11.45 }, { x: 23.5, y: 14.45 }, { x: 22.5, y: 15.45 },
    { x: 32.5, y: 5.45 }, { x: 36.5, y: 4.45 }, { x: 41.5, y: 3.45 },
  ];
  L.discs = [{ x: 22.5, y: 15.45 }];
  L.lamps = [
    { x: 6, y: 9, color: 0x9fe8ff, intensity: 24 },
    { x: 22.5, y: 13, color: 0x6ff2ff, intensity: 22 },
    { x: 41, y: 10, color: 0x67ffb0, intensity: 22 },
  ];
  L.checkpoints = [{ x: 29.5, y: 6.45 }, { x: 39, y: 2.45 }];
  L.decor = [
    { x: 5, y: 2, type: 'pipes' }, { x: 8, y: 2, type: 'vent' },
    { x: 33, y: 2, type: 'pipes' }, { x: 41, y: 2, type: 'vent' },
    { x: 11, y: 2, type: 'jetbase' }, { x: 15, y: 2, type: 'jetbase' },
    { x: 20, y: 2, type: 'jetbase' }, { x: 25, y: 2, type: 'jetbase' },
    { x: 29, y: 2, type: 'jetbase' },
  ];
  return L;
};

/* ------------------------------------------------------------------ */
/* 3 — LOCKSMITH : plates, crates, timed buttons, gates               */
/* ------------------------------------------------------------------ */
const level3 = () => {
  const w = 48, h = 18;
  const L = base(w, h);
  L.name = 'LOCKSMITH';
  L.subtitle = 'setor: manutenção';
  L.hint = 'Empurre caixas contra elas. Caixa em cima da placa mantém a grade aberta.';
  L.tint = 0xffc38f;
  L.accent = 0xffb347;
  L.spawn = { x: 3.2, y: 2.5 };
  L.exit = { x: 45.5, y: 2.45 };
  L.build = (g) => {
    g.rect(0, 0, w, 2, T.STONE);
    g.rect(0, 0, 1, h, T.STONE);
    g.rect(w - 1, 0, 1, h, T.STONE);
    g.rect(0, h - 1, w, 1, T.STONE);

    // ---- room A : push crate onto plate
    g.rect(14, 5, 1, 2, T.STONE);           // lintel above gate 0
    // gate 0 covers x=14, y=2..4 (entity, not grid)
    g.rect(5, 4, 3, 1, T.METAL);            // little shelf (optional gem)

    // ---- room B : drop the crate from the shelf onto the plate
    g.rect(18, 6, 7, 1, T.STONE);           // upper shelf, surface y=7
    g.rect(24, 2, 1, 4, T.METAL);           // inner wall
    // gate 1 at x=28, y=2..4
    g.rect(28, 5, 1, 3, T.STONE);           // lintel above gate 1
    g.rect(22, 2, 1, 1, T.SPIKE);           // spikes in the pit below the shelf

    // ---- room C : timed button + gate 2
    g.rect(33, 3, 6, 1, T.METAL);           // platform for button 1 (surface y=4)
    g.rect(39, 6, 1, 6, T.STONE);
    // gate 2 at x=39, y=2..4
    g.rect(39, 5, 1, 1, T.STONE);
    g.rect(42, 2, 2, 1, T.SPIKE);           // spikes near the exit approach

    // ---- bonus tower on the far right (disc)
    g.rect(41, 4, 2, 1, T.METAL);
    g.rect(44, 6, 2, 1, T.METAL);

    // ---- ceiling gear
    g.rect(20, 12, 1, 4, T.METAL);
    g.rect(10, 11, 3, 1, T.METAL);
  };
  L.gates = [
    { x: 14, y: 2, w: 1, h: 3, group: 0 },
    { x: 28, y: 2, w: 1, h: 3, group: 1 },
    { x: 39, y: 2, w: 1, h: 3, group: 2 },
  ];
  L.plates = [
    { x: 12, y: 2, group: 0 },              // crate goes here (room A)
    { x: 25.5, y: 2, group: 1 },            // crate falls here from the shelf
  ];
  L.buttons = [
    { x: 36, y: 4, group: 2, stay: 5.5 },   // timed
  ];
  L.crates = [
    { x: 8.5, y: 2.5, w: 1, h: 1 },
    { x: 20.5, y: 7.5, w: 1, h: 1 },
    { x: 30.5, y: 2.5, w: 1, h: 1 },        // spare crate, can also press plate 1
  ];
  L.gems = [
    { x: 6, y: 5.45 }, { x: 9.5, y: 3.45 }, { x: 12, y: 3.45 },
    { x: 19, y: 7.45 }, { x: 22.5, y: 7.45 }, { x: 26.5, y: 3.45 },
    { x: 31, y: 3.45 }, { x: 35, y: 4.45 }, { x: 41, y: 3.45 },
    { x: 46, y: 3.45 }, { x: 44.5, y: 7.45 },
  ];
  L.discs = [{ x: 44.5, y: 7.45 }];
  L.lamps = [
    { x: 8, y: 10, color: 0xffb347, intensity: 24 },
    { x: 22, y: 11, color: 0xffb347, intensity: 22 },
    { x: 36, y: 11, color: 0xffd166, intensity: 24 },
    { x: 45, y: 9, color: 0x67ffb0, intensity: 20 },
  ];
  L.checkpoints = [{ x: 20, y: 7.45 }, { x: 33, y: 4.45 }];
  L.decor = [
    { x: 5, y: 2, type: 'pipes' }, { x: 16, y: 2, type: 'vent' },
    { x: 30, y: 2, type: 'pipes' }, { x: 43, y: 2, type: 'vent' },
  ];
  return L;
};

/* ------------------------------------------------------------------ */
/* 4 — THE HUNTER : stalker drones, cover, sight-lines               */
/* ------------------------------------------------------------------ */
const level4 = () => {
  const w = 50, h = 18;
  const L = base(w, h);
  L.name = 'THE HUNTER';
  L.subtitle = 'setor: caça';
  L.hint = 'Olhos vermelhos = te viram. Quebre a linha de visão atrás das caixas.';
  L.tint = 0xff9c8f;
  L.accent = 0xff8a3d;
  L.spawn = { x: 3.2, y: 2.5 };
  L.exit = { x: 46.5, y: 2.45 };
  L.build = (g) => {
    g.rect(0, 0, w, 2, T.STONE);
    g.rect(0, 0, 1, h, T.STONE);
    g.rect(w - 1, 0, 1, h, T.STONE);
    g.rect(0, h - 1, w, 1, T.STONE);

    // corridor cover pillars
    g.rect(9, 2, 1, 2, T.STONE);
    g.rect(13, 2, 1, 3, T.STONE);
    g.rect(17, 2, 1, 2, T.STONE);
    g.rect(16, 5, 3, 1, T.METAL);

    // acid pit
    g.clear(21, 0, 5, 2);
    g.rect(21, 0, 5, 2, T.ACID);
    g.rect(22, 3, 3, 1, T.METAL);

    // tall wall, wall-jump up to the gallery
    g.rect(27, 5, 2, 1, T.METAL);           // step up toward the gallery
    g.rect(30, 2, 1, 8, T.STONE);
    g.rect(29, 2, 1, 3, T.STONE);
    g.rect(31, 2, 1, 3, T.STONE);
    g.rect(33, 8, 9, 1, T.METAL);           // gallery surface y=9
    g.rect(38, 12, 3, 1, T.METAL);          // high perch
    g.rect(43, 8, 1, 5, T.STONE);           // divider

    // final room
    g.rect(44, 0, 5, 2, T.STONE);
    g.rect(44, 3, 1, 1, T.METAL);
    g.rect(47, 2, 1, 1, T.SPIKE);
  };
  L.crates = [
    { x: 11, y: 2.5, w: 1, h: 1 },
    { x: 15.5, y: 2.5, w: 1, h: 1 },
    { x: 24, y: 4.5, w: 1, h: 1 },
    { x: 35, y: 9.5, w: 1, h: 1 },
    { x: 46.5, y: 2.5, w: 1, h: 1 },
  ];
  L.stalkers = [
    { x: 8, y: 2.9, range: 6, speed: 2.2, view: 4.2, patrol: 'x' },
    { x: 23, y: 4.2, range: 4, speed: 2.0, view: 3.8, patrol: 'x' },
    { x: 35, y: 9.9, range: 6, speed: 2.6, view: 4.6, patrol: 'x' },
  ];
  L.gems = [
    { x: 6, y: 3.45 }, { x: 11.5, y: 4.45 }, { x: 17.5, y: 6.45 },
    { x: 23.5, y: 4.45 }, { x: 28, y: 5.45 }, { x: 30.5, y: 9.45 },
    { x: 35.5, y: 10.45 }, { x: 39, y: 13.45 }, { x: 41, y: 9.45 },
    { x: 45, y: 4.45 }, { x: 48, y: 3.45 },
  ];
  L.discs = [{ x: 39, y: 13.45 }];
  L.lamps = [
    { x: 8, y: 11, color: 0xff8a3d, intensity: 24 },
    { x: 24, y: 12, color: 0xff5d73, intensity: 26 },
    { x: 36, y: 6, color: 0xff8a3d, intensity: 20 },
    { x: 46, y: 8, color: 0x67ffb0, intensity: 22 },
  ];
  L.checkpoints = [{ x: 33.5, y: 9.45 }, { x: 45, y: 4.45 }];
  L.decor = [
    { x: 5, y: 2, type: 'pipes' }, { x: 20, y: 2, type: 'vent' },
    { x: 33, y: 2, type: 'pipes' }, { x: 42, y: 2, type: 'vent' },
  ];
  return L;
};

/* ------------------------------------------------------------------ */
/* 5 — THE NEST : everything, final climb                            */
/* ------------------------------------------------------------------ */
const level5 = () => {
  const w = 58, h = 23;
  const L = base(w, h);
  L.name = 'THE NEST';
  L.subtitle = 'setor: núcleo';
  L.hint = 'Tudo junto: jatos, grades, caixas e caçadores. A chave abre a torre final.';
  L.tint = 0xc9a6ff;
  L.accent = 0xb98cff;
  L.spawn = { x: 3.2, y: 2.5 };
  L.exit = { x: 55, y: 18.45 };
  L.build = (g) => {
    g.rect(0, 0, w, 2, T.STONE);            // ground, surface y=2
    g.rect(0, 0, 1, h, T.STONE);
    g.rect(w - 1, 0, 1, h, T.STONE);
    g.rect(0, h - 1, w, 1, T.STONE);

    // ---- A: acid gap
    g.clear(9, 0, 4, 2);
    g.rect(9, 0, 4, 2, T.ACID);
    g.rect(10, 3, 2, 1, T.METAL);           // surface 4

    // ---- B: spikes
    g.rect(15, 2, 3, 1, T.SPIKE);
    g.rect(14, 4, 3, 1, T.METAL);           // surface 5

    // ---- C: coolant corridor + bridge
    g.clear(22, 0, 6, 1);
    g.rect(22, 0, 6, 1, T.FOAM);
    g.rect(21, 0, 1, 1, T.STONE);           // lip
    g.rect(28, 0, 1, 1, T.STONE);

    // ---- D: coolant bridge -> timed button, gate 0 at x=33
    g.rect(22, 4, 6, 1, T.METAL);           // surface 5
    g.rect(29, 4, 4, 1, T.METAL);           // surface 5, holds the button
    g.rect(33, 5, 1, 5, T.STONE);           // lintel above gate 0

    // ---- E: crate + plate room, gate 1 at x=44
    g.rect(35, 3, 2, 1, T.METAL);           // step, surface 4
    g.rect(38, 5, 2, 1, T.METAL);           // step, surface 6 (key sits here)
    g.rect(44, 5, 1, 13, T.STONE);          // lintel/wall above gate 1

    // ---- G: final tower (zigzag, no overhangs), gate 2 (key) at the bottom
    g.rect(48, 5, 1, 17, T.STONE);          // tower wall above the gate
    g.rect(50, 3, 2, 1, T.METAL);           // surface 4
    g.rect(54, 6, 2, 1, T.METAL);           // surface 7
    g.rect(50, 9, 2, 1, T.METAL);           // surface 10
    g.rect(54, 12, 2, 1, T.METAL);          // surface 13
    g.rect(50, 15, 2, 1, T.METAL);          // surface 16
    g.rect(54, 17, 3, 1, T.METAL);          // surface 18 (exit shelf)
  };
  L.gates = [
    { x: 33, y: 2, w: 1, h: 3, group: 0 },   // timed button
    { x: 44, y: 2, w: 1, h: 3, group: 1 },   // crate on plate
    { x: 48, y: 2, w: 1, h: 3, group: 2, key: true },
  ];
  L.buttons = [{ x: 31, y: 5, group: 0, stay: 4 }];
  L.plates = [{ x: 37, y: 2, group: 1 }];
  L.crates = [
    { x: 34.5, y: 2.5, w: 1, h: 1 },
    { x: 41, y: 2.5, w: 1, h: 1 },
    { x: 46.5, y: 2.5, w: 1, h: 1 },
  ];
  L.keys = [{ x: 39, y: 6.45, group: 2 }];
  L.stalkers = [
    { x: 17.5, y: 2.9, range: 4, speed: 2.1, view: 4.2 },
    { x: 41.5, y: 2.9, range: 2, speed: 2.4, view: 3.8 },
    { x: 51, y: 10.9, range: 2, speed: 2.2, view: 4.4 },
  ];
  L.gems = [
    { x: 6, y: 3.45 }, { x: 10.75, y: 4.45 }, { x: 13, y: 3.45 },
    { x: 15.5, y: 5.45 }, { x: 19, y: 3.45 }, { x: 24, y: 5.45 },
    { x: 30, y: 5.45 }, { x: 34, y: 3.45 }, { x: 37, y: 3.45 },
    { x: 43, y: 3.45 }, { x: 46.5, y: 3.45 },
    { x: 36, y: 4.45 }, { x: 39, y: 7.45 },
    { x: 50.5, y: 4.45 }, { x: 55, y: 7.45 }, { x: 50.5, y: 10.45 },
    { x: 55, y: 13.45 }, { x: 50.5, y: 16.45 }, { x: 55, y: 18.45 },
  ];
  L.discs = [
    { x: 46, y: 3.45 },
    { x: 52, y: 10.45 },
  ];
  L.lamps = [
    { x: 8, y: 10, color: 0xb98cff, intensity: 26 },
    { x: 25, y: 12, color: 0x6ff2ff, intensity: 22 },
    { x: 37, y: 14, color: 0xb98cff, intensity: 26 },
    { x: 46, y: 16, color: 0xffd166, intensity: 22 },
    { x: 54, y: 19, color: 0x67ffb0, intensity: 26 },
  ];
  L.checkpoints = [
    { x: 30.5, y: 5.45 },
    { x: 39, y: 4.45 },
    { x: 50.5, y: 4.45 },
  ];
  L.decor = [
    { x: 5, y: 2, type: 'pipes' }, { x: 18, y: 2, type: 'vent' },
    { x: 31, y: 2, type: 'pipes' }, { x: 42, y: 2, type: 'vent' },
    { x: 53, y: 2, type: 'pipes' },
    { x: 23, y: 1, type: 'jetbase' }, { x: 26, y: 1, type: 'jetbase' },
  ];
  return L;
};

export const LEVELS = [level1(), level2(), level3(), level4(), level5()];
