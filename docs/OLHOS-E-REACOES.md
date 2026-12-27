# Olhos, expressões e o sistema de reação (game feel / juice / taste)

A bola deixou de ter um rosto pintado no código e passou a ter uma **camada própria de olhos**,
com arte gerada + sobrancelhas animáveis desenhadas por código, e um **diretor de reações** que
decide qual cara o personagem faz em cada evento do jogo.

![humores na bola](rosto-preview.png)

> **Reescrito depois do estudo do `Solve-Me-`** (`docs/ESTUDO-SOLVE-ME.md`): a primeira versão
> trocava **13 PNGs** de expressão. Funcionava, mas cada arte tinha olho de tamanho/posição
> diferente e a sobrancelha vinha "assada" na imagem — resultado: rosto inconsistente e sem
> animação. Agora é **um rosto só**, pintado num canvas com parâmetros contínuos. As duas linhas
> acima são o mesmo rosto em 12 humores (110 px e 56 px = tamanho real no jogo).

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
corpo        art-src/bola-vermelha.png       esfera vermelha (PNG transparente)
olho base    src/assets/olho-base.png        arte gerada: esclera + íris + cílios
pintor       src/art/face.js                 desenha o rosto no canvas 512x320
controlador  src/game/face.js                emoção → parâmetros (prioridade/histerese/piscar)
malha 3D     src/game/ball.js                casquete esférico + textura do canvas
diretor      src/game/player.js REACTIONS    evento do jogo → emoção
```

**Canais contínuos do rosto** (nada de trocar imagem):

| Canal | O que faz | Velocidade |
|---|---|---|
| `lid` | abertura da pálpebra (1 → 0) | rápida (26) |
| `arc` | curvatura do olho fechado (^ feliz ↔ v dor) | rápida (20) |
| `browAngle` | −1 preocupado … +1 raiva | mola `easeOutBack` 0.11 s |
| `browLift` | sobrancelha sobe/desce | idem |
| `lookX/lookY` | olhar (mira + velocidade) | muito rápida (30) |
| `eyeScale` | arregalar (choque) | média (18) |
| `sweat / tear / sparkle / vein / spiral / xEyes / wink` | marcas | fade 9–16 |
| `squash` | acompanha a deformação do corpo | instantânea |

A pálpebra funciona por `destination-out`: fecha o olho **apagando** a arte acima da curva e
redesenhando a linha do cílio. Assim o olho que fecha é exatamente o mesmo que estava aberto —
é isso que dá consistência.

Sem PNG (teste headless, asset quebrado) o pintor desenha um olho simples; se o contexto 2D for
incompleto, ele **se desliga sozinho** com aviso — o rosto nunca derruba o jogo.

---

## 3. Humores e quando cada um aparece

| Humor | Cara | Disparado por |
|---|---|---|
| `calm` | olhos abertos, sobrancelha neutra | repouso |
| `focused` | olho apertado, sobrancelha em V | mirar/carregar, tapa, queda pesada, correr |
| `determined` | sobrancelha colada + faísca | **carga cheia** (≥98 %) |
| `happy` / `grin` | olhos fechados em ^ (grin com brilhos) | moeda, manivela / **combo** de moedas |
| `smug` | pálpebra baixa | acertou ou matou inimigo |
| `hurt` | olho apertado em v + lágrima | dano |
| `shock` | olho arregalado (escala 1.14) | arremesso, pouso forte |
| `dizzy` | espirais girando | atordoamento |
| `nervous` | sobrancelha preocupada + gota de suor | vida ≤ 34 % |
| `wink` | um olho fechado | vitória/reserva |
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

## 5. Juice aplicado no rosto

- **Pop de emoção:** micro-soco de 6 % na escala do rosto ao trocar de humor (era 26 %, exagerado).
- **Piscar irregular** (1.6–4.8 s, 22 % de piscada dupla) + **piscada trancada** em humores de olho
  fechado (feliz, dor, tonto, morto, piscadinha).
- **Olhos semifechados ao correr** (`speed > 5.6`).
- **Olhar** segue mira + velocidade; no ar acompanha a queda.
- **Tremida** em dor/nervoso; **giro** em tonto; **achatada** acompanha o squash do corpo.
- **Brilho especular** agora fica **atrás** do rosto (era o bug que "cobria" o olho esquerdo).

---

## 6. Verificação

- `face.test.mjs` (13 checks): canvas 512×320, redesenho por chave (economia), olho fechado tem menos
  pixel que aberto, sobrancelha inclinada muda o desenho, **prioridade** (dano > alegria),
  volta ao normal após o tempo mínimo, **pisca sozinho**, **semicerra ao correr**, todos os 18 eventos
  de reação mapeados, casquete esférico (não plano), brilho desenha antes do rosto e `update` com tapa
  não estoura.
- Bugs antigos cobertos: `ReferenceError: radius` no modo tapa (jogo travava) e o clarão sobre os olhos.
- Suítes: **13/13 verdes**, `npm run build` ✓.
