import { installStub } from './stub.mjs';
installStub();
const { imagery } = await import('../src/art/imagelayers.js');
const { Stage } = await import('../src/game/stage.js');
const { BIOMES } = await import('../src/art/palette.js');

// finge que os PNGs carregaram (canvas stub 418x235 / 418x85 / 251x251)
const fake = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
for (const k of ['sky', 'far', 'mid', 'forest', 'near']) imagery.raw.set(k, fake(418, 235));
imagery.raw.set('terrain', fake(418, 85));
imagery.raw.set('rough', fake(251, 251));
imagery.roughCanvas = imagery.raw.get('rough');
imagery.ready = true;

const stage = new Stage(document.createElement('canvas'));
stage.assetsReady = true;
stage.viewH = 13.6; stage.viewW = 24.2;
stage.scene = new (await import('three/webgpu')).Scene();
stage.cam = { x: 0, y: 0 };
stage.D0 = 44;
stage.time = 0;
stage.layers = [];
stage.lightShafts = [];
stage.camera = { position: { z: 0 }, aspect: 1, fov: 34, updateProjectionMatrix() {} };
stage.renderer = { setSize() {} };
stage.canvas = { width: 1280, height: 720, clientWidth: 1280, clientHeight: 720 };
stage.traverse = () => {};
stage.buildBiome = Stage.prototype.buildBiome.bind(stage);
stage.updateLayers = Stage.prototype.updateLayers.bind(stage);

let ok = true;
const expect = { sky: 6.2, far: 4.1, mid: 2.6, forest: 1.72, near: 1.16 };
for (const b of BIOMES) {
  stage.buildBiome(b);
  for (const l of stage.layers) {
    const zoom = l.zoom || 1;
    const want = stage.viewH * expect[l.key] * 1.06 * zoom;
    if (Math.abs(l.planeH - want) > 0.02) { ok = false; console.log('FALHOU planeH', b.id, l.key, l.planeH.toFixed(2), 'esperado', want.toFixed(2)); }
    if (!l.props && l.meshes.length !== 1) { ok = false; console.log('FALHOU malhas', b.id, l.key, l.meshes.length); }
    // nenhuma camada à frente da câmara (a antiga 'fore' foi apagada)
    if (l.key === 'fore') { ok = false; console.log('FALHOU camada fore ainda existe', b.id); }
    // nada de espelhos: um scale.x negativo era o "fim/início mal feito"
    for (const m of l.meshes) if (m.scale.x < 0) { ok = false; console.log('FALHOU malha espelhada', b.id, l.key); }
  }
  const near = stage.layers.find((l) => l.key === 'near');
  if (!near.props) { ok = false; console.log('FALHOU props da camada mais próxima', b.id); }
  if (stage.layers.length !== 5) { ok = false; console.log('FALHOU número de camadas', b.id, stage.layers.length); }
  if (b.id === 'sakura') {
    console.log('camadas', stage.layers.length, stage.layers.map((l) => `${l.key}:d${l.depth}/${l.repeatX}x`).join(' '));
    // a tira de near é larga (espelhada) => as emendas caem fora de cada tela
    const strip = imagery.layer('near', b);
    console.log('near tex', strip.width + 'x' + strip.height, 'aspecto', (strip.width / strip.height).toFixed(2));
    // câmera passeando: as camadas deslizam em ritmos diferentes e não explodem
    const speeds = {};
    for (const l of stage.layers) speeds[l.key] = l.factor;
    const order = ['sky', 'far', 'mid', 'forest', 'near'];
    let monotonic = true;
    for (let i = 1; i < order.length; i++) if (!(speeds[order[i]] > speeds[order[i - 1]])) monotonic = false;
    console.log('ritmo do parallax', order.map((k) => `${k} ${speeds[k].toFixed(2)}`).join(' < '), monotonic ? 'OK' : 'FORA DE ORDEM');
    if (!monotonic) ok = false;
    for (let i = 0; i < 30; i++) { stage.time += 0.05; stage.cam.x += 1.3; stage.updateLayers(0.016); }
    // COBERTURA: em várias posições, nenhuma coluna do ecrã fica sem camada
    for (const camX of [-200, -37, 0, 63, 140, 253, 600]) {
      stage.cam.x = camX;
      stage.updateLayers(0.016);
      for (const l of stage.layers) {
        if (!l.props) continue;
        let pior = 0;
        for (let c = 0; c <= 48; c++) {
          const sx = camX - stage.viewW / 2 + (stage.viewW * c) / 48;
          const cobre = l.meshes.some((m) => Math.abs(sx - m.position.x) <= Math.abs(m.geometry.parameters.width) / 2 + 0.01);
          if (!cobre) pior = Math.max(pior, 1);
        }
        if (pior) { ok = false; console.log('FALHOU cobertura', b.id, l.key, 'em camX', camX); }
      }
    }
    const bad = stage.layers.filter((l) => !isFinite(l.tex.offset.x) || !isFinite(l.mesh.position.x));
    if (bad.length) { ok = false; console.log('FALHOU NaN em', bad.map((l) => l.key)); }
  }
}
console.log(ok ? 'CAMADAS OK' : 'CAMADAS FALHOU');
process.exit(ok ? 0 : 1);
