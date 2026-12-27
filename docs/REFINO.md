# REFINO — salto em rampa e controlo aéreo

Fase de refinamento. **Nenhuma funcionalidade nova.** Duas investigações, uma
alteração aprovada, uma rejeitada com números. Tudo reversível por um número em
`src/game/refino.js`.

---

## 1. Salto na saída da rampa — a premissa estava errada

O relatório anterior dizia: *salto no plano 5,71 u · salto na rampa 4,54 u*.
**Essa comparação estava mal feita.** Duas causas somadas:

1. **O botão do salto não estava a ser segurado.** No quadro do `pressed.jump`,
   `down.jump` ainda era falso, portanto o *corte de salto* (`vy *= 0.02^dt`)
   disparava imediatamente: 14,4 → 13,49 u/s em pleno arranque.
2. **A rampa de teste continuava a subir 12 u.** A bola saltava, voava e caía
   **na própria rampa**, mais acima. O "alcance" medido era a distância até um
   ponto mais alto da mesma inclinação — não um salto no vazio.

Com o salto segurado e uma rampa curta (5 u, 20°, que a bola limpa):

| Caso | velocidade à saída | vy do salto | sobe | voa | alcance |
|---|---|---|---|---|---|
| **rampa 20°** | 7,80 u/s (vx 7,33 · vy tangencial 2,67) | 13,77 | **2,70 u** | 0,88 s | **6,84 u** |
| **plano** | 7,56 u/s | 13,76 | 2,70 u | 0,80 s | 6,20 u |

**Conclusão: a rampa já dá 10 % mais alcance e a mesma altura.** O embalo não
está a ser desperdiçado — está a ser convertido em tempo de voo (a bola parte de
1,59 u acima do chão para onde vai cair). A altura do salto é **idêntica** à do
plano (2,70 u), o que mantém a previsibilidade que o level design usa.

### A variante testada e rejeitada

`REFINO.jumpKeepRise = 1` soma ao salto a subida que a bola já trazia
(`vy = JUMP + max(0, vy_tangencial)`; zero em piso horizontal, zero a descer):

| | altura do salto | alcance |
|---|---|---|
| referência (`0`) | 2,70 u | 6,84 u |
| variante (`1`) | **3,77 u (+40 %)** | 7,73 u (+13 %) |

Rejeitada. Não é "conservar o que já se tinha": é **aumentar o poder do salto
consoante a inclinação**, o que (a) torna a altura do salto dependente do sítio,
(b) permite limpar obstáculos calibrados para 2,7 u, (c) contradiz "não aumentes
a força do salto". O mecanismo fica no código, desligado, para decisão futura.

## 2. Controlo aéreo — alteração aprovada (uma variável)

Medido antes: puxar para trás no ar invertia **+7,60 → −0,00 u/s em 0,18 s** e
chegava a **−5 u/s em 0,28 s** — dentro de um único salto. É o "motor invisível".

Alteração: `REFINO.airReverseMul = 0.6` — **só** a aceleração que empurra
*contra* o movimento no ar é reduzida para 60 %; acelerar a favor, acelerar no
chão e travar por largar a tecla ficam exactamente iguais.

| medida | referência (1.0) | novo (0.6) | 0.35 (testado, não escolhido) |
|---|---|---|---|
| tempo até vx = 0 | 0,18 s | **0,27 s** | 0,43 s |
| tempo até vx = −5 | 0,28 s | **0,37 s** | 0,53 s |
| correção do salto a partir dos 0,20 s (voo de 6,20 u) | encurta para −0,44 u | **encurta para 0,77 u** | 2,92 u |
| capacidade de correção preservada | 100 % | **77 %** | 34 % |

Escolhido **0.6**: o "motor" perde 60 % do efeito imediato, mas continuas a poder
encurtar um salto de 6,2 u para menos de 1 u e inverter se insistires. A 0.35 o
salto passa a ter menos de metade da correção — isso já é rigidez.

**Nada disto é mágico:** em piso horizontal `jumpKeepRise = 0` é literalmente o
mesmo código de antes e `airReverseMul = 1` repõe o comportamento original.

## 3. Ficheiros

| ficheiro | o que mudou |
|---|---|
| `src/game/refino.js` (**novo**) | dois números: `jumpKeepRise`, `airReverseMul`. 1 = referência |
| `src/game/player.js` | 2 pontos: salto lê a inclinação do apoio e pode somar a subida; aceleração contrária no ar multiplicada |
| `/tmp/t/refino.test.mjs` (**novo**) | 15 asserções: trava a referência e verifica a alteração |
| `/tmp/t/salto2.mjs`, `/tmp/t/ar2.mjs` | as duas medições desta fase (reproduzíveis) |

## 4. Como voltar à referência

```js
// src/game/refino.js
jumpKeepRise: 0,      // já está 0
airReverseMul: 1,     // <- volta ao controlo aéreo original
```

## 5. Como testar

```bash
npm run dev              # B = bancada · T = indicadores · 1..5 = perfis
node /tmp/t/refino.test.mjs    # 15 asserções
node /tmp/t/rampas.test.mjs    # 23 asserções (física das rampas)
```

No jogo, para sentir a mudança de controlo aéreo: corre, salta e, a meio do voo,
puxa para trás — a bola deve **resistir** um instante (0,27 s) antes de inverter.
Para o salto em rampa: sobe a rampa da secção 2 e salta no fim do bico.

## 6. Encontrado por arrasto (não corrigido, como pediste)

- **Ondulação na rampa**: ~0,39 u/s por quadro (0,0055 de velocidade) —
  invisível a 60 fps, não tocada.
- **`DEFAULT_FEEL = 1` é "Tênis"**, mas o jogo arranca no perfil 2 ("Basquete").
  Ou seja: o "padrão" não é uma constante, é o índice guardado. Fica registado
  porque afecta a pergunta "qual é a referência?".

## 7. A correspondência com o Momentum — continua por provar

Não posso declarar que o perfil 2 (Basquete) é o "Momentum" aprovado no
protótipo anterior: esse protótipo não está neste repositório. O que fiz foi
**congelar** o perfil 2 com números (topo 7,56 u/s · salto 2,70 u · correção
no ar 77 % · travagem do perfil) e travar isso em teste. Se o teu Momentum tinha
outros valores, comparam-se estes seis números e ajusta-se o perfil — sem tocar
na física das rampas.
