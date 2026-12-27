// PANORAMA DO NÍVEL — desenha o andar 3 inteiro (motor/levelgen real) em PNG.
// Uso: node tools/panorama.mjs  -> docs/nivel-faixas.png + docs/nivel-panorama.png + docs/nivel-mapa.md
import { createCanvas } from '@napi-rs/canvas';
import fs from 'node:fs';
const { generateFloor } = await import('../src/game/levelgen.js');

const L = generateFloor(3);
const B = L.biomeMeta;
const W = L.width;
const PAD_L = 64, PAD_T = 96;

// ---------- geometria do mundo ----------
let yMin = -2.4, yMax = 7.2;   // BANDA ÚTIL: o resto é pedra maciça
for (const s of L.activeSolids) { yMax = Math.max(yMax, s.y + (s.h || 0)); yMin = Math.min(yMin, Math.max(s.y, -2.4)); }
for (const m of L.movers) { yMin = Math.min(yMin, m.ay, m.by); yMax = Math.max(yMax, m.ay + m.h, m.by + m.h); }
for (const c of L.coins) yMax = Math.max(yMax, c.y + 0.5);
yMin -= 0.6; yMax += 0.6;
const Hm = yMax - yMin;

// ---------- ids ----------
const idDe = (arr, p) => { arr.push(p); return arr.length; };
function badge(g, txt, x, y, cor = '#ffd9a0') {
  g.font = 'bold 11px monospace';
  const w = g.measureText(txt).width + 6;
  g.fillStyle = 'rgba(6,9,16,0.82)'; g.fillRect(x - 2, y - 10, w, 13);
  g.strokeStyle = cor; g.lineWidth = 0.7; g.strokeRect(x - 2.5, y - 10.5, w + 1, 14);
  g.fillStyle = cor; g.fillText(txt, x + 1, y);
}
const S = [], E = [], K = [], M = [], Z = [], C = [];
L.hazards.forEach((h) => idDe(S, h));
L.enemies.forEach((e) => idDe(E, e));
L.cranks.forEach((k) => idDe(K, k));
L.movers.forEach((m) => idDe(M, m));
L.crates.forEach((c) => idDe(C, c));

// ---------- desenho ----------
function cena(g, escala, x0, x1, topo) {
  const px = (x) => PAD_L + (x - x0) * escala;
  const py = (y) => topo + (yMax - y) * escala;
  const u = (v) => v * escala;

  // céu
  const sky = g.createLinearGradient(0, topo, 0, topo + Hm * escala);
  sky.addColorStop(0, B.sky[1]); sky.addColorStop(0.45, B.sky[2]); sky.addColorStop(1, B.sky[4] || B.sky[3]);
  g.fillStyle = sky; g.fillRect(0, topo, 1e5, Hm * escala);
  // nuvens
  g.save(); g.globalAlpha = 0.055; g.fillStyle = B.clouds?.light || '#fff';
  for (let i = 0; i < 40; i++) {
    const cx = px(x0 + ((i * 13.7) % (x1 - x0)));
    const cy = topo + Hm * escala * (0.12 + ((i * 7.3) % 10) / 26);
    const w = u(6 + (i % 5) * 2.4), h = w * 0.22;
    g.beginPath(); g.ellipse(cx, cy, w, h, 0, 0, 7); g.fill();
  }
  g.restore();

  // o VAZIO por baixo da última superfície: dá profundidade aos poços
  const voidG = g.createLinearGradient(0, topo + Hm * escala - u(1.6), 0, topo + Hm * escala);
  voidG.addColorStop(0, 'rgba(3,5,12,0)'); voidG.addColorStop(1, 'rgba(3,5,12,0.88)');
  g.fillStyle = voidG; g.fillRect(PAD_L, topo + Hm * escala - u(1.6), (x1 - x0) * escala, u(1.6));


  // grade + régua
  g.strokeStyle = 'rgba(255,255,255,0.05)'; g.lineWidth = 1;
  for (let x = Math.ceil(x0 / 10) * 10; x < x1; x += 10) {
    g.beginPath(); g.moveTo(px(x), topo); g.lineTo(px(x), topo + Hm * escala); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.5)'; g.font = 'bold 11px monospace';
    g.fillText(String(Math.round(x)), px(x) + 2, topo - 6);
  }
  g.strokeStyle = 'rgba(255,255,255,0.16)';
  for (let y = Math.ceil(yMin); y <= yMax; y += 2) {
    g.beginPath(); g.moveTo(PAD_L, py(y)); g.lineTo(px(x1), py(y)); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.5)'; g.font = 'bold 11px monospace';
    g.fillText(String(y), 30, py(y) + 4);
  }

  // ---------- sólidos ----------
  for (const s of L.activeSolids) {
    if (s.x + (s.w || 0) < x0 || s.x > x1) continue;
    const topoY = s.y + (s.h || 0);
    const fundoY = Math.max(s.y, yMin);
    const X = px(s.x), Y = py(topoY), Wd = u(s.w || 0), Hd = Math.max(2, py(fundoY) - py(topoY));
    if (s.points) {                     // rampa
      g.beginPath();
      s.points.forEach((p, i) => (i ? g.lineTo(px(p.x), py(p.y)) : g.moveTo(px(p.x), py(p.y))));
      g.closePath();
      g.fillStyle = B.terrain.body; g.fill();
      g.strokeStyle = B.terrain.outline; g.lineWidth = 1.5; g.stroke();
      continue;
    }
    const metal = s.type === 'metal' || s.tag === 'gate';
    const base = metal ? (B.metal?.body || '#8b93a8') : B.terrain.body;
    const dark = metal ? (B.metal?.dark || '#4b5266') : B.terrain.bodyDark;
    const gr = g.createLinearGradient(0, Y, 0, Y + Hd);
    gr.addColorStop(0, base); gr.addColorStop(1, dark);
    g.fillStyle = gr; g.fillRect(X, Y, Wd, Hd);
    g.strokeStyle = B.terrain.outline; g.lineWidth = 1.2; g.strokeRect(X + 0.5, Y + 0.5, Wd - 1, Hd - 1);
    // aresta de cima (o "chão" caminhável)
    g.fillStyle = s.oneway ? B.terrain.topShadow : B.terrain.topLight;
    g.fillRect(X, Y, Wd, Math.max(2, u(0.16)));
    g.fillStyle = s.oneway ? 'rgba(255,255,255,0.10)' : B.terrain.rim;
    g.fillRect(X, Y, Wd, 1.2);
    // veios
    g.strokeStyle = 'rgba(0,0,0,0.16)'; g.lineWidth = 1;
    for (let i = 1; i < 4; i++) { const yy = Y + (Hd * i) / 4; g.beginPath(); g.moveTo(X + 3, yy); g.lineTo(X + Wd - 3, yy + 1); g.stroke(); }
  }

  // ---------- trepadeiras ----------
  for (const v of L.vines || []) {
    if (v.x < x0 - 2 || v.x > x1 + 2) continue;
    g.strokeStyle = B.foliage?.mid || '#3f7d4e'; g.lineWidth = Math.max(1.5, u(0.12));
    g.beginPath();
    for (let i = 0; i <= 20; i++) {
      const t = i / 20, xv = px(v.x + v.w / 2) + Math.sin(t * 9) * u(0.09), yv = py(v.y) + t * u(v.h);
      i ? g.lineTo(xv, yv) : g.moveTo(xv, yv);
    }
    g.stroke();
  }

  // ---------- caixotes ----------
  C.forEach((c, i) => {
    if (c.x < x0 - 2 || c.x > x1 + 2) return;
    const X = px(c.x), Y = py(c.y + c.h), Wd = u(c.w), Hd = u(c.h);
    g.fillStyle = B.trunk?.mid || '#8a6a44'; g.fillRect(X, Y, Wd, Hd);
    g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 1.2; g.strokeRect(X + .5, Y + .5, Wd - 1, Hd - 1);
    g.beginPath(); g.moveTo(X, Y); g.lineTo(X + Wd, Y + Hd); g.moveTo(X + Wd, Y); g.lineTo(X, Y + Hd); g.stroke();
    badge(g, 'c' + (i + 1), X + 2, Y - 3, '#d8c39a');
  });

  // ---------- moedas ----------
  for (const c of L.coins) {
    if (c.x < x0 - 2 || c.x > x1 + 2) continue;
    const X = px(c.x), Y = py(c.y), r = Math.max(1.8, u(0.20));
    g.fillStyle = 'rgba(255,214,90,0.18)'; g.beginPath(); g.arc(X, Y, r * 2.1, 0, 7); g.fill();
    g.fillStyle = '#ffd65a'; g.beginPath(); g.arc(X, Y, r, 0, 7); g.fill();
    g.strokeStyle = '#b8860b'; g.lineWidth = 0.8; g.beginPath(); g.arc(X, Y, r, 0, 7); g.stroke();
  }

  // ---------- perigos ----------
  S.forEach((h, i) => {
    if (h.x + h.w < x0 - 2 || h.x > x1 + 2) return;
    const cor = B.hazard?.glow || '#ff4d5e';
    if (h.rail) {
      g.setLineDash([4, 4]); g.strokeStyle = 'rgba(255,77,94,0.45)'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(px(h.rail.x + h.w / 2), py(h.rail.y0)); g.lineTo(px(h.rail.x + h.w / 2), py(h.rail.y1)); g.stroke();
      g.setLineDash([]);
    }
    const cx = px(h.x + h.w / 2), cy = py(h.y + h.h / 2), r = u(Math.min(h.w, h.h) / 2);
    g.fillStyle = 'rgba(255,77,94,0.16)'; g.beginPath(); g.arc(cx, cy, r * 2, 0, 7); g.fill();
    if (h.kind === 'saw') {
      g.fillStyle = cor; g.beginPath();
      for (let a = 0; a < 24; a++) {
        const ang = (a / 24) * Math.PI * 2, rr = a % 2 ? r : r * 0.72;
        a ? g.lineTo(cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr) : g.moveTo(cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr);
      }
      g.closePath(); g.fill();
      g.fillStyle = '#2a0d12'; g.beginPath(); g.arc(cx, cy, r * 0.22, 0, 7); g.fill();
    } else {
      g.fillStyle = cor; g.beginPath();
      const n = Math.max(2, Math.floor(h.w / 0.45));
      for (let k = 0; k < n; k++) {
        const xs = px(h.x + (k * h.w) / n), xe = px(h.x + ((k + 1) * h.w) / n);
        g.moveTo(xs, py(h.y)); g.lineTo((xs + xe) / 2, py(h.y + h.h)); g.lineTo(xe, py(h.y));
      }
      g.closePath(); g.fill();
    }
    badge(g, 'S' + (i + 1), cx - 9, cy - r - 7, '#ff8a92');
  });

  // ---------- inimigos ----------
  E.forEach((e, i) => {
    if (e.x < x0 - 2 || e.x > x1 + 2) return;
    const X = px(e.x), Y = py(e.y);
    if (e.type === 'flyer') {
      g.fillStyle = '#ff6a7a'; g.beginPath(); g.ellipse(X, Y, u(0.5), u(0.38), 0, 0, 7); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(X - u(0.5), Y); g.lineTo(X - u(0.95), Y - u(0.35)); g.moveTo(X + u(0.5), Y); g.lineTo(X + u(0.95), Y - u(0.35)); g.stroke();
      g.fillStyle = '#2a0d12'; g.beginPath(); g.arc(X - u(0.16), Y - u(0.05), Math.max(1.2, u(0.07)), 0, 7); g.fill(); g.beginPath(); g.arc(X + u(0.16), Y - u(0.05), Math.max(1.2, u(0.07)), 0, 7); g.fill();
    } else {
      g.fillStyle = '#e0503f'; g.fillRect(X - u(0.45), Y - u(0.45), u(0.9), u(0.9));
      g.strokeStyle = '#2a0d12'; g.lineWidth = 1.2; g.strokeRect(X - u(0.45), Y - u(0.45), u(0.9), u(0.9));
      g.fillStyle = '#fff'; g.fillRect(X - u(0.2), Y - u(0.18), u(0.4), u(0.18));
      g.fillStyle = '#2a0d12'; g.fillRect(X - u(0.12), Y - u(0.14), u(0.08), u(0.14)); g.fillRect(X + u(0.05), Y - u(0.14), u(0.08), u(0.14));
    }
    badge(g, 'E' + (i + 1), X - 9, Y - u(0.66), '#ffb3bc');
  });

  // ---------- manivelas + portões ----------
  K.forEach((k, i) => {
    if (k.x < x0 - 2 || k.x > x1 + 2) return;
    const X = px(k.x), Y = py(k.y), r = u(0.5);
    g.strokeStyle = '#c9d4e6'; g.lineWidth = 2; g.beginPath(); g.arc(X, Y, r, 0, 7); g.stroke();
    g.beginPath(); g.moveTo(X, Y); g.lineTo(X + r * 0.9, Y - r * 0.7); g.stroke();
    badge(g, 'K' + (i + 1), X - 9, Y - r - 6, '#c9d4e6');
  });
  for (const gte of L.gates || []) {
    if (gte.x < x0 - 2 || gte.x > x1 + 2) continue;
    g.save(); g.globalAlpha = 0.55; g.fillStyle = B.metal?.light || '#c9d4e6';
    g.fillRect(px(gte.x), py(gte.y + gte.h), u(gte.w), u(gte.h));
    g.restore();
    g.strokeStyle = '#0a0e1c'; g.strokeRect(px(gte.x) + .5, py(gte.y + gte.h) + .5, u(gte.w) - 1, u(gte.h) - 1);
  }

  // ---------- plataformas móveis ----------
  M.forEach((m, i) => {
    if (Math.max(m.ax, m.bx) < x0 - 3 || Math.min(m.ax, m.bx) > x1 + 3) return;
    g.setLineDash([5, 5]); g.strokeStyle = 'rgba(123,255,212,0.55)'; g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(px(m.ax + m.w / 2), py(m.ay + m.h / 2)); g.lineTo(px(m.bx + m.w / 2), py(m.by + m.h / 2)); g.stroke();
    g.setLineDash([]);
    for (const [qx, qy] of [[m.ax, m.ay], [m.bx, m.by]]) {
      g.save(); g.globalAlpha = 0.5; g.fillStyle = B.metal?.light || '#c9d4e6';
      g.fillRect(px(qx), py(qy + m.h), u(m.w), u(m.h)); g.restore();
      g.strokeStyle = 'rgba(123,255,212,.8)'; g.lineWidth = 1; g.strokeRect(px(qx) + .5, py(qy + m.h) + .5, u(m.w) - 1, u(m.h) - 1);
    }
    badge(g, 'M' + (i + 1), px(m.ax) + 1, py(m.ay) - 6, '#7bffd4');
  });

  // ---------- vãos medidos (o que um agente precisa de saber para caçar bugs) ----------
  const tops = L.activeSolids
    .filter((t) => (t.tag === 'ground' || t.tag === 'platform') && !t.points)
    .map((t) => ({ x1: t.x, x2: t.x + t.w, y: t.y + t.h }))
    .sort((a, b) => a.x1 - b.x1);
  for (let i = 0; i < tops.length - 1; i++) {
    const a = tops[i], b = tops[i + 1];
    const g2 = b.x1 - a.x2;
    if (g2 > 0.35 && g2 < 5.5 && Math.abs(b.y - a.y) < 1.8 && b.x1 > x0 - 2 && a.x2 < x1 + 2) {
      const yy = py(Math.min(a.y, b.y)) - u(0.55);
      g.strokeStyle = 'rgba(255,120,120,0.55)'; g.lineWidth = 1.2; g.setLineDash([3, 3]);
      g.beginPath(); g.moveTo(px(a.x2), yy); g.lineTo(px(b.x1), yy); g.stroke();
      g.setLineDash([]);
      for (const xx of [px(a.x2), px(b.x1)]) {
        g.beginPath(); g.moveTo(xx, yy - 4); g.lineTo(xx, py(Math.min(a.y, b.y))); g.stroke();
      }
      badge(g, 'vão ' + g2.toFixed(1) + ' u', (px(a.x2) + px(b.x1)) / 2 - 22, yy - 3, '#ffb3bc');
    }
  }

  // ---------- saída ----------
  if (L.exit && L.exit.x < x1 + 4 && L.exit.x > x0 - 4) {
    const X = px(L.exit.x), Y = py(L.exit.y + L.exit.h), Wd = u(L.exit.w), Hd = u(L.exit.h);
    g.fillStyle = 'rgba(123,255,212,0.20)'; g.fillRect(X - 4, Y - 4, Wd + 8, Hd + 8);
    g.fillStyle = B.accent2 || '#7bffd4'; g.fillRect(X, Y, Wd, Hd);
    g.fillStyle = 'rgba(10,14,28,.75)'; g.fillRect(X + Wd * 0.18, Y + Hd * 0.14, Wd * 0.64, Hd * 0.72);
    badge(g, 'SAÍDA', X - 6, Y - 7, '#7bffd4');
  }

  // ---------- a bola no início ----------
  if (L.spawn.x < x1 + 2 && L.spawn.x > x0 - 2) {
    const X = px(L.spawn.x), Y = py(L.spawn.y), r = u(0.42);
    g.fillStyle = 'rgba(255,60,60,0.22)'; g.beginPath(); g.arc(X, Y, r * 2.2, 0, 7); g.fill();
    const gr = g.createRadialGradient(X - r * 0.35, Y - r * 0.4, r * 0.1, X, Y, r);
    gr.addColorStop(0, '#ff8a8a'); gr.addColorStop(1, '#c8172a');
    g.fillStyle = gr; g.beginPath(); g.arc(X, Y, r, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(X, Y - r * 0.1, r * 0.62, r * 0.5, 0, 0, 7); g.fill();
    g.fillStyle = '#101018'; g.beginPath(); g.arc(X - r * 0.22, Y - r * 0.16, r * 0.15, 0, 7); g.fill(); g.beginPath(); g.arc(X + r * 0.22, Y - r * 0.16, r * 0.15, 0, 7); g.fill();
    badge(g, 'INÍCIO', X - 22, Y - r - 7, '#ff9aa2');
  }
  // escala (por cima de tudo)
  const sy = topo + 14;
  g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(PAD_L + 8, sy); g.lineTo(PAD_L + 8 + u(1), sy); g.stroke();
  g.beginPath(); g.moveTo(PAD_L + 8, sy - 4); g.lineTo(PAD_L + 8, sy + 4); g.stroke();
  g.beginPath(); g.moveTo(PAD_L + 8 + u(1), sy - 4); g.lineTo(PAD_L + 8 + u(1), sy + 4); g.stroke();
  badge(g, '1 u = 1 bloco', PAD_L + 12 + u(1), sy + 4, '#ffffff');

  return { px, py, u };
}

// =================== FAIXAS (leitura) ===================
const FAIXAS = 4, ESC = 44;
const largura = PAD_L + ((W + 1) / FAIXAS) * ESC + 24;
const alturaFaixa = Hm * ESC + 52;
const Ht = 118 + FAIXAS * (alturaFaixa + 18) + 150;
const folha = createCanvas(Math.ceil(largura), Math.ceil(Ht));
const fg = folha.getContext('2d');
const bgg = fg.createLinearGradient(0, 0, 0, Ht); bgg.addColorStop(0, '#0d1220'); bgg.addColorStop(1, '#05070d');
fg.fillStyle = bgg; fg.fillRect(0, 0, largura, Ht);
fg.fillStyle = '#ffd9a0'; fg.font = 'bold 22px sans-serif';
fg.fillText(`NÍVEL COMPLETO — ${B.act}: ${B.name} (andar 3)`, 30, 40);
fg.fillStyle = '#a297b8'; fg.font = '13px sans-serif';
fg.fillText(`${B.sub} · ${W.toFixed(1)} u de extensão · desenhado a partir de generateFloor(3), não à mão`, 30, 62);
fg.fillStyle = '#7bffd4'; fg.font = '11px monospace';
fg.fillText('S = perigo · E = inimigo · K = manivela · M = plataforma móvel · c = caixote · tracejado = percurso do móvel', 30, 82);
fg.fillStyle = '#6f6584'; fg.font = '11px monospace';
fg.fillText(`sólidos ${L.activeSolids.length} · moedas ${L.coins.length} · inimigos ${L.enemies.length} · perigos ${L.hazards.length} · móveis ${L.movers.length} · caixotes ${L.crates.length} · manivelas ${L.cranks.length}`, 30, 98);

for (let i = 0; i < FAIXAS; i++) {
  const x0 = (W / FAIXAS) * i, x1 = (W / FAIXAS) * (i + 1);
  const topo = 118 + i * (alturaFaixa + 18) + 26;
  fg.fillStyle = 'rgba(255,255,255,0.03)';
  fg.fillRect(PAD_L - 4, topo - 4, (x1 - x0) * ESC + 8, Hm * ESC + 8);
  fg.strokeStyle = 'rgba(255,255,255,0.10)'; fg.strokeRect(PAD_L - 4.5, topo - 4.5, (x1 - x0) * ESC + 9, Hm * ESC + 9);
  fg.fillStyle = '#ffd9a0'; fg.font = 'bold 12px monospace';
  fg.fillText(`FAIXA ${i + 1}/${FAIXAS} · x ${x0.toFixed(0)} → ${x1.toFixed(0)}`, PAD_L, topo - 16);
  const r = cena(fg, ESC, x0, x1, topo);
  // marcador de fim de faixa
  if (i < FAIXAS - 1) badge(fg, '▸ continua na faixa ' + (i + 2), PAD_L + (x1 - x0) * ESC - 138, topo + Hm * ESC - 10, '#ffd9a0');
}

// =================== RODAPÉ ===================
const fy = 118 + FAIXAS * (alturaFaixa + 18) + 34;
fg.fillStyle = 'rgba(255,255,255,0.03)'; fg.fillRect(24, fy, largura - 48, 118);
fg.strokeStyle = 'rgba(255,255,255,0.09)'; fg.strokeRect(24.5, fy + .5, largura - 49, 117);
fg.fillStyle = '#ffd9a0'; fg.font = 'bold 13px sans-serif';
fg.fillText('ONDE OLHAR PRIMEIRO (o que ainda NÃO foi validado com um jogador a sério)', 40, fy + 24);
const notas = [
  'K1 → portão em x 16.8: a manivela abre o portão; nunca foi testado o caso de a bola ficar presa debaixo dele.',
  'M1 (x 47–51) e M2 (x 141–145): plataformas móveis. O bot de teste automático NÃO sabe esperar por elas (conta como queda).',
  'E1 (x 26) é voador; E2..E8 são "blocos" que andam no chão. O voador move-se em vaivém de ±2 u.',
  'S1 serra sobe e desce num carril vertical (x 22.8, de y -3.2 a 2.6). S2 é espigão fixo em x 205.',
  'x 176 → 214: três móveis seguidos (M3, M4, M5) e o último troço antes da saída — é aqui que se perde mais tempo.',
];
fg.font = '11px monospace';
notas.forEach((n, i) => { fg.fillStyle = i % 2 ? '#9d93b5' : '#c8bfe0'; fg.fillText(n, 40, fy + 48 + i * 15); });
fs.writeFileSync(new URL('../docs/nivel-faixas.png', import.meta.url), folha.toBuffer('image/png'));
console.log('faixas', folha.width + 'x' + folha.height);

// =================== MAPA EM TEXTO ===================
const f1 = (v) => (typeof v === 'number' ? v.toFixed(1) : v);
const linhas = [];
linhas.push(`# Mapa do nível — andar 3 (${B.act}: ${B.name})`, '');
linhas.push(`Gerado por \`generateFloor(3)\` · extensão **${W.toFixed(1)} u** · início em (${L.spawn.x}, ${L.spawn.y}) · saída em (${L.exit.x.toFixed(1)}, ${L.exit.y})`, '');
linhas.push('Coordenadas em unidades do mundo (1 u ≈ 1 bloco). y cresce para cima. A morte é em y < ' + (L.deathY ?? -14) + '.', '');
linhas.push('## Sólidos (superfícies onde se anda)', '', '| # | x | y | w | h | tipo | etiqueta | notas |', '|---|---|---|---|---|---|---|---|');
L.activeSolids.forEach((s, i) => linhas.push(`| ${i + 1} | ${f1(s.x)} | ${f1(s.y)} | ${f1(s.w)} | ${f1(s.h)} | ${s.type} | ${s.tag || ''} | ${s.oneway ? 'plataforma de sentido único (atravessa-se por baixo)' : ''}${s.points ? 'RAMPA' : ''} |`));
linhas.push('', '## Perigos', '', '| id | tipo | x | y | w | h | notas |', '|---|---|---|---|---|---|---|');
S.forEach((h, i) => linhas.push(`| S${i + 1} | ${h.kind} | ${f1(h.x)} | ${f1(h.y)} | ${f1(h.w)} | ${f1(h.h)} | ${h.rail ? `carril de y ${f1(h.rail.y0)} a ${f1(h.rail.y1)}` : 'fixo'} |`));
linhas.push('', '## Inimigos', '', '| id | tipo | x | y | notas |', '|---|---|---|---|---|');
E.forEach((e, i) => linhas.push(`| E${i + 1} | ${e.type} | ${f1(e.x)} | ${f1(e.y)} | ${e.type === 'flyer' ? `vaivém ±${e.range} u` : 'anda no chão (dir ' + e.dir + ')'} |`));
linhas.push('', '## Manivelas e portões', '', '| id | x | y | mecanismo |', '|---|---|---|---|');
K.forEach((k, i) => linhas.push(`| K${i + 1} | ${f1(k.x)} | ${f1(k.y)} | ${k.mechanism?.type || '—'}${k.mechanism?.gate ? ` → portão em x ${f1(k.mechanism.gate.x)}, w ${f1(k.mechanism.gate.w)}, h ${f1(k.mechanism.gate.h)}` : ''} |`));
linhas.push('', '## Plataformas móveis (o percurso é a linha entre (ax,ay) e (bx,by))', '', '| id | de | até | w | h |', '|---|---|---|---|---|');
M.forEach((m, i) => linhas.push(`| M${i + 1} | (${f1(m.ax)}, ${f1(m.ay)}) | (${f1(m.bx)}, ${f1(m.by)}) | ${f1(m.w)} | ${f1(m.h)} |`));
linhas.push('', '## Caixotes', '', '| id | x | y | moedas |', '|---|---|---|---|');
C.forEach((c, i) => linhas.push(`| c${i + 1} | ${f1(c.x)} | ${f1(c.y)} | ${c.coins ?? 0} |`));
linhas.push('', `## Moedas (${L.coins.length})`, '', 'Em grupos de 8 por linha, formato `x,y`:', '');
let buf = [];
for (const c of L.coins) { buf.push(`${c.x.toFixed(1)},${c.y.toFixed(1)}`); if (buf.length === 8) { linhas.push(buf.join(' · ')); buf = []; } }
if (buf.length) linhas.push(buf.join(' · '));
linhas.push('', '## Trepadeiras', '');
linhas.push((L.vines || []).map((v, i) => `v${i + 1} x ${f1(v.x)} y ${f1(v.y)} h ${f1(v.h)}`).join(' · ') || 'nenhuma');
fs.writeFileSync(new URL('../docs/nivel-mapa.md', import.meta.url), linhas.join('\n') + '\n');
console.log('mapa escrito');

// =================== TIRA CONTÍNUA ===================
const ESC2 = 21;
const w2 = PAD_L + W * ESC2 + 30;
const h2 = Hm * ESC2 + 76;
const tira = createCanvas(Math.ceil(w2), Math.ceil(h2));
const tg = tira.getContext('2d');
const bg2 = tg.createLinearGradient(0, 0, 0, h2); bg2.addColorStop(0, '#0d1220'); bg2.addColorStop(1, '#05070d');
tg.fillStyle = bg2; tg.fillRect(0, 0, w2, h2);
tg.fillStyle = '#ffd9a0'; tg.font = 'bold 15px sans-serif';
tg.fillText(`PANORAMA — ${B.name} (andar 3) · ${W.toFixed(0)} u do INÍCIO à SAÍDA`, 26, 26);
tg.fillStyle = '#7a6f90'; tg.font = '10px monospace';
tg.fillText('versão de leitura rápida; usa nivel-faixas.png para ver etiquetas e vãos', 26, 42);
cena(tg, ESC2, 0, W, 56);
fs.writeFileSync(new URL('../docs/nivel-panorama.png', import.meta.url), tira.toBuffer('image/png'));
console.log('tira', tira.width + 'x' + tira.height);
