# Estudo: `edmundo738/Solve-Me-` ("Moldes") — o que ensina e o que já aplicamos

**Repo estudado:** `edmundo738/Solve-Me-`, branch `arena/fb6ce274-solve-me` (clone raso, só leitura).
**Data:** 26/12/2026 · **Branch nossa:** `arena/b0226969-jogo-2d`.

---

## 1. O que é

Plataforma/puzzle 3D em **React + `three/webgpu`** com formas de plasticina, troca de perspectiva e
uma câmara de testes de 1 km². Números que importam:

| Área | Tamanho |
|---|---|
| `src/game/GameEngine.ts` | 2.840 linhas (motor monolítico) |
| `src/game/faceRenderer.ts` + `facialController.ts` | 789 + 417 linhas → **o rosto** |
| `src/game/models.ts` / `materials.ts` / `rendererConfig.ts` | 1.392 / 697 / 265 |
| `src/level-builder/` | 19 subpastas (terrain, topology, roads, physics, schema, audit…) |
| Testes | `vitest` (24/25 passando no baseline deles) |

O achado que mudou o nosso rumo: eles tratam **rosto como sistema**, não como arte trocada.

---

## 2. As 10 lições (com evidência no código deles)

### 2.1 Rosto = canais contínuos, não bitmaps de expressão ⭐ (a mais importante)
`FacialController` devolve `pupilX, pupilY, blinkFactor, browAngle, browLift, smearX/Y, gloomLevel,
flushLevel, breath, recoilZ, headPitch, headRoll, irisTremor` — **tudo número**. O `AnimeFacePainter`
desenha o rosto a partir desses números num canvas 512×320.

> **Nosso erro:** eu trocava 13 PNGs inteiros de olho. Cada imagem tinha olho de tamanho/posição
> ligeiramente diferente → o rosto "pulava" e ficava inconsistente. **Corrigido:** um rosto só,
> pintado por parâmetros (ver `docs/OLHOS-E-REACOES.md`).

### 2.2 Prioridade em camadas + tempo mínimo (histerese)
```
canOverride = desired.priority < activePriority || holdTimer <= 0
```
`hurt/dizzy` (1) > ação (`happy`, `effort`) (2) > perigo (`scared`, beira de penhasco) (3) >
base (`calm`, `bored`, `tired`, `relief`) (4). Cada humor tem `minHold` (0.08 s a 0.42 s).
Evita o clássico "cara piscando entre dois estados a cada frame de física".

### 2.3 Ponte de alívio (relief bridge)
Sair de um estado de estresse direto para a base parece robótico: eles passam por `relief` (0.44 s)
antes de voltar ao normal. Aplicado no nosso controlador.

### 2.4 Camadas com velocidades diferentes
Pupila ~0.08 s (`damp 34`), sobrancelha com moldura elástica `easeOutBack` 0.11 s, pele/vermelhidão
0.25 s (`damp 10`), cabeça 20, piscada 7.8/s. Um único `lerp` para tudo = rosto "de plástico".

### 2.5 Piscar irregular + piscada dupla
Espera `1.6 + random*3.2` s; 22 % de chance de piscada dupla. Nunca intervalo fixo.

### 2.6 Olhos semifechados ao andar/correr
`locoClose` fecha os olhos proporcionalmente à velocidade horizontal — o corpo "esforça" e o rosto
acompanha. Barato e vende muito.

### 2.7 Redesenho só quando a chave quantizada muda
```ts
const key = `${mood}:${bx}:${by}:${bl}:${sq}:${ba}:${bL}:...`;
if (key === this.lastKey) return;
```
O canvas é repintado apenas quando algo visível muda (valores arredondados). Copiado.

### 2.8 Transição de 1–2 frames (blink-swap / smear)
Trocar de cara no meio de um "blink" (0.04 s) ou aplicar um esticão direcional (`smear_v` em pulo,
`smear_h` em pouso) esconde o corte. É truque de animação clássico, aplicado ao estado.

### 2.9 Som acoplado à expressão
`playExpressionCue('gasp' | 'strain' | 'sigh')` com cooldown de 0.7–0.9 s: o rosto e o áudio contam a
mesma história, sem virar metralhadora. (Temos `sfx`, dá para acoplar igual.)

### 2.10 Capacidade de hardware como código de primeira classe
`rendererConfig.ts`: detecta Android, WebGL de software (`detectSoftwareGl`), decide
`computeSafePixelRatio`, `computeSafeAnisotropy`, `computeAdaptiveVerticalFov`, `selectShadowConfig`
— **e tem teste unitário disso** (`android-webgpu-shaders.test.ts`). Não é `if (mobile) ...` solto.

---

## 3. O que já foi aplicado nesta sessão

| Lição | Onde |
|---|---|
| 2.1 rosto contínuo | `src/art/face.js` (pintor) + `src/game/face.js` (controlador) |
| 2.1b **porte do `AnimeFacePainter`** | `src/art/face.js`: `traceEyeContour` / `drawClippedEye` / `drawBrows` / `drawActionAccents` / `drawMouth` copiados na ideia (olho bezier → clip → íris → cílio), parâmetros por humor (`rx, ry, topClip, botClip, pupilScale, slant`), boca por humor com dentes/língua recortados — **sem nenhum PNG de olho** |
| 2.2 prioridade + minHold | `FaceController.set()` + `MOOD_PRI` |
| 2.3 ponte de alívio | `FaceController.relief` |
| 2.4 velocidades por camada | `damp()` por canal (pupila 30, sobrancelha easeOutBack 0.11 s, piscada 8.2/s) |
| 2.5 piscar irregular | `blinkWait` 1.6–4.8 s + 22 % dupla |
| 2.6 olhos semifechados correndo | `locoClose` (`blink 0.30` quando `speed > 5.6`) |
| 2.7 redesenho por chave | `FacePainter.lastKey` |
| extra: rosto nunca derruba o jogo | `try/catch` no pintor (contexto 2D incompleto → desliga o rosto) |

**E dois bugs nossos consertados de quebra:**

1. **O "clarão" que cobria o olho esquerdo** — o brilho especular (`glint`) era um plano de 0.5 u
   (60 % da bola) com blending aditivo e `renderOrder = 21`, ou seja **desenhado por cima do rosto**.
   Agora: 0.22 u, opacidade 0.32 e `renderOrder = 18` (antes do rosto).
2. **Rosto em plano flutuando fora da bola** — o plano de 0.66 u num raio de 0.42 estourava a
   silhueta e "descolava" ao inclinar. Trocado por um **casquete esférico** (`SphereGeometry` com
   `phiStart/phiLength/thetaStart/thetaLength`) que acompanha a curvatura.

---

## 4. O que vale pescar depois (roadmap)

1. **`smear` de 1 frame** nas trocas de estado (pulo/pouso) — fácil agora que o rosto é canvas.
2. **Cue de áudio por emoção** (`gasp`/`strain`/`sigh`) com cooldown, casado com o diretor de reações.
3. **`rendererConfig` com testes**: hoje temos `watchQuality()` no jogo; falta separar em módulo puro
   (`selectQuality({isAndroid, softwareGl, dpr})`) e testar como eles fazem.
4. **Documento de auditoria por missão** (o `AUDIT.md` deles): baseline de testes medido, alegações
   verificadas com evidência e "o que já está sólido" — disciplina que evita retrabalho.
5. **Eventos de debug** (`debugEvents.ts`): canal único para instrumentar o jogo sem `console.log` solto.

## 5. O que **não** copiar

- `GameEngine.ts` de 2.840 linhas: nós já estamos mais modulares (`player/enemies/game/levelview`).
- O `level-builder` com 19 subpastas e sistema de auditoria próprio: para o nosso escopo é peso morto.
- `three/webgpu` sem fallback explícito em alguns pontos: nós mantemos WebGL2 de reserva.
