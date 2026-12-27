# Olhos, expressões e o sistema de reação (game feel / juice / taste)

O rosto da bola **é código**. Não existe mais PNG de olho nem folha de expressões: existe um
**pintor** que desenha o olho com curvas e um **controlador** que decide os números do rosto
(humor, abertura, olhar, sobrancelha, marcas). O desenho é o **porte do `AnimeFacePainter` do
projeto `Solve-Me-`** (estudo em `docs/ESTUDO-SOLVE-ME.md`).

![humores na bola](rosto-preview.png)

> A imagem acima é o rosto real, pintado pelo nosso `src/art/face.js` e **projetado no casquete
> esférico** com os mesmos ângulos do `ball.js` (`theta 0.98`, `phi = theta * 1.7`) — ou seja, é o
> que se vê no jogo, não uma colagem plana. Linha 1: **100 px** por bola (tela grande). Linha 2:
> **46 px**, que é o tamanho real da bola num celular (0.84 u num view de 13.6 u).
> Os 12 humores, na ordem: `calm focused determined happy grin smug hurt shock dizzy nervous wink dead`.

---

## 1. De onde vem e o que veio de lá

Do `faceRenderer.ts` do `Solve-Me-` vieram as ideias, não o arquivo:

| Do original | No nosso |
|---|---|
| olho = **contorno bezier** (`traceEyeContour`) → branco → **clip** → íris/pupila/brilho → contorno grosso + cílio por cima | igual (`drawClippedEye`) |
| **parâmetros por humor**: `rx, ry, topClip, botClip, pupilScale, slant, jx, jy` | igual (`drawEyePair`) |
| sobrancelha = `translate` + **`rotate(±angle)`** + `yOff` (raiva/preocupação) | igual (`drawBrows`) |
| marcas de ação: sombra sob o olho + 2 riscos no nariz | igual (`drawActionAccents`) |
| boca **por humor** (sorriso com dentes e língua recortados) | igual (`drawMouth`) |
| redesenho só quando a **chave quantizada** muda | igual (`draw()` com cache) |
| piscada por arco, `blinkFactor > 0.72` fecha os dois olhos | igual |
| `AnimeFacePainter` desenhava com **textura de pele/personagem** de fundo | aqui o rosto é **transparente** e vira textura do casquete da bola |

Diferenças conscientes:

- **íris azul** (`#2f6ad0` / `#16307a`) em vez do marrom deles — é a identidade que a bola já tinha;
- curvas são **amostradas em polilinha** (`quad`/`cubic` com `lineTo`), então o mesmo arquivo roda no
  canvas do jogo **e** em teste headless sem `quadraticCurveTo`;
- humores renomeados para o vocabulário do jogo (`normal → calm`, `focus → focused`, etc.) e
  `land`/`hurt` separados (dor = `> <` + lágrima; força = squint dos dois olhos).

---

## 2. Olhos grandes (passada de legibilidade)

A primeira versão do porte estava **geometricamente certa e ilegível**: no jogo a bola tem 0.84 u
num view de 13.6 u = **~6 % da altura do ecrã (~46 px)**. Um traço de 10 px de textura virava
meio pixel e o olho inteiro lia como "pontinho". A passada de correção:

| O que | Antes | Agora | Porquê |
|---|---|---|---|
| tamanho do par de olhos | `rx 76`, separação ±108 | **`EYE_ZOOM 1.24`** (tudo em volta da linha dos olhos) | par passa a ocupar ~65 % do diâmetro da bola |
| altura do olho | `ry 66` | **`EYE_STRETCH 1.12`** aplicado na hora de desenhar | sobra espaço vertical; o horizontal esbarra na borda do casquete |
| íris | `38 × 44` | **`44 × 46`** (com mais esclera à volta) | a parte branca é o que "lê" a 46 px |
| traços | cílio 14, contorno 10, sobrancelha 13.5 | **19 / 13 / 18–21** | traço de 1 px desaparece |
| casquete | `theta 0.86`, `aspect 1.6` | **`theta 0.98`, `aspect 1.7`** | a cara cobre mais da frente da bola |
| sobrancelha | `eyeY - 96` | **`eyeY - 88`** | não encosta no olho que cresceu |
| boca | `mouthScale 0.8` | **`0.95`** | acompanha |

Foram também acertadas as alturas de humor (`happy 80→74`, `shock 86→80`, `nervous 84→78`,
`smug 68→64`) para o olho grande não colar na sobrancelha, e o `X` do morto e o `> <` da dor
cresceram na mesma proporção.

---

## 3. Arquitetura das camadas

```
corpo        art-src/bola-vermelha.png       esfera vermelha (PNG transparente)
pintor       src/art/face.js                 desenha o rosto num canvas 512x320 (sem asset)
controlador  src/game/face.js                emoção → números (prioridade/histerese/piscar)
malha 3D     src/game/ball.js                casquete esférico + textura do canvas
diretor      src/game/player.js REACTIONS    evento do jogo → emoção
```

**Canais que o controlador entrega ao pintor** (tudo contínuo, nada de trocar imagem):

| Canal | O que faz | Velocidade |
|---|---|---|
| `blink` | 0 aberto … 1 fechado (arco de cílio em `> 0.72`) | rápida (8.2 ciclos/s de piscada) |
| `pupilX / pupilY` | olhar (mira + velocidade + queda) | muito rápida (30) |
| `browAngle` | negativo = raiva (ponta de dentro desce) … positivo = preocupação | mola `easeOutBack` 0.11 s |
| `browLift` | sobrancelha sobe/desce, em pixels do rosto | idem |
| `squashY` | acompanha a deformação do corpo (achata o rosto) | instantânea |
| `sweat / tear / sparkle` | gota, lágrima, faíscas | fade 9–16 |
| `time` | relógio do rosto (espirais do tonto, tremida do nervoso, respiração) | — |

Pontos de consistência que custaram caro e agora são regra:

1. **um pintor só** para todos os humores → mesmo centro, mesma escala, mesmo alinhamento;
2. **nada é desenhado por cima do rosto**: o brilho especular fica atrás (o bug do "algo cobre os
   olhos" era um plano aditivo de 0.5 u com `renderOrder` maior);
3. o rosto é **casquete esférico** (não plano) para acompanhar a curvatura da bola;
4. se o contexto 2D não existir ou falhar, o pintor **se desliga sozinho** (`broken`) e o jogo segue.

---

## 4. Humores e quando cada um aparece

| Humor | Cara (parâmetros) | Disparado por |
|---|---|---|
| `calm` | olho 76×66, `topClip .22`, sobrancelha neutra | repouso |
| `focused` | olho 76×62, `topClip .28`, `slant .24` | mirar/carregar, tapa, correr |
| `determined` | os dois olhos em squint `topClip .34`/`slant .36` + riscos no nariz | **carga cheia** (≥98 %), chefe |
| `happy` | olho 76×80 `botClip .2`, pupil 1.08 + faísca | moeda, manivela |
| `grin` | idem, boca mais larga + mais faíscas | **combo** de moedas |
| `smug` | `topClip .44` (pálpebra caída), olhar passeando | acertou ou matou inimigo |
| `hurt` | `> <` apertado + lágrima + boca de dor | dano |
| `shock` | olho 80×86, pupila 0.42 (miúda) | arremesso, pouso forte |
| `dizzy` | espirais girando (sentidos opostos) | atordoamento |
| `nervous` | pupila trémula (`sin(time*40)`) + gota de suor | vida ≤ 34 % |
| `wink` | olho direito fechado com cílios, esquerdo aberto | vitória/reserva |
| `dead` | X nos olhos | morte — **terminal mas não prisão**: `revive()`/qualquer outro humor limpa o X (bug corrigido) |

---

## 5. O diretor de reações (`REACTIONS` em `player.js`)

```js
react(name) // evento → expressão, tempo e PRIORIDADE
```

O `FaceController` (porte do `facialController.ts`) aplica o mesmo desenho de camadas:

- **prioridade** — impacto (1) > ação (2) > perigo (3) > base (4): pouso não derruba dano, moeda não
  derruba morte;
- **histerese + tempo mínimo** — a cara não fica piscando por um frame de física;
- **ponte de alívio** — sair de dor/pânico passa por um suspiro antes do normal;
- **camadas em velocidades diferentes** — pupila 30, sobrancelha com mola, pálpebra rápida.

Tabela atual (18 eventos):

| Evento | Cara | Pri | Duração |
|---|---|---|---|
| `coin` | happy | 3 | 0.45 s |
| `combo` | grin | 4 | 0.55 s |
| `hitEnemy` / `killEnemy` | smug | 4 / 5 | 0.40 / 0.65 s |
| `tapa` | focused | 2 | 0.22 s |
| `crank` / `crankTurn` / `crankDone` | happy / focused / grin | 4 / 2 / 5 | 0.55 / 0.25 / 0.7 s |
| `charge` / `chargeFull` | focused / determined | 2 / 3 | 0.20 / 0.30 s |
| `launch` | shock | 6 | 0.45 s |
| `land` / `landHard` | focused / shock | 1 / 2 | 0.16 / 0.18 s |
| `hurt` | hurt | 9 | 0.90 s |
| `danger` | nervous | 6 | 0.80 s |
| `dizzy` / `boss` / `dead` | dizzy / determined / dead | 8 / 5 / 99 | — |

---

## 6. Juice aplicado no rosto

- **Piscar irregular** (1.6–4.8 s, 22 % de piscada dupla) + **piscada trancada** em humores de olho
  fechado (dor, tonto, morto, piscadinha).
- **Olhos semifechados ao correndo** (`speed > 5.6` → `blink 0.30`).
- **Olhar segue o MOVIMENTO**: parado mira o alvo, correndo olha para onde vai
  (`lead = min(1, speed/8.5)`) e, caindo, olha para baixo. Ver `docs/GAME-FEEL.md`.
- **Inclinação pequena do rosto**: rola ±0.167 rad com a velocidade horizontal e faz pitch de até
  0.19 rad na queda — o rosto vira junto com o corpo em vez de ficar colado de frente.
- **Tremida da pupila** em nervoso, **espirais** em tonto, **lágrima** em dor, **gota** em nervoso,
  **faíscas** em feliz/combo.
- **Achatada** acompanha o squash do corpo (`squashShift` mexe olho e boca juntos).
- **Brilho especular** atrás do rosto (`renderOrder 18 < 19`), 0.22 u — o bug que "cobria" o olho.

---

## 7. Verificação

- `face.test.mjs` (23 checks): canvas 512×320, redesenho por chave (economia), pálpebra fechada pinta
  menos pixel que olho aberto, sobrancelha e humor mudam o desenho, **pintor sem asset** (não existe
  mais `setEyeImage`), **prioridade** (dano > alegria), volta ao normal após o tempo mínimo,
  **11 canais** presentes e finitos, **pisca sozinho** (chega a 0.99), **semicerra ao correr** (0.30),
  todos os 18 eventos de reação mapeados, casquete esférico (não plano), brilho desenha antes do rosto
  e `update` com tapa não estoura.
- Bugs antigos cobertos: `ReferenceError: radius` no modo tapa, o clarão sobre os olhos e
  `quadraticCurveTo is not a function` no teste headless.
- **Bug do olho X eterno** (`bola.test.mjs`): `dead` tinha `hold 99 s` + prioridade 1 e o `set()`
  recusava tudo enquanto `hold > 0`, então a bola renascia com X para sempre. Agora: `set()` aceita
  qualquer humor quando o atual é `dead`, `FaceController.revive()` reinicia (e pisca em 0.35 s),
  `BallView.revive()` repinta o rosto no mesmo frame, `Player.reset()` zera `exprPri` e
  `game.loadFloor()` chama `ball.revive()`.
- Suítes: **16/16 verdes** (`art level coin boss view smoke tapa layers floors mech coinrun spawn face
  feel bola` + `tapa-view`), `npm run build` ✓.
