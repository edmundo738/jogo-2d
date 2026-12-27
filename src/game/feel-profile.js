// AS 5 SENSACÕES DE BOLA
//
// O motor (`ballbody.js`) e o rosto (`face.js`) são os mesmos para todas: o que
// muda são oito números. Assim dá para testar o "temperamento" da bola sem
// duplicar física — e a escolha fica numa linha.
//
// Cada perfil diz:
//   accel      × na rampa de aceleração (chegar à velocidade)
//   brake      × na travagem (largar as teclas / inverter)
//   slide      segundos de "deslize" antes de a travagem morder (0 = trava em seco)
//   hideSpin   rad/s de rolagem em que a ROTAÇÃO já esconde o rosto sozinha
//   hideTime   segundos a rolar em que o TEMPO esconde o rosto sozinho
//              (os dois coexistem: esconde o que for mais forte)
//   returnDelay / returnRate   o rosto volta: espera + suavidade
//   blinkOnReturn  pisca uma vez ao reaparecer ("acorda")
//   groundE    × na restituição no chão a correr (0.25 = quica de leve)
//   squash     × no amassar/esticar visível
//   trailAt    u/s acima do qual aparece o rasto (smear)
//   dribble    0..1 ganho do ritmo de drible no som dos quiques
//   airFace    true = no ar o rosto volta sempre (para ler o salto)

export const PROFILES = [
  {
    id: 1,
    name: 'Tênis',
    pitch: 'leve e nervosa — arranca e para num instante, quica curto e seco',
    accel: 1.3, brake: 1.25, slide: 0.05,
    hideSpin: 6.5, hideTime: 0.35, returnDelay: 0.10, returnRate: 12, blinkOnReturn: true,
    groundE: 0.34, squash: 0.9, trailAt: 6.0, dribble: 0.6, airFace: true,
  },
  {
    id: 2,
    name: 'Basquete',
    pitch: 'cheia e com peso — arranca com esforço, quica marcado, trava a sério',
    accel: 0.95, brake: 0.85, slide: 0.18,
    hideSpin: 9.0, hideTime: 0.55, returnDelay: 0.22, returnRate: 7, blinkOnReturn: true,
    groundE: 0.26, squash: 1.15, trailAt: 6.6, dribble: 1.0, airFace: true,
  },
  {
    id: 3,
    name: 'Borracha',
    pitch: 'elástica — amassa muito, devolve muito, o rosto some depressa',
    accel: 1.15, brake: 1.1, slide: 0.08,
    hideSpin: 5.5, hideTime: 0.30, returnDelay: 0.08, returnRate: 14, blinkOnReturn: true,
    groundE: 0.46, squash: 1.45, trailAt: 7.0, dribble: 0.8, airFace: true,
  },
  {
    id: 4,
    name: 'Praia',
    pitch: 'preguiçosa e flutuante — desliza muito, quica pouco, o rosto demora a ir',
    accel: 0.7, brake: 0.55, slide: 0.4,
    hideSpin: 11.0, hideTime: 0.8, returnDelay: 0.35, returnRate: 4.5, blinkOnReturn: true,
    groundE: 0.22, squash: 0.7, trailAt: 8.0, dribble: 0.3, airFace: true,
  },
  {
    id: 5,
    name: 'Pinball',
    pitch: 'rija e precisa — trava em seco, quica quase nada, rosto some num piscar',
    accel: 1.5, brake: 1.9, slide: 0,
    hideSpin: 4.0, hideTime: 0.22, returnDelay: 0.05, returnRate: 18, blinkOnReturn: true,
    groundE: 0.18, squash: 0.55, trailAt: 7.6, dribble: 0.2, airFace: true,
  },
];

// arranca no "Basquete" (índice 1): foi o que o jogador pediu como referência
export const DEFAULT_FEEL = 1;

let indice = DEFAULT_FEEL;

export function feel() {
  return PROFILES[indice] || PROFILES[0];
}

export function setFeel(i) {
  const n = ((i % PROFILES.length) + PROFILES.length) % PROFILES.length;
  indice = n;
  return PROFILES[n];
}

export function feelIndex() {
  return indice;
}
