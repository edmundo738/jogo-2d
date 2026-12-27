# Olhos, expressões e o sistema de reação (game feel / juice / taste)

A bola deixou de ter um rosto pintado no código e passou a ter uma **camada própria de olhos**,
com arte gerada + sobrancelhas animáveis desenhadas por código, e um **diretor de reações** que
decide qual cara o personagem faz em cada evento do jogo.

![expressões na bola](olhos-preview.png)

---

## 1. Padrões lidos nas folhas de referência (anime/manga)

As três folhas que você mandou (freepik a cores, estudo a lápis de "olhos furiosos/debochados"
e a folha de variações) mostram que o rosto não muda por detalhe: muda por **quatro eixos**.
Isso virou a gramática do nosso sistema:

| Eixo | Neutro | Para baixo/no centro | Para cima/fora |
|---|---|---|---|
| **Sobrancelha** | reta, leve arco | ponta de dentro desce → **raiva / foco** | ponta de dentro sobe → **preocupação / tristeza** |
| **Pálpebra superior** | aberta | baixa e reta → **smug / cansaço**; em V → **dor** | arco ^ → **feliz**; altíssima → **surpresa** |
| **Pupila / íris** | normal | mínima → **choque**; espiral → **tonto**; X → **morto** | grande + brilho → **curiosidade / energia** |
| **Marcas** | — | — | gota de suor (**nervoso**), faísca (**determinação**), brilho (**combo**) |

Três regras que vieram das folhas e foram seguidas à risca:

1. **Traço com peso:** a sobrancelha é grossa na ponta de dentro e fina na de fora (tufo). Isso é
   o que faz ler "manga" em 40 px de tela — por isso o `tapered()` desenha polígono com curva, não
   `stroke` de espessura fixa.
2. **Sobrancelha manda mais que o olho:** dá para trocar a emoção inteira só inclinando ela. Por
   isso ela é **código** (animável) e o olho é **arte** (bonito).
3. **Nada de simetria perfeita na emoção forte:** em `smug`, `wink` e `dead` as duas sobrancelhas
   têm inclinações diferentes — é o que a folha 2 mostra e é o que evita cara de "emoji".

---

## 2. Arquitetura das camadas

```
corpo        art-src/bola-vermelha.png        (esfera vermelha, PNG transparente)
olhos        5 PNGs gerados + recorte         src/assets/olho-{base,feliz,dor,tonto,choque}.png
expressões   src/art/eyeart.js                compõe 13 caras (arte + sobrancelha/pálpebra/gota/X)
rosto 3D     src/game/ball.js                 troca textura, pisca, "pula", treme, gira
diretor      src/game/player.js  REACTIONS    evento → cara, com prioridade e duração
juice        src/game/game.js                 hitstop, shake, squash, floater, combo
```

O jogo **nunca quebra** se a arte faltar: `makeEyeSet()` (pixel art procedural, em `sprites.js`)
cobre as mesmas 13 expressões e é usado quando o carregamento falha ou quando `Image` não existe
(é o caso dos testes headless). O teste `eyes.test.mjs` garante paridade entre os dois conjuntos.

---

## 3. Catálogo das 13 expressões e quando cada uma aparece

| Expressão | Cara | Disparada por |
|---|---|---|
| `normal` | olhos abertos, sobrancelha tranquila | repouso |
| `blink` | pálpebra fechada (também cai por cima de outras caras) | timer de 2.2–5.6 s |
| `focus` | olho apertado, sobrancelha em V | mirar/carregar arremesso, tapa, queda pesada |
| `determined` | sobrancelha colada + faísca | **carga cheia** (≥98 %) |
| `happy` | arcos ^ ^ | moeda, manivela, pulo duplo |
| `grin` | arcos + brilhos | **combo de moedas** (3 em 1.2 s), manivela concluída |
| `smug` | pálpebra baixa | acertou inimigo / matou |
| `hurt` | olho apertado + lágrima | dano |
| `shock` | olho enorme, pupila mínima | arremesso (lançamento), pouso forte |
| `dizzy` | espirais girando | atordoamento / queda em poço (reserva) |
| `nervous` | sobrancelha preocupada + gota de suor | vida ≤ 34 % |
| `wink` | olho direito fechado | reserva / vitória |
| `dead` | X nos olhos | morte |

---

## 4. O diretor de reações (`REACTIONS` em `player.js`)

```js
react(name) // evento → expressão, tempo e PRIORIDADE
```

- **Prioridade** impede que uma reação pequena corte uma grande: pouso (1) não derruba dano (9);
  arremesso (6) não derruba morte (99).
- **Anti-repetição:** a mesma reação não re-dispara em sequência imediata (senão parece bug e não
  emoção) — fica um cooldown de 80 % da duração.
- **Decaimento:** quando o `exprT` acaba, o `update` volta para a expressão de estado
  (dor > foco > velocidade alta > normal).

Tabela atual (18 eventos):

| Evento | Cara | Pri | Duração |
|---|---|---|---|
| `coin` | happy | 3 | 0.45 s |
| `combo` | grin | 4 | 0.55 s |
| `hitEnemy` / `killEnemy` | smug | 4 / 5 | 0.40 / 0.65 s |
| `tapa` | focus | 2 | 0.22 s |
| `crank` / `crankTurn` / `crankDone` | happy / determined / grin | 4 / 2 / 5 | 0.55 / 0.25 / 0.7 s |
| `charge` / `chargeFull` | focus / determined | 2 / 3 | 0.20 / 0.30 s |
| `launch` | shock | 6 | 0.45 s |
| `land` / `landHard` | focus / shock | 1 / 2 | 0.16 / 0.18 s |
| `hurt` | hurt | 9 | 0.90 s |
| `danger` | nervous | 6 | 0.80 s |
| `dizzy` / `boss` / `dead` | dizzy / determined / dead | 8 / 5 / 99 | — |

---

## 5. Juice aplicado na camada de olhos (`ball.js`)

- **Pop de expressão:** ao trocar de cara, o olho dá um "soco" de escala (26 %) que cai em ~0.24 s.
  Reações fortes (choque, dor, morte) batem mais forte que as fracas.
- **Piscar universal:** a pálpebra desce por cima de **qualquer** expressão (escala Y com curva
  seno), e a arte base também troca de frame — pisca até com raiva.
- **Olhar:** o sprite inteiro desliza seguindo mira + velocidade (±0.13 u), então a bola "olha"
  para onde vai e para onde mira.
- **Tremida** em `hurt`/`nervous`, **giro** em `dizzy`, **achatada** em `smug`.
- **Rosto nunca fica escondido:** durante a invulnerabilidade a bola pisca inteira, e a camada de
  olhos acompanha.

---

## 6. Verificação

- `eyes.test.mjs`: 13 expressões na arte e no fallback, mesmo canvas 320×200, todas as reações
  apontando para expressão válida, prioridade (dano > pouso), anti-repetição e `BallView` aceitando
  o conjunto (incluindo nome inválido caindo em `normal`).
- Bug antigo encontrado no caminho: o modo tapa estourava `ReferenceError: radius is not defined`
  em `ball.js` (variável fora de escopo) — o arremesso de arco travava o jogo. Corrigido para
  `this.radius` e coberto por `tapa-view.test.mjs`.
- Suítes: **13/13 verdes**, `npm run build` ✓, PNGs dos olhos empacotados no `dist`.
