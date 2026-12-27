// BANCADA DE TESTES — percurso dedicado a medir a física a jogar.
//
// Cada secção existe para testar UMA coisa concreta (e está numerada no HUD):
//   1  linha reta          aceleração e travagem puras
//   2  rampa de subida     gravidade contra o movimento
//   3  plataforma alta     o topo da rampa (transição rampa → plano)
//   4  rampa de descida    gravidade a favor (ganho de velocidade)
//   5  sequência           subir → descer → subir (transferência de impulso)
//   6  rampa + salto       impulso horizontal preservado no salto
//   7  rampa + mola        a mola aproveita a velocidade acumulada
//   8  aterragem inclinada cair de um salto em cima de uma rampa
//   9  obstáculos          controlo de velocidade e precisão
//
// Construído com o MESMO tipo de sólido do jogo (`makeSolid`) mais as rampas
// (`makeRamp`), por isso não há física paralela: são os mesmos triângulos e
// retângulos que o `BallBody` resolve.

import { makeSolid, makeRamp } from './physics.js';
import { generateFloor } from './levelgen.js';

const G = (x, w, top = 0, depth = 8) => makeSolid(x, top - depth, w, depth, { tag: 'ground', type: 'terrain' });
const P = (x, w, top, h = 1.2) => makeSolid(x, top - h, w, h, { tag: 'platform', type: 'terrain' });

export function makeTestBench() {
  // aproveita um bioma real do jogo (não inventar cores/materiais)
  const base = generateFloor(0, 20260101);
  const biome = base.biome;

  const solids = [];
  const hazards = [];
  const coins = [];
  const crates = [];

  // ---- 1. linha reta: 40 u para chegar à velocidade máxima e travar ----
  solids.push(G(0, 40));
  // marcas de distância (moedas de 10 em 10 u): mede-se o travão a olho
  for (let x = 6; x < 40; x += 8) coins.push({ x, y: 0.9, r: 0.34, taken: false, kind: 'coin' });

  // ---- 2/3. rampa de subida (15°) + plataforma alta ----
  solids.push(makeRamp(40, 0, 11, 2.9, 1, { tag: 'ground' }));
  solids.push(P(51, 7, 2.9, 2.9));

  // ---- 4. rampa de descida (do alto de volta ao chão) ----
  solids.push(makeRamp(58, 0, 11, 2.9, -1, { tag: 'ground' }));
  solids.push(G(69, 9));

  // ---- 5. sequência: subir outra vez (mais curta e mais íngreme, 20°) ----
  solids.push(makeRamp(78, 0, 7, 2.5, 1, { tag: 'ground' }));

  // ---- 6. rampa + salto: termina em rampa e há um vão antes da plataforma ----
  solids.push(P(85, 3.5, 2.5, 2.5));            // topo da rampa
  solids.push(P(92.5, 6, 3.2, 3.2));            // plataforma do outro lado do vão

  // ---- 7. rampa + mola: desce, acelera e bate na mola; a mola atira para o alto ----
  solids.push(makeRamp(98.5, 0, 10, 3.2, -1, { tag: 'ground' }));
  solids.push(G(108.5, 9));
  solids.push(makeSolid(110, -0.2, 2.2, 0.55, { tag: 'spring', type: 'spring' }));  // placa de mola
  solids.push(P(118, 6, 4.6, 4.6));             // o alto onde a mola tem de chegar

  // ---- 8. aterragem inclinada: cai-se do alto em cima desta rampa ----
  solids.push(makeRamp(124, 0, 10, 3.4, -1, { tag: 'ground' }));

  // ---- 9. obstáculos: três blocos que obrigam a medir o pulo ----
  solids.push(G(134, 26));
  for (let i = 0; i < 3; i++) {
    solids.push(makeSolid(138 + i * 5, -0.9, 1.1, 0.9, { tag: 'platform', type: 'terrain' }));
  }
  solids.push(P(152, 6, 1.8, 1.8));

  const level = {
    ...base,
    floor: 1,
    width: 162,
    biome,
    spawn: { x: 2.5, y: 1.2 },
    solids,
    activeSolids: solids.slice(),
    hazards,
    coins,
    crates,
    enemies: [],
    cranks: [],
    gates: [],
    movers: [],
    vines: [],
    decor: [],
    boss: null,
    crankTotal: 0,
    crankDone: 0,
    time: 0,
    deathY: -12,
    exit: { x: 157, y: 2.2, w: 2.4, h: 3.4, ready: true },
    bench: true,
    // legenda das secções (o HUD mostra a que estás)
    sections: [
      { x: 0, name: '1 linha reta (acelerar/travar)' },
      { x: 40, name: '2 rampa de subida 15°' },
      { x: 51, name: '3 plataforma alta' },
      { x: 58, name: '4 rampa de descida 15°' },
      { x: 69, name: '5 reta curta' },
      { x: 78, name: '6 rampa 20° + salto' },
      { x: 92.5, name: '7 vão / plataforma alta' },
      { x: 98.5, name: '8 descida + MOLA' },
      { x: 118, name: '9 alto da mola' },
      { x: 124, name: '10 aterragem inclinada' },
      { x: 134, name: '11 obstáculos' },
    ],
  };
  return level;
}

/** devolve o nome da secção onde o jogador está (para o HUD) */
export function benchSection(level, x) {
  if (!level?.sections) return '';
  let nome = level.sections[0].name;
  for (const s of level.sections) if (x >= s.x) nome = s.name;
  return nome;
}
