# RAMPAS E MOMENTUM — o que foi construído, medido e o que falta

Documento de trabalho da fase "física de rampas". Nada aqui é uma promessa: os
números saíram de `rampas.test.mjs` a correr no motor real (`BallBody`).

---

## 0. Estado do repositório

- Branch de sessão: `arena/b0226969-jogo-2d` (todas as alterações desta fase vão
  para aqui, em commits separados; o histórico anterior está intacto).
- Stack, descoberta no código (não assumida): **Vite + Three.js 0.188 (WebGPU)**,
  canvas 2D para a UI e para a arte em textura, física **própria** em
  `src/game/ballbody.js` (não há motor de física de terceiros).
- Não existia nenhuma rampa, superfície inclinada ou mola física antes desta fase.

## 1. Auditoria (o que já existia)

| Peça | Onde | Estado |
|---|---|---|
| Movimento da bola | `player.js` (`update`) | funcional. `ACCEL_GROUND 78`, `ACCEL_AIR 52`, `SPEED 7.6`, `JUMP 14.4`, `GRAV 44`, `MAX_FALL 33`, coyote 0.12 s, buffer 0.14 s |
| Colisão | `ballbody.js` (`step`/`resolve`/`contact`) | **já unificada** nesta sessão: sub-passos, impulso normal `jn = -(1+e)vn`, atrito `jt = -slip/3` com limite `μ·jn`, giro acoplado, repouso |
| Materiais | `ballbody.js` `MATERIAL` | metal `e .80 μ .16`, terra `e .55 μ .34`, caixote `e .56 μ .44`, mola `e 1.35 μ .18` |
| Sensações (perfis) | `feel-profile.js` | 5 perfis, teclas 1..5; `Basquete` é o padrão |
| Rosto | `face.js` + `art/face.js` | esconde ao rolar (rotação **e** tempo), volta suave, pisca ao reaparecer |
| Molas | `player.js` (`superBounceT`) | só o "quique ganho" ao apertar salto; **não havia placa de mola** |
| Rampas | — | **não existiam** |
| Níveis | `levelgen.js` | só retângulos (`makeSolid` = AABB) |
| Testes | `/tmp/t/*.test.mjs` (21 suítes) | verdes antes e depois desta fase |

Conclusão da auditoria: o que faltava era **geometria que não fosse retângulo** e
a integração dela com o movimento do jogador. Não era preciso reescrever a física.

## 2. O que foi construído

### 2.1 Geometria (`physics.js` + `ballbody.js`)

- `makeRamp(x, y, w, h, dir, opts)` → um **triângulo** (`points`) com `ramp`,
  `slope` (rad) e `entry` (o bico por onde a bola entra).
  `dir = 1` sobe para a direita, `dir = -1` sobe para a esquerda.
- `circleVsPoly()` — círculo contra polígono convexo: a normal sai do **ponto
  mais próximo** (aresta → normal da face; vértice → diagonal), com `up` (dá para
  pousar) e `inside` (centro dentro do sólido).
- O `resolve()` usa `points` quando o sólido os tem; o resto continua AABB.

### 2.2 As leis que fazem uma rampa "funcionar"

1. **Rampa virada para cima é CHÃO** (`from = 'ground'`), não parede. É o que
   permite pousar, saltar e dormir numa inclinação de 45°.
2. **Repouso por componente normal**: no chão anula-se `v·n` (não `vy`). Antes,
   `vy = 0` matava a velocidade ao longo da inclinação.
3. **Dormir só em piso horizontal** (`|ny| > 0.985`): numa rampa quem manda é a
   gravidade.
4. **Auxílio de entrada**: o bico da rampa (vértice finito) não dá ricochete —
   usa a normal da rampa e `e = 0`. Sem isto a bola era catapultada (medido:
   `vy 2.6` e `onGround` falso em toda a subida).
5. **No jogador**: sem input numa rampa **não há travagem**, só uma resistência de
   rolamento (`×0.5^(dt·0.25)`). As reações de piso plano (quique natural,
   mini-quiques, absorver) só correm com `|ny| > 0.96` — senão o impulso da
   inclinação era lido como "aterragem" e a bola voava.
6. **Mola = lançador limitado**: a placa arma, dispara uma vez e recarrega quando
   a bola se afasta 1.6 u. A saída é `min(30, 16 + 0.55·v_impacto)`. Sem o limite
   superior a bola subia sem fim (medido: 17.47 u numa queda de 6 u).

## 3. Medições (motor real, dt = 1/60)

| Grandeza | Medido | Referência | Veredicto |
|---|---|---|---|
| Aceleração a descer 20° | **10.03 u/s²** | `5/7·g·senθ = 10.75` | ✅ 93 % |
| Subida a 14 u/s numa rampa de 20° | sobe **1.37 u** | energia permite **1.59 u** | ✅ 86 % |
| Descer 2.4 u e sair no plano | **10.07 u/s** | ideal **12.28 u/s** | ✅ 82 % (perdas de rolamento) |
| Transição plano → rampa | maior passo **0.145 u**, penetração **0.000 u** | sem teletransporte | ✅ |
| Cair a 46 u/s sobre rampa | **não atravessa** | — | ✅ |
| Aterragem em rampa de 22° | fica em contacto, sem disparo (`v máx 19.3`) | — | ✅ |
| Consistência 30 / 60 / 120 fps | 26.95 / 27.14 / 26.96 u/s | desvio **0.7 %** | ✅ |
| Momentum no plano | **7.6 u/s** em 0.18 s; salto **2.30 u** | inalterado | ✅ |
| Salto a sair de uma rampa | `vx 7.22 → 7.60` (4 quadros) | impulso guardado | ✅ |
| Mola (queda de 6 u) | sobe a **≈9.8 u** e não mais | limitado | ✅ |

Aproximações assumidas (documentadas, não escondidas):

- a bola é um **círculo** e os sólidos são **retângulos ou triângulos** — não há
  malhas arbitrárias nem rampas curvas;
- o atrito usa `jt = -slip/3` com limite de Coulomb, o que dá uma esfera a rolar
  próxima de `5/7·g·senθ` mas não exatamente a lei analítica;
- **não há atrito estático**: numa rampa a bola nunca "fica parada", rola sempre
  para baixo (é uma escolha: bola é bola);
- a mola injeta energia de propósito (`e > 1` limitado); é o único sítio do motor
  onde a energia pode subir.

## 4. A bancada (tecla **B** no jogo)

`src/game/testbench.js` — 162 u de percurso, 11 secções:

1. reta de 40 u (acelerar e travar a olho, com marcas de 8 em 8 u);
2. rampa de subida 15°;
3. plataforma alta (topo da rampa);
4. rampa de descida 15°;
5. reta curta;
6. rampa 20° + salto para plataforma mais alta (vão de 4 u);
7. vão / plataforma alta;
8. descida + **placa de mola** que atira para o alto;
9. plataforma alta onde a mola tem de chegar;
10. **aterragem inclinada** (rampa 19°);
11. obstáculos que obrigam a medir o pulo.

Tecla **T**: indicadores de física (velocidade, estado, inclinação, superfície em
contacto e o último baque `impacto → velocidade de saída`).

## 5. Como testar

```bash
npm install           # se ainda não houver node_modules
npm run dev           # http://localhost:5173
npm run build         # produção (verde)

# física medida (sem browser):
node /tmp/t/rampas.test.mjs     # 24 asserções desta fase
node /tmp/t/motor.test.mjs      # 20 asserções do motor base
node /tmp/t/movimento.test.mjs  # 18 asserções do rosto/perfis
# bateria completa: art level coin boss view smoke tapa layers floors mech
#                   coinrun spawn face feel bola fisica pancada parede motor
#                   movimento rampas
```

No jogo: **B** entra/sai da bancada, **T** liga os indicadores, **1..5** trocam a
sensação da bola.

## 6. Problemas conhecidos / limites

1. **Rampas não devem sobrepor-se a outro sólido.** Se um chão continuar por
   baixo da rampa, o centro da bola cai *dentro* do triângulo e o motor tem de a
   expulsar (a correção está limitada a 1.2 raios, mas o resultado é feio). O
   gerador de níveis ainda não cria rampas; quando criar, tem de as encaixar
   como a bancada faz (chão acaba onde a rampa começa).
2. **Só rampas retas.** Sem curvas suaves (concavidade) nem rampas de vários
   segmentos — para isso seria preciso cadeia de polígonos com normais
   interpoladas.
3. **Atrito estático inexistente** (ver acima). Numa rampa muito suave (5°) a
   bola ainda rola devagar em vez de ficar parada.
4. **A arte da rampa é simples**: cunha pintada com a cor do bioma (sem bevel
   fino nem sombra própria). Lê-se bem a 1366×768, mas não é o acabamento final.
5. **O bot do teste de níveis é burro** com plataformas móveis: em vez de esperar
   pela fase do móvel, agora conta o bloqueio como queda e tenta outra vez (até
   10). Não é física — é o robô a jogar mal.
6. **A bancada não tem moedas a valer nem inimigos**: é um laboratório, não uma
   fase do jogo.
7. **Não integrei as rampas no gerador de níveis** — de propósito: primeiro
   provar a física e a jogabilidade, só depois semear rampas nos andares.

## 7. Próximo passo recomendado (com base no que foi medido)

1. **Semear rampas no gerador** (`levelgen.js`) usando a regra de encaixe da
   bancada (chão e rampa encostados, nunca sobrepostos) e voltar a correr
   `level.test.mjs` para garantir que os andares continuam atravessáveis.
2. **Rampas curvas** (3–5 segmentos com normais interpoladas) só se, depois de
   jogar a bancada, a falta delas se notar — é o ponto onde o custo sobe.
3. **Atrito estático** (uma linha: se `|v·t| < 0.6` e `μ > tanθ`, fixar a bola)
   para permitir rampas muito suaves onde se possa parar.
