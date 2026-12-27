// PELE PIXEL ART DA BOLA — textura equirretangular de baixa resolução (nearest)
// que gira junto com a rolagem. Sem ela a esfera é uma cor chapada: não existe
// "rolar" visível, porque um material uniforme é invariante à rotação.
//
// Regras do desenho:
//  • continua sendo UMA bola vermelha simples (nada de olhos/objetos colados);
//  • sem costuras e sem faixas: o giro lê-se pelas manchas assimétricas;
//  • contraste baixo: a leitura é "superfície que rola", não "adesivo".
import * as THREE from 'three/webgpu';
import { Px } from './pixel.js';
import { RNG } from '../core/rng.js';

const BASE = '#e11d3c';     // o vermelho da bola (identidade)
const DARK = '#cf1734';     // mancha de borracha
const LIGHT = '#f0304e';    // luz de superfície
const BLOT = '#a50f26';     // manchas grandes assimétricas (é isto que mostra o giro)
const GLINT = '#ff8a9a';    // brilho pontual (2-3 px), nunca em linha

/**
 * PELE DA BOLA — pixel art pura, sem faixas.
 *
 * A versão anterior tinha costuras (2 meridianos + equador). O equador virava
 * uma FAIXA a meio da bola quando o material a esticava — e lia-se como fita
 * colada, não como bola. Fora.
 *
 * Como a rolagem continua legível sem costura nenhuma: as manchas grandes são
 * ASSIMÉTRICAS e o pontilhado de borracha é irregular. Numa esfera, tudo o que
 * não seja simétrico "anda" quando o corpo gira.
 *
 * @param {number} w largura (u, volta inteira)
 * @param {number} h altura (v, polo ao polo)
 */
export function makeBallSkin(w = 64, h = 32, seed = 1337) {
  const px = new Px(w, h).fill(BASE);
  const rng = new RNG(seed);

  // 1. grão de borracha (dither irregular de 1 px, mesma família de vermelho)
  px.speckle(rng, 0, 0, w, h, [DARK, DARK, LIGHT], Math.round(w * h * 0.085), 1);
  px.speckle(rng, 0, 0, w, h, [DARK, LIGHT], Math.round(w * h * 0.02), 2);

  // 2. manchas grandes assimétricas — são elas que vendem a rotação
  for (const [u, v, r] of [
    [0.11, 0.30, 2.9],
    [0.31, 0.74, 2.3],
    [0.55, 0.19, 3.1],
    [0.79, 0.62, 2.5],
    [0.94, 0.41, 1.9],
  ]) {
    px.disc(Math.round(u * w), Math.round(v * h), Math.round((r * w) / 32), BLOT);
  }

  // 3. pontinhos de brilho (2-3 px, dispersos) — dão "borracha molhada" em pixel art
  for (const [u, v] of [[0.18, 0.52], [0.44, 0.36], [0.68, 0.80], [0.87, 0.24], [0.06, 0.68]]) {
    const cx = Math.round(u * w), cy = Math.round(v * h);
    px.disc(cx, cy, 1, GLINT);
  }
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

/**
 * MAPA DE NORMAIS gerado a partir da própria pele em pixel art.
 *
 * A técnica: a luminância de cada pixel é tratada como ALTURA. O gradiente
 * (diferenças finitas, com wrap horizontal porque a textura dá a volta) dá a
 * inclinação local; codifica-se em RGB como normal tangente. Resultado: o
 * pontilhado e as manchas deixam de ser cor chapada e passam a responder à luz
 * como relevo — é o "2D que parece 3D" sem um único polígono a mais.
 *
 * @param {HTMLCanvasElement} pele canvas da makeBallSkin
 * @param {number} forca quanto o relevo inclina (0 = plano, 2 = muito)
 */
export function makeBallNormal(pele, forca = 2.4) {
  const w = pele.width, h = pele.height;
  const src = pele.getContext('2d').getImageData(0, 0, w, h).data;
  const alt = new Float32Array(w * h);
  for (let i = 0, p = 0; i < alt.length; i++, p += 4) {
    // altura = luminância; as manchas escuras viram depressões
    alt[i] = (src[p] * 0.299 + src[p + 1] * 0.587 + src[p + 2] * 0.114) / 255;
  }
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const img = g.createImageData(w, h);
  const at = (x, y) => alt[((y + h) % h) * w + ((x + w) % w)];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const du = (at(x + 1, y) - at(x - 1, y)) * forca;
      const dv = (at(x, y + 1) - at(x, y - 1)) * forca;
      const len = Math.hypot(du, dv, 1) || 1;
      const i = (y * w + x) * 4;
      img.data[i] = Math.round(((-du / len) * 0.5 + 0.5) * 255);
      img.data[i + 1] = Math.round(((-dv / len) * 0.5 + 0.5) * 255);
      img.data[i + 2] = Math.round((1 / len) * 255);
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}
