// PELE PIXEL ART DA BOLA — textura equirretangular de baixa resolução (nearest)
// que gira junto com a rolagem. Sem ela a esfera é uma cor chapada: não existe
// "rolar" visível, porque um material uniforme é invariante à rotação.
//
// Regras do desenho:
//  • continua sendo UMA bola vermelha simples (nada de olhos/objetos colados);
//  • o que gira são as costuras (meridianos + equador) e as manchas de borracha;
//  • contraste baixo: a leitura é "superfície que rola", não "adesivo".
import * as THREE from 'three/webgpu';
import { Px } from './pixel.js';
import { RNG } from '../core/rng.js';

const BASE = '#e11d3c';
const SEAM = '#8f0a22';   // costura BEM escura: é ela que vende a rolagem a 46 px
const DARK = '#cf1734';
const LIGHT = '#f0304e';
const STRIPE = '#ff6a7d'; // aresta clara da costura (contraste nos dois sentidos)
const BLOT = '#a50f26';   // manchas grandes de borracha (assimétricas: mostram o giro)

/**
 * @param {number} w largura (u, volta inteira)
 * @param {number} h altura (v, polo ao polo)
 */
export function makeBallSkin(w = 64, h = 32, seed = 1337) {
  const px = new Px(w, h).fill(BASE);
  const rng = new RNG(seed);

  // manchas de borracha (dither de 1-2 px, mesma família de vermelho)
  px.speckle(rng, 0, 0, w, h, [DARK, DARK, LIGHT], Math.round(w * h * 0.045), 1);
  px.speckle(rng, 0, 0, w, h, [DARK, LIGHT], Math.round(w * h * 0.012), 2);

  // MANCHAS GRANDES assimétricas: em escala pequena são elas que "andam"
  for (const [u, v, r] of [
    [0.13, 0.27, 2.6],
    [0.34, 0.72, 2.2],
    [0.58, 0.2, 3.0],
    [0.82, 0.63, 2.4],
  ]) {
    px.disc(Math.round(u * w), Math.round(v * h), Math.round((r * w) / 32), BLOT);
  }

  // COSTURAS: 2 meridianos (opostos) + equador — o equador é a leitura mais rápida do giro
  for (const x of [0, Math.round(w * 0.5)]) {
    const xa = ((x + w - 1) % w), xb = ((x + 1) % w);
    px.vline(x, 0, h, SEAM);
    px.vline(xa, 0, h, SEAM);
    px.vline(xb, 0, h, STRIPE);
  }
  const eq = Math.round(h / 2);
  px.hline(0, eq, w, SEAM);
  px.hline(0, eq - 1, w, SEAM);
  px.hline(0, eq + 1, w, STRIPE);
  return px.canvas;
}

/**
 * Rampa de luz do cel shading com DESVIO DE MATIZ: sombra fria (roxo) e luz
 * quente. É o truque que dá volume "pintado" em vez de esfera de plástico.
 */
export function makeToonRamp(steps = ['#82688f', '#a9849f', '#cdb0bd', '#e9d6dc', '#fff3ef', '#ffffff']) {
  const n = steps.length;
  const data = new Uint8Array(4 * n);
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    c.set(steps[i]);
    // toTexture/DataTexture em SRGB: guarda em linear para o produto ficar igual
    const lin = c.clone().convertSRGBToLinear();
    data[i * 4 + 0] = Math.round(lin.r * 255);
    data[i * 4 + 1] = Math.round(lin.g * 255);
    data[i * 4 + 2] = Math.round(lin.b * 255);
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, n, 1, THREE.RGBAFormat);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** Luz de chão: gradiente vertical aditivo (a bola recebe o clarão do cenário). */
export function makeUnderLight(w = 16, h = 32) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.clearRect(0, 0, w, h);
  const grad = g.createLinearGradient(0, h, 0, 0);
  grad.addColorStop(0, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.28)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  return c;
}

/** Máscara radial macia (usada para a sombra de contato em 2 camadas). */
export function makeSoftShadow(size = 64) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, size * 0.06, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0, 'rgba(0,0,0,1)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.55)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}
