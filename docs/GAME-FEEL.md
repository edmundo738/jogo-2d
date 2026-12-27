# Game Feel e Game Juice — o que está no jogo, onde e com que números

Esta é a lista completa das técnicas que pediste, **auditada uma por uma no código real**
(`src/game/*.js`, `src/core/audio.js`, `src/ui/ui.js`). O que já existia continua (com teste),
o que faltava entrou nesta rodada, e o que não se aplica ao nosso jogo está dito com honestidade
no fim.

![prova visual do game feel](game-feel-preview.png)

> A folha acima **não é arte**: é o `BallView` real rodando em Node (mesma mola de deformação,
> mesmo rosto, mesmos rastros) e composto em 2D. Os números embaixo de cada bola
> (`roll`, `sy`, `look`) são lidos do objeto depois de rodar os frames.

Bateria de testes: `feel.test.mjs` — 24 verificações, todas medidas (não "existe no código").

---

## 1. Movimentação e controlos (Game Feel)

| Técnica | Estado | Onde | Valor |
|---|---|---|---|
| **Coyote Time** | já existia ✅ | `player.js` `COYOTE` | **0.12 s** (medido: salta 66 ms depois de sair da borda) |
| **Jump Buffering** | já existia ✅ | `player.js` `BUFFER` | **0.14 s** |
| **Variable Jump Height** | já existia ✅ | `player.js` (soltar o botão corta `vy`) | medido: 3.3 u segurando vs 2.1 u tocando |
| **Apex Hang Time** | já existia ✅ | `player.js` `g *= 0.62` com `|vy| < 3.2` | queda 0.47 vs 0.73 u/s por frame |
| **Corner Correction** | **novo** 🆕 | `physics.js` (`ceilingSolid`) + `player.js` | empurra até **0.95·r** para o lado livre e devolve o salto |
| **Acceleration & Deceleration** | já existia ✅ | `player.js` | acelera 78 (chão) / 52 (ar), atrito 11 (chão) / 2.4 (ar) |
| **Wall slide / wall jump** | já existia ✅ | `player.js` | gravidade ×0.45 encostado, pulo de parede |

**Como a correção de quina funciona:** ao subir e bater com a "testa" na quina de uma plataforma,
se a penetração horizontal for menor que 95 % do raio, o jogador é empurrado para o lado livre
(+ 0.08 u de folga) e mantém 90 % da velocidade de subida. Antes: parava no ar e caía.

---

## 2. Animação e resposta visual (Game Juice)

| Técnica | Estado | Onde | Valor |
|---|---|---|---|
| **Squash and Stretch** | **corrigido** 🔧 | `ball.js` `squash()` + mola | aterragem `sy 0.62`, salto `sy 1.42` |
| **Hitstop** | já existia ✅ | `game.js` `hitstop()` | 0.03–0.05 s (agora também no super quique) |
| **Screen Shake** | já existia ✅ | `stage.addShake()` | tremor + roll de câmara |
| **Anticipation Frames** | **novo** 🆕 | `player.js` `anticip` | 0.10 s no tapa, 0.14 s no arremesso; carga "enrola" a bola |
| **Ghosting / Afterimage** | **novo** 🆕 | `ball.js` `ghosts[]` | 5 esferas, 1 a cada **0.028 s**, vida 0.26 s, opacidade 0.3 |
| **Hit Flash** | já existia ✅ | `ball.js` `flashHurt()` | corpo branco → vermelho em 0.33 s |

**Dois bugs de feel que estavam escondidos:**

1. **O squash estava invertido**: a bola ficava *alta* na aterragem e *baixa* no salto. Agora
   `sq > 0` = achatada (largo e baixo), `sq < 0` = esticada.
2. **O squash era invisível**: a mola recebia só velocidade e um `squash(0.34)` chegava a **2 %**
   de achatamento. Agora o valor entra como deslocamento (`sq += amount`), e o número aparece na
   tela — literalmente: 0.62 de altura na aterragem.

---

## 3. Ambiente e partículas

| Técnica | Estado | Onde | Valor |
|---|---|---|---|
| **Landing & Running Dust** | já existia ✅ | `game.js` `onLand()` / `onJump()` | poeira proporcional ao impacto |
| **Skid dust (derrapagem)** | **novo** 🆕 | `player.js` → `game.onSkid()` | ao inverter a direção acima de **4.6 u/s** |
| **Impact Ripples / Shockwaves** | reforçado 🆕 | `game.js` `onLand()` / `onSuperBounce()` | anel de choque com impacto > 8 |
| **Camera Lookahead** | ampliado 🆕 | `game.js` `followX/followY` | `x + vx·0.16`, `y + vy·0.05` (clamp ±0.9) |
| **Camera Damping** | já existia ✅ | `stage.follow()` | `1 - exp(-stiff·dt)`, stiff 7 / 5.5 |
| **Foliage / Grass Sway** | **novo** 🆕 | `stage.brush()` | camadas forest 0.5 / near 1 / fore 1.3 tremem ao correr |
| **Speed Lines** | **novo** 🆕 | `ui.js` `speedLines()` + `#fx-speed` | 30 raios fixos, entram acima de **11 u/s**, inclinam na queda |
| **Motion Trail** | **novo** 🆕 | `ball.js` `ghosts[]` | ver ghosting |

Os 30 raios do speed line têm ângulos **fixos** (sorteados uma vez): se fossem sorteados por frame,
o efeito "ferveria" — isso é a diferença entre taste e ruído.

---

## 4. Áudio dinâmico

| Técnica | Estado | Onde | Valor |
|---|---|---|---|
| **Pitch Randomization** | **novo** 🆕 | `audio.js` `pitchJitter()` | **±6 %** em cada disparo (96 valores distintos em 200 testes) |
| **Layered SFX** | **novo** 🆕 | `audio.js` `case 'land'` | baque + terra + "toc" de borracha (3 camadas) |
| som de derrapagem | **novo** 🆕 | `audio.js` `case 'skid'` | ruído raspado + blip descendente |

---

## 5. Específico de bola (Bounce Tales)

| Técnica | Estado | Onde | Valor |
|---|---|---|---|
| **Velocity-Based Rotation** | já existia ✅ | `ball.js` `spinAngle += vx·dt·1.6` | gira ao andar e mantém inércia no ar |
| **Restitution Control** | **novo** 🆕 | `player.js` aterragem | sem apertar nada → **quique natural de 52 %** (ver 5.1); apertou salto no toque (impacto > 7) → **super quique** (62 %, medido vy 14.1); segurando salto/↓ → **absorve** (squash maior, sem quique) |
| **Fast Fall / Ground Pound** | já existia ✅ | `player.js` `SLAM_SPEED 27` | ↓ no ar = pedra + onda de choque ao chegar |
| **Eye / Face tracking** | **novo** 🆕 | `ball.js` + `src/game/face.js` | olhos seguem a velocidade (não a mira) e o rosto inclina **0.167 rad** (~10°) + pitch 0.19 na queda |
| **Dynamic Mass / Buoyancy / material** | não aplicável ⛔ | — | o jogo não tem água nem estados de material (bola de pedra/praia) |
| **Slope Physics** | não aplicável ⛔ | — | as fases são blocos de tiles, sem rampas contínuas |

---

## 5.1 O quique natural — "é uma bola, tem de saltitar"

Antes: a bola pousava e ficava colada ao chão até o jogador apertar salto.
Agora ela tem **restituição de verdade** e o game feel responde a cada quique.

```js
// player.js — constantes
const RESTITUTION   = 0.52;   // devolve 52 % da energia em cada quique
const REST_MIN_MOVE = 18;     // correndo: só quedas grandes (≥ 3.7 u) quicam
const REST_MIN_IDLE = 4;      // caindo reto/parada: quica fácil (é uma bola)

// player.js — na aterragem, sem input nenhum
this.vy = Math.min(impact * RESTITUTION, JUMP * REST_CAP);
this.y += 0.02;                // desencosta do chão para não re-colidir no mesmo frame
this.onGround = false;
this.jumpsUsed = 0;            // quicar NÃO gasta o salto
this.noJumpCut = 0.5;          // quique não é salto: não sofre o corte de altura
this.bounceN++;                // 1º, 2º, 3º quique da mesma queda → som desce
ctx.onBounce(this, impact, this.bounceN);
```

Porque os dois limiares: um quique a cada degrau de 10 cm deixa o platforming
impreciso (o bot de travessia travava em cima de pilhas de caixote). Assim,
**correndo** a bola só quica em quedas de verdade (≥ 3.7 u) e **parada/caindo
reto** ela quica com qualquer toque — que é o que se espera de uma bola.

Medido no `feel.test.mjs` (queda de 9 u, sem apertar nada):

```
ok   bola quica sozinha ao cair de 9 u (3 quiques sem apertar nada)
ok   restituição < 1: cada quique é mais fraco (27.1 → 12.8 → 6.3)
ok   a bola assenta no fim (onGround true, vy 0.00)
ok   ↓ na queda absorve o impacto (quiques 0, vy máx 0.00)
ok   teto: bateu a 10.1 u/s e voltou para baixo (física de bola)
```

![física de bola](bounce-physics.png)

*Imagem gerada da simulação real (`/tmp/t/bouncesheet.mjs`): a bola desce 9 u,
achata no impacto de 26, sobe a 52 % da energia, quica de novo a 13 e a 6 e
assenta. Os valores de escala saem do próprio `BallView`.*

**O que acompanha cada quique** (`game.js` → `onBounce` / `onCeilingBounce`):

| Sinal | Valor |
|---|---|
| Squash | `ball.squash(0.1 + min(1, impacto/24) * 0.26)` → achatada no toque, esticada na subida |
| Poeira | 3–11 partículas (`directionless`, `grav 3.2`, vida 0.32–0.52 s) |
| Anel de choque | só impacto > 12 (`particles.ring`) |
| Shake | só impacto > 15 (`stage.addShake(strength * 0.22)`) |
| Hitstop | 25 ms no **1º** quique com impacto > 18 |
| Som | `sfx('bounce', { pitch: 1.12 − impacto·0.012 − (n−1)·0.05 })` → **o tom desce a cada quique** (bola perdendo energia) |
| Teto | `preVy > 6.5` → volta a descer a 34 % (`min(preVy*0.34, 9)`), squash invertido, poeira a cair, som a 0.82 |

**Saltitar rolando** (`ball.js`): rolando (`onGround && |vx| > 2.5`) a bola pulsa
com fase por **distância** (`rollBob += |vx|·dt·2.4`), `bob 0.045` na escala e
`hop 0.05` na altura — 9 % de variação rolando, 0.00 % parada.

---

## 5.2 Pele pixel art, rolagem real e volume ("mais pixel art, combinar com o cenário")

![look da bola](ball-look.png)

| O que mudou | Como | Números |
|---|---|---|
| **Rolagem real** | `ball.js` gira a malha por `ω = v/r`: `rollAngle -= vx·dt/radius` | 7.6 u/s ÷ 0.42 u ≈ **18 rad/s** (~2.9 voltas/s); parada, `0` |
| **Pele pixel art** | `src/art/ballskin.js`: textura equirretangular **64×32** com costuras e manchas, `NearestFilter` | 1 texel ≈ 4-5 px na tela → pixel graúdo de verdade |
| **Cel shading com matiz** | rampa de **6 degraus** com sombra fria (roxo) e luz quente — `makeToonRamp()` | antes: 4 degraus cinza → esfera de plástico |
| **Rim do bioma** | `setBiome(biome)` tinge `rimMat` e o `emissive` do corpo | a bola recebe a cor do mundo (jade/rosa/etc.) |
| **Luz de chão** | casca aditiva com gradiente vertical (`makeUnderLight`) | separa a bola do cenário |
| **Oclusão de contato** | segunda sombra (núcleo) que só acende colada no chão | `0.62·(1-h/1.6)²` |
| **Respiração** | parada, a escala pulsa 1.2 % | medido: **2.4 %** de variação pico a pico |
| **Poeira de rolagem** | a cada **0.62 u** andados com `|vx| > 4.2` | ~24 puffs em 2 s correndo; 0 parada |

Porque a rolagem precisa da pele: a esfera tem **normais simétricas**, então girar
a malha não muda a luz — sem textura não existe rolagem visível, só um giro
invisível. A pele é a única coisa que gira; os **olhos continuam de pé** (camada
separada), sempre legíveis.

### 5.2.1 O bug do olho X eterno

`dead` tinha `hold 99 s` e prioridade 1, e o `set()` recusava qualquer pedido
enquanto `hold > 0` → a bola renascia **de olho X para sempre** (morrer de novo
nem mudava nada). Correções em três camadas:

```js
// face.js — MORTO é terminal, mas não é prisão: qualquer outro humor limpa o X
if (this.mood === 'dead' && mood !== 'dead') { /* aceita na hora */ }

// face.js — revive(): reset() + pisca em 0.35 s (acorda)
// ball.js — revive(): zera squash/rolagem e REPINTA o rosto no mesmo frame
// player.js — reset() zera exprPri (antes herdava 99 e recusava reações)
// game.js — loadFloor() chama ball.revive() em vez de setExpression('normal')
```

### 5.2.2 Piscar que dá para ver

| Antes | Agora |
|---|---|
| ciclo de `blinkP` a 8.2/s (~0.12 s) | **6.4/s (~0.16 s)** → 4 frames de olho fechado |
| pausa de 1.6–4.8 s | **1.1–3.7 s** (+ 22 % de piscada dupla) |
| — | **piscada de impacto**: aterragem > 10 / quique > 9 fecham o olho (`ball.blink()`) |

---

## 5.3 Física de verdade: corpo mole, reflexão exata, spin e pingue-pongue

![física da bola](fisica-bola.png)

### 5.3.1 Corpo mole no ponto de contacto (`src/game/deform.js`)

A escala do grupo achatava a esfera **inteira** por igual (efeito adesivo). Agora
a malha é deformada **vértice a vértice** por um campo radial:

```js
// por vértice: direção no espaço do GRUPO (a malha gira com a rolagem)
disp = dent + wave + bulge
dent  = −0.17·amp·exp(−(ang/0.62)²)·exp(−t·6.5)      // compressão ONDE bateu
wave  = +0.075·amp·e^(−2.6t)·cos(5.2·(ang − 5.6t))·e^(−|front|·1.5)
bulge = +0.035·amp·exp(−3.2t)·(1 − exp(−(ang/1.15)²)) // contrapressão
disp -= média(disp)                                  // VOLUME PRESERVADO
```

| Propriedade | Medição (`fisica.test.mjs`) |
|---|---|
| Compressão localizada | pólo do impacto a **92.9 %** do raio; lado oposto a **102.8 %** |
| Onda viaja | pico de deformação a 2.2 rad chega com **0.48 s** de atraso e oscila (**2 inversões**) |
| Volume | raio médio **1.0000** (1ª ordem: onde amassa, o resto infla) |
| Recuperação | volta a esfera perfeita em ~1.1 s (desvio **0.00 %**) |
| Custo | 1 107 vértices + `computeVertexNormals` só enquanto há impacto |

Todas as cascas (corpo, contorno de tinta, rim, luz de chão) usam a **mesma
geometria**, então o contorno amassa junto — nada descola.

### 5.3.2 Ricochete com ângulo exato (`src/game/ballbody.js`)

```
V_saída = V_entrada − (1+e)(V_entrada · n)n
```

Toda a colisão da bola vive num sítio só: **`BallBody`** (`src/game/ballbody.js`).
O `player.js` já não tem física própria — pede um passo, lê `body.hits` e só
traduz em som/juice. Uma lei, aplicada ao chão, à parede, ao teto e à quina.

| Peça | Valor |
|---|---|
| Metal / portão | `e = 0.80`, `μ = 0.16` → devolve **80 %** |
| Terra | `e = 0.55`, `μ = 0.34`, áspera → **55 %** |
| Caixote | `e = 0.56`, `μ = 0.44`, áspero → **56 %** |
| Outros | `e = 0.66`, `μ = 0.30` |
| Velocidade mínima (parede/teto) | `MIN_BOUNCE_SIDE 4.5` u/s |
| Velocidade mínima (quina) | `MIN_BOUNCE_CORNER 2.0` u/s |
| Velocidade mínima (chão) | parada `4.0` · correndo `6.0` |
| Correndo, no chão | `e = e_material · MOVING_E (0.25)` — quica de leve, não rouba o controlo |
| Combo | ricochetes encadeados em < 0.9 s contam; `x2` acende floater + anel, `x3` dá hitstop |
| Prémio | cada ricochete **devolve o salto aéreo** (`jumpsUsed = 0`) |

#### 5.3.2.1 Ricochete de parede NO CHÃO (o "bate e volta" de bola)

Antes a parede simplesmente **zerava** a velocidade: correr contra ela era bater num muro.
Agora é ação-reação com mola e perda por atrito:

| Peça | Regra | Medido |
|---|---|---|
| Restituição **lisa** | `e = 0.80` (metal) | `v 7.60 → −6.08` (**80 %** de volta) |
| Restituição **áspera** | `e = 0.56` (caixote) | `v 7.60 → −4.26` (**56 %**) |
| Atrito do ar | `× 0.95` no instante do baque | entra na conta acima |
| Tchun de mola | `vy = clamp(v·0.42, 2.8, 5.2)` ao bater no chão | `+2.80 .. +3.2` |
| Spin → tangente | `vy ± 2.6`, giro cortado em 55 % | sobe/desce pela parede |
| Deformação | `ball.wallBounce(side, força)` → **squash no eixo X** + cova no ponto de contacto | `sx 0.58 / sy 1.31` no contato |
| Respiro | `wallCd 0.16 s` | não fica vibrando na parede |
| Leitura | `onRicochet` → shake, anel, faíscas, poeira, som `ricochet` com pitch por combo | — |

A deformação é a parte visível da mola: o `BallView` ganhou um **eixo de squash**
(`sqAxisX`). Chão/teto achatam em **Y**, parede achata em **X** — a bola amassa
**contra** a parede e volta a ser esfera em ~0.15 s (mola sub-amortecida `k=190, damp=16`).

#### 5.3.2.2 O motor único, passo a passo (a "física de verdade")

O pedido — *"quando ele salta na diagonal ao cair não ricocheteia"* — não se
resolve com um `if` novo: resolve-se garantindo que **todas** as superfícies
passam pelo mesmo caminho. Por quadro:

1. **forças** — gravidade, arrasto do ar, Magnus (`giro × velocidade`);
2. **sub-passos** — nunca anda mais de `34 % do raio` por passo (`MAX_SUBSTEP`),
   até 8 sub-passos: não atravessa parede fina nem a 46 u/s;
3. **contacto** — normal = direção do **ponto mais próximo** do retângulo
   (reta na face, **diagonal na quina** — o caso que antes "morria");
4. **impulso** — `jn = −(1+e)·(v·n)`, com `e` do material (tabela acima);
5. **atrito** — `jt = −slip/3`, limitado por `μ·jn`; `slip = v·t − giro·r`
   → o atrito converte **escorregar em rolar** (`Δgiro = −2·jt/r`);
6. **repouso** — abaixo de `0.24` u/s a bola dorme no contacto (não treme).

Duas regras que existem para o jogo não se estragar, e que estão no mesmo sítio:

| Regra | Porquê |
|---|---|
| parede só com `impacto > 0.4` recebe atrito | senão o giro empurrava a bola para cima a cada quadro e ela **escalava** a parede |
| quina é um **ponto**, tem limiar próprio (`2.0`) | uma pancada de raspão na esquina ricocheteia em vez de emudecer |

O caso da queixa, medido: a bola salta em diagonal (`vx 6.4`, a cair),
pousa com **impacto 15.2** e **volta a subir** (`vy +2.09`) mantendo a maior
parte do embalo de lado (`vx 4.27`) — o atrito do pouso põe-na logo a **rolar**
(`giro 10.2` = `v/r`). Falta de simetria não há: parede (80 %), quina, teto,
chão rasteiro e materiais usam a mesma equação.

Provas: `docs/motor-bola.png` (trajetórias reais do motor: diagonal→parede,
quina com normal diagonal, e os três materiais medidos em 1.73 / 0.82 / 0.85 u),
`docs/ricochete.png` (5 quadros do baque), `motor.test.mjs` (17 checks:
diagonal, quina, parede de 0.4 u a 46 u/s, materiais, rolar sem escorregar,
topspin a arrancar, repouso sem jitter, salto diagonal do jogo) e
`parede.test.mjs` (19 checks).

### 5.3.3 Spin → linear e efeito Magnus

| Sistema | Regra | Efeito medido |
|---|---|---|
| Giro no chão | `spin → vx/r` a 14/s (rolar sem escorregar) | `spin 12.4` a 7.6 u/s |
| Giro no ar | perde 50 %/s | mantém o giro do embalo |
| Spin → impulso na parede | `vy += clamp(spin·r·k, ±4.5)` (`k` 0.34 áspera / 0.18 lisa) | topspin **+1.71**, backspin **−2.62** |
| Magnus no ar | `vy −= 0.02·spin·vx·dt` (limite 10) | topspin cai em **0.53 s**, backspin em **0.55 s** |
| Spin → linear no quique | `vx += (spin·r − vx)·0.15` | topspin "agarra" e sai para a frente |

### 5.3.4 Mini-quiques de alta restituição (pingue-pongue)

Chegou **rasante e rápido** (`|vx| > 8.4`, impacto 1.2–4.6) → em vez de assentar,
a bola faz até **4 saltinhos decrescentes** ("trrrrr-pum"), cada um com som
`tick` de tom a subir. Correndo normal (7.6) **nunca** dispara — não atrapalha o
platforming.

O arrasto no ar também mudou: antes comia ~90 %/s da velocidade horizontal (matava
ricochete e arremesso); agora perde ~34 %/s — a bola mantém o embalo no ar.

### 5.3.5 Olhos: velocidade, inclinação e wince

| Técnica | Regra |
|---|---|
| **Squint por velocidade** | `blink = clamp((|vx| − 1.5)/2.3)` → parado aberto, arrancando semicerra, **a partir de 3.8 u/s fechado**; usa a velocidade **horizontal**, não a total, então quicando ele **mantém** o olho fechado (antes abria e fechava a cada quique) |
| **Olho fechado legível** | pálpebra de **27 px** + cílios no canvas 512×320 (≈2.6 px na bola de 46 px). Com os 13 px antigos dava **1 px** na tela: o olho *estava* fechado no estado e **não** se via |
| **Rosto inclina ao rolar** | o desenho do rosto inclina **no sentido da rolagem**, no máximo **0.3 rad**, e endireita ao parar. Antes ele girava como roda (≈10 rad/s): a boca passava por cima dos olhos e a cara virava cambalhota |
| **Sentido do giro** | o canvas tem o **Y para baixo**, então o sinal é invertido ao pintar (`spin: -faceSpin`): rosto e pele rodam no **mesmo** sentido do movimento |
| **Dizzy** | ω do corpo > 9 rad/s por 0.9 s → humor `dizzy` por 0.9 s ao parar |
| **Wince (`><`)** | impacto forte (aterragem > 16, quique > 15) aperta os olhos por 0.14 s (`eyeMood: 'hurt'`) |
| **Impact blink** | impactos médios (> 10) fecham os olhos no toque |

A malha dos olhos **não** gira (só o desenho): girar a malha jogaria o casquete
para o lado do globo e os olhos sairiam de vista — o teste `bola.test.mjs` garante
que `eyeMesh.rotation.z` não muda e que o desenho muda.

Provas: `docs/olhos-fechados.png` (o rosto a 46 px reais) e `docs/ball-look.png`.

---

## 5.4 A PANCADA: hitstop → empurrão → enjoo → volta

Levar dano não é "perder 1 de vida": é uma sequência com quatro tempos, cada um
com um trabalho diferente. Tudo mora em `player.js` (`hurt()` + a ordem de
prioridade das expressões) e em `game.js` (`onHurt()`).

| t | o que acontece | onde |
|---|---|---|
| **0.000 s** | **HITSTOP**: `freezeT = 0.085` → o `update` do jogo roda com `dt × 0.08`. O mundo quase para, o golpe "senta". | `game.hitstop()` |
| 0.000 s | **empurrão (quick)**: `vx = ±9.0` (> correr = 7.6), `vy = 8.6` → a bola sai do chão e voa para trás. | `player.hurt()` |
| 0.000 → 0.200 s | **stun**: `stunT = 0.20`. O input é ignorado (`canControl = canControl() && stunT <= 0`): quem manda é a inércia. | `player.update()` |
| 0.000 → 0.340 s | cara de **`><`** (wince) + lágrima: `expr = 'hurt'` | `player.expr` → `FaceController` |
| 0.340 → 0.620 s | cara de **enjoo**: `expr = 'dizzy'` (espirais nos olhos), o rosto segura ~0.42 s a mais | idem |
| 0.200 s+ | controle volta; a expressão só solta quando o `hold` do humor acaba | idem |

### 5.4.1 Ordem de prioridade (uma só, documentada no código)

```
dead(0)  >  dizzy(0.5)  >  hurt(0.8)  >  shock(1)  >  happy/grin(2)  >
determined/smug/focused(2)  >  nervous/wink(3)  >  calm(4)
```

Menor número vence. O `dizzy` ter prioridade **0.5** é o truque que faz o enjoo
interromper o `><` no meio (antes os dois tinham prioridade 1 e o enjoo nunca
aparecia: `hurt` segurava 0.5 s e engolia a fase seguinte). `hurt` é 0.8 para
vencer também o `shock` (que dispara em queda/voo rápido e segurava 0.22 s). `dead` é 0 para que
morrer vence *qualquer* estado — inclusive o enjoo.

### 5.4.2 "A expressão combina com tudo"

- **O fechado de correr não engole o dano**: `locoClose` (olho fechado por
  velocidade) é zerado quando o humor é `hurt`, `dizzy`, `shock`, `nervous`,
  `happy`, `grin` ou `dead`. Antes, a 7.6 u/s o `blink` ficava 1.0 e o `><`
  simplesmente não aparecia — o teste `face.test.mjs` cobre os 4 humores.
- **Hitstop não congela a cara**: o rosto é atualizado com o mesmo `dt` escalado,
  então ele continua respirando devagar durante o freeze (sem "travar no meio").
- **O empurrão também é dano de leitura**: quem olha de fora vê a bola sair
  voando **para trás** e voltar tonta — a direção vem de `hurt(dirFromHazard)`
  (o lado de onde veio o inimigo/perigo).

Prova: `docs/pancada.png` (4 momentos + linha do tempo) e `docs/rolagem.png`
(a pele girando sozinha, sem depender do rosto).

---

## 5.5 O ROSTO QUE SE ESCONDE AO ROLAR (Bounce Tales) + as 5 sensações

O pedido: *"quero que a bola role, os olhos desapareçam como no Bounce Tales e só
voltem ao parar de forma suave"*, *"que pareça mesmo elástica… tipo bola de
basquete"*. Duas coisas: **um mecanismo** (o rosto que foge) e **cinco
temperamentos** para escolher.

### 5.5.1 O mecanismo (`src/game/face.js` → `paint` em `src/art/face.js`)

| Peça | Regra |
|---|---|
| Esconder por **rotação** | `rot = clamp((ω − 0.35·hideSpin) / (0.65·hideSpin), 0, 1)` — a bola gira, não se distingue a marca |
| Esconder por **tempo** | `time = clamp(tRolando / hideTime, 0, 1)` — rola há mais de X segundos |
| Os dois **coexistem** | `esconder = max(rot, time)` — o que for mais forte manda (pedido explícito) |
| No **ar** | `esconder ×= 0.1` e a espera do regresso não se aplica: o rosto volta depressa para se ler o salto |
| Estados que mandam | `hurt`, `dead`, `dizzy`, `shock`, `nervous`, `happy`, `grin` mostram a cara sempre (é informação, não enfeite) |
| Esconder | `damp` para 16/s → não há "pop" |
| **Voltar** | espera `returnDelay`, depois `damp` para `returnRate` → sobe suave |
| Acordar | ao passar de α 0.55 a subir dispara **uma piscada** |
| Textura | `globalAlpha` real no canvas do rosto (medido: 45 693 px com α=1 → **0 px** com α=0), e as marcas (suor/lágrima) **multiplicam** por esse α |

### 5.5.2 As cinco sensações (`src/game/feel-profile.js`, teclas **1..5**)

O motor é o mesmo (`ballbody.js`); muda o temperamento em oito números.

| # | Nome | Rampa | Travagem (7.6 u/s) | Esconde (rolar devagar) | Volta | Quique |
|---|---|---|---|---|---|---|
| 1 | Tênis | ×1.30 | 0.72 u | 0.48 s | 1.35 s | 0.10 u |
| 2 | **Basquete** (padrão) | ×0.95 | 1.64 u | 0.67 s | 1.58 s | 0.06 u |
| 3 | Borracha | ×1.15 | 0.88 u | 0.45 s | 1.30 s | 0.18 u |
| 4 | Praia | ×0.70 | 3.18 u | 0.88 s | 1.87 s | 0.05 u |
| 5 | Pinball | ×1.50 | 0.13 u | 0.38 s | 1.27 s | 0.03 u |

Duas coisas medidas que valem a pena: a rolar **depressa** (18 rad/s) todas
escondem o rosto em **0.25 s**; a rolar **devagar** (1.8 rad/s) quem decide é o
tempo — e aí os perfis separam-se de 0.38 s (Pinball) a 0.88 s (Praia). Ou seja,
o caminho da rotação serve para a velocidade, o do tempo serve para a insistência,
e nenhum dos dois precisa de um `if` novo por superfície.

Prova: `docs/sensacao-5.png` (os quatro estados do rosto com a pintura real do
jogo + os números medidos na hora) e `movimento.test.mjs` (13 asserções).

---

## 6. O pedido literal: "olhos seguem a direção do movimento com uma pequena inclinação"

```js
// ball.js — o olhar deixa de ser a mira e passa a ser o MOVIMENTO
const lead = min(1, speed / 8.5);          // parado → olha a mira; correndo → olha à frente
lookX = (vx/speed)·lead + aimX·(1-lead)·0.9;
lookY = (vy/speed)·lead·0.9 + aimY·(1-lead)·0.65;

// inclinação pequena (nunca brusca, nunca exagerada)
faceRoll  = clamp(-vx * 0.022, -0.26, 0.26);   // rola com a velocidade horizontal
facePitch = clamp(-vy * 0.012, -0.20, 0.20);   // "olha" para baixo na queda
eyeMesh.rotation.z = faceRoll;                 // ±0.167 rad a 7.6 u/s ≈ 10°
eyeMesh.rotation.x = facePitch;
```

Medido no `feel.test.mjs`:

```
ok olhos seguem o movimento (x 0.99 → -0.99)
ok rosto inclina com a direção (roll -0.167 → 0.166)
ok inclinação fica pequena (nunca passa de 0.26 rad)
ok caindo, os olhos olham para baixo (lookY -0.90)
ok pitch do rosto responde à queda (0.189 rad)
```

---

## 7. Verificação

| Suíte | O que cobre |
|---|---|
| `fisica.test.mjs` (25) | corpo mole (contact-point), onda com atraso e oscilação, volume, reflexão e=0.86/0.62, spin transfer, Magnus, mini-quiques, giro v/r |
| `bola.test.mjs` (30) | pele pixel art, **rolagem ω=v/r**, parada não gira, **morrer→renascer sem X**, piscada (fecha 4 frames e abre), pisca sozinha, bioma, respiração, poeira |
| `feel.test.mjs` (35) | coyote, buffer, altura variável, apex hang, corner correction, super quique/absorver, **quique natural + restituição + quique de teto**, derrapagem, antecipação, olhar, inclinação, squash/stretch, ghosting, pitch jitter, speed lines |
| `mech.test.mjs` | manivela, arremesso, quique, inimigos |
| `smoke.test.mjs` | o jogo inteiro de pé (10 s de simulação) |
| `parede.test.mjs` (19) | ricochete no chão (80 % lisa / 56 % áspera), tchun de mola, spin tangente, respiro, encostar devagar NÃO ricocheteia, achatamento no eixo X e volta a esfera |
| `motor.test.mjs` (17) | o motor em bruto: **salto diagonal que quica e mantém o embalo**, quina com normal diagonal (e reflexão para fora dela), parede de 0.4 u a 46 u/s **sem tunelar**, ordem dos materiais na mola, rolar sem escorregar (ω=v/r), topspin a arrancar do repouso, dormir sem jitter, salto diagonal do jogo ponta a ponta |
| `pancada.test.mjs` (18) | **hitstop na pancada**, empurrão vx 9.0, stun sem controle, ordem das expressões hurt → dizzy → normal, rosto abre durante o dano, dano duplo bloqueado |
| demais 12 | arte, níveis (`travessia` do bot com plataformas móveis), moedas, chefe, câmara, tapa, camadas, andares, spawn, rosto |

**19/19 suítes verdes** (`motor` incluída, + `tapa-view`) e `npm run build` ✓.

---

## 8. Roadmap honesto

1. **Slope physics / momentum transfer** — exige tiles de rampa no gerador de nível (não existe hoje).
2. **Buoyancy + estados de material** (pedra/praia) — é um sistema novo de gameplay, não juice.
3. **Áudio de impacto por material** — só faz sentido depois do item 2.
4. **Trail em ribbon (malha contínua)** — hoje são esferas fantasma; fita fica melhor só em tela grande.
