# Relatório: estudando o `bounce-game.zip` e melhorando o nosso BOUNCE

**Data:** 26/12/2026 · **Branch:** `arena/b0226969-jogo-2d`
**Base de referência:** commit `588f57b` (zip extraído em `/tmp/ref`, só leitura)

---

## 1. Resumo em 5 linhas

O zip é uma versão **irmã** do mesmo jogo (mesmo nome, mesma proposta), escrita em 4 arquivos
(3.331 linhas: `game.js` 2.199, `art.js` 682, `level.js` 336, `core.js` 114). A nossa arte e o
nosso parallax estão bem à frente; a deles ganha em **leitura de combate** e **ritmo de mãos**:
telegrafia dos inimigos, estado de projétil com quiques, manivela de segurar, hitstop e previsão de
mira. Este documento lista o que foi lido, o que foi **portado com ajuste**, o que foi **melhorado
de propósito** e o que **não copiamos** (e por quê). Tudo que está descrito como adotado já está no
código, com testes.

---

## 2. Como foi estudado

1. `git fetch` → o zip virou o commit `588f57b`; extraído para `/tmp/ref` (fora do repo).
2. Leitura de `src/README.md` (a própria doc de arquitetura deles), depois dos pontos quentes:
   `stepPlayer`, `stepEntities`, `stepBoss`, `doSlap`, `updateAimDots`, `level.js` (geração).
3. Cada constante numérica foi anotada (gravidade, velocidades, durações, dano, HP) e convertida
   para a nossa escala de unidades (≈1 unidade ≈ 1 tile nosso).
4. Nada foi copiado "no atacado": cada mecânica foi reescrita no nosso modelo (nosso player tem
   `charge/launchT/tapa`, nossa geração de nível tem `solids/cranks/hazards`) e coberta por teste.

---

## 3. Arquitetura deles x a nossa (contexto)

| | Referência (`/tmp/ref`) | Nosso jogo |
|---|---|---|
| Módulos | 4 arquivos, tudo em `game.js` (2.199 l.) | `src/game/*` (player, enemies, game, levelview…) + `src/art`, `src/core` |
| Render | `three.webgpu.js`, plano por camada | `three/webgpu` + fallback WebGL2, `NearestFilter` |
| Física | passo fixo 120 Hz | passo fixo no `update` + `dt` congelado por hitstop |
| Terreno | geometria mesclada com UV de atlas | `terrainCanvas()` com grade por bioma |
| Arte | atlas/atlas de decoração gerados por canvas | PNGs gerados + recorte em camadas (`imagelayers.js`) |
| Parallax | 5–6 camadas, fatores 0.18→0.78 | 6 camadas, 0.16 → **1.43** (frente passando na frente), zoom por camada, sway, blur de profundidade |

**Conclusão da comparação:** eles têm um jogo mais "afiado" no toque; nós temos um jogo mais
"bonito" e com mais sistemas (cartas de upgrade, relíquias, biomas, adaptação de qualidade).
O ganho real de estudar o zip foi **tirar o atrito entre a intenção do jogador e o que acontece na
tela**.

---

## 4. Números extraídos da referência (para comparação)

| Sistema | Referência | Nosso (antes) | Nosso (agora) |
|---|---|---|---|
| Gravidade | 2150 | 44 u/s² | 44 (×0.92 em voo de projétil) |
| Pulo | −790 | 14.4 | 14.4 |
| Apex hang | ×0.55 com `|vy| < 85` | — | **×0.62 com `|vy| < 3.2`** |
| Fast fall | — | — | **×1.35 segurando para baixo** |
| Soltar subindo | ×2.25 | ×0.02^dt (nossa altura variável) | igual (só não vale em arremesso) |
| Andar / correr | 268 / 355 | 7.6 fixo | 7.6 |
| Coyote / buffer | 0.11 / 0.13 | 0.1 / 0.12 | igual |
| Arremesso | 590+440·carga, dano 1+bonus, 1.7 s, quique parede ×0.68 (2×), teto ×0.5, chão −prevVy·0.45 se `prevVy>390`, hop −250 | 16+18·carga, sem quique, sem timeout | **12+12·carga, dano 2 (+1 com carga ≥98 %), 2.2 s, teto ×0.45, chão ×0.5, 2 quiques, hop 6.4** |
| Tapa | snap 15°, cd 0.75 s | 0.26 s / cd 0.42 / arco 2.25 ±68° | igual **+ redireciona a bola no ar** |
| Bloco vivo | patrulha → tele 0.38 → dash 330 px/s 0.4 s → volta 0.8 | patrulha linear | **patrulha → wind 0.42 (treme+faísca+som) → dash 8.6 u/s 0.34 s → recover 0.75** |
| Morcego | persegue a ≤250 px, 62 px/s | figura-8 preguiçosa | **+ perseguição com passo limitado (2.7–3.5 u/s) em 6.5 u** |
| Chefe | teleJump 0.55 → pulo → 2 ondas ±55 | fases com tele | igual (já tínhamos) |
| Hitstop | 0.045–0.07 | — | **0.05 geral / 0.06 acerto forte / 0.035 leve** |
| Poço | −1 coração + volta ao `lastSafe` | −1 coração + `respawn` | igual (já tínhamos) |

---

## 5. O que foi adotado (e como ficou melhor)

### 5.1 Estado de projétil de verdade (`player.js`)
Antes, "arremessar" era só um empurrão que morria em 0.34 s. Agora existe um **estado `thrown`**
com ciclo de vida próprio: timeout 2.2 s, quique no teto (×0.45), quique no chão (×0.5) até
**2 vezes**, quique na parede (×0.82, conta como impacto) e `endThrow()` que devolve o controle com
um pulinho (`vy ≈ 6.4`) e 0.2 s de recarga.

**Melhoria nossa:** separamos `thrown` (estado) de `launchT` (timer de "acabei de sair"), coisa que
a referência mistura. Assim o tapa pode **redirecionar a bola em pleno voo** (`sp = max(14, speed)`
na direção da mira) sem reiniciar o arco, e a vida útil do arremesso não depende de um timer curto.

### 5.2 Bug real encontrado pelo teste (o achado mais importante)
Nosso pulo tinha "altura variável" (`vy *= 0.02^dt` ao soltar o botão) aplicada **em qualquer
subida** — inclusive na bola arremessada. Resultado: o arremesso subia dois frames e caía, e o
teste novo acusou `quicou: false | apex 12.8` com a bola parando no ar. Corrigido com
`&& !this.thrown`. No caminho, o atrito de ar (`0.001^dt·…`) também matava a inércia horizontal
(20 → 1.5 u/s em 0.4 s). Agora, em voo, o único freio é `0.55^dt` (drag leve) e o esterço fica
bloqueado — a bola **é** projétil até pousar.

### 5.3 Apex hang + fast fall
`|vy| < 3.2` no topo do pulo → gravidade ×0.62 (aquele "flutuar" de Mario); segurar para baixo
no ar → ×1.35. Barato, e muda tudo na sensação de alcance.

### 5.4 Manivela de segurar (`player.js` + `levelview.js`)
A deles enche um progresso enquanto se segura; a nossa era toque único. Agora, perto (<2.53 u) de
uma manivela inativa, segurar `↑`/interagir enche `c.progress` 0→1 em **0.8 s** com `crankClick` a
cada 25 %, faíscas e dica mostrando a **%**; soltar decai ×1.8. O visual acompanha
(`progress * 3π`, 6.5 de lerp contra 3.5 parado).

**Correção que isso obrigou:** `↑` perto de manivela não pode pular junto. Criamos o gate
`crankGrab` no bloco de pulo — foi exatamente o que fez o `level.test.mjs` voltar a passar (o bot
travava no andar 4 tentando girar a manivela e pulando em vez disso).

### 5.5 Hitstop
`hitstop(t)` congela o `update` com `dt ×0.08`. Dispara em acerto forte (`impact > 12`), em
`onEnemyHit` (0.06 no arremesso, 0.035 no resto) e nos quiques da bola. É o "peso" que faltava:
sem ele, bater num bloco vivo parecia passar direto.

### 5.6 Bloco vivo com telegrafia (`enemies.js`)
Máquina de estados `patrol → wind (0.42 s, tremendo + faíscas + som) → dash (8.6 u/s, 0.34 s) →
recover (0.75 s) → patrol`, ativada a <8.5 u e só se o jogador estiver na altura dele. Atordoado,
volta a patrulhar. O `levelview.js` pinta por estado: `wind` = brasa pulsante + tremida,
`dash` = brilho.

**Por que melhora o jogo:** a referência avisa 0.38 s; 0.42 s + tremida + cor + som dá três canais de
aviso em vez de um, e o `recover` de 0.75 s é a janela de contra-ataque (é ali que o jogador aprende
a punir).

### 5.7 Previsão de mira com 12 pontos (`game.js`)
`buildAimDots` + `updateAimDots`: 12 esferas aditivas que integram a **mesma** conta do arremesso
(gravidade `44×0.92`), acendendo mais forte perto da ponta. Antes o jogador mirava no escuro.

### 5.8 Vigia de qualidade adaptativo
EMA do `dt` > 26 ms por 2.5 s → derruba `pixelRatio` → casca oleosa → `lowFx`. A referência não tem
isso; é a garantia de "60 fps" em máquina fraca (e é fácil de desligar).

### 5.9 Performance de arte (`imagelayers.js`)
`col()` agora copia **linha por linha** (`drawImage` por faixa) em vez de pixel por pixel:
**~150 mil chamadas de `drawImage` a menos por bloco de recorte**. Ganho direto no boot.

### 5.10 Bug das moedas: "empurradas" em vez de recolhidas (achado no playtest)
O jogador reclamou, com razão, que a moeda não era recolhida — ela saía empurrada. Diagnóstico
no `Player.update`: o imã puxava a moeda a **8 u/s**, mas a corrida é **7,6 u/s** — a velocidade de
fechamento era praticamente zero, então a moeda acompanhava a bola de lado para sempre. Pior: a
checagem de coleta usava o `d2` **calculado antes do puxão** (distância velha), então a moeda que
acabava de chegar só era testada no frame seguinte — quando a bola já tinha passado. E como o puxão
escrevia direto em `c.x/c.y`, a moeda ficava deslocada do arco do nível para sempre.

Repro (`/tmp/t/coinrun.test.mjs`, 12 moedas, corrida reta): **0/12 recolhidas e 11 moedas
arrastadas** (desvio até 2,31 u). Correção:

- **trava de perseguição**: ao entrar no raio do imã, a moeda "trava" e voa para a bola a
  `13 + velocidade × 1.2` u/s — sempre mais rápido que o jogador, inclusive no arremesso;
- **raio de coleta** medido do centro da bola com folga (`r + 0.5`) e distância **recalculada
  depois** do passo;
- **origem preservada**: guarda `hx/hy`; se não der tempo (jogador morreu, teleportou ou fugiu),
  a moeda solta e **volta sozinha** ao lugar de origem a 9 u/s — nada de moeda no vazio;
- `magnet = 0` continua funcionando (coleta por contato).

Depois: **12/12 recolhidas, 0 deslocadas**, moedas fora de alcance não se mexem, e a bola
arremessada a 24 u/s não deixa nenhuma moeda fora do lugar.

---

## 6. O que melhoramos de propósito (inovar, não copiar)

1. **Carga cheia vale mais:** dano 3 (em vez de 2) com carga ≥98 % — recompensa o risco de ficar
   parado carregando, coisa que a referência dava como bônus genérico.
2. **Tapa como controle aéreo total:** além do snap de direção, no chão dá `vx += lado·4.4` e no ar
   virou mini-dash; **em voo redireciona a bola**. É o "duplo salto" disfarçado que o nosso jogo
   precisava para o parkour.
3. **Física de projétil com inércia preservada** (ver 5.2): a referência deixa o arremesso
   desacelerar no ar; nós deixamos a bola voar.
4. **Três canais de telegrafia** no bloco vivo (tempo + visual + som) e janela de punição explícita.
5. **Adaptação de qualidade em runtime** + `lowFx` (a referência assume máquina boa).
6. **Custo de arte por faixa** em vez de pixel, para o recorte de camadas não pesar no boot.
7. **Testes de mecânica** (`mech.test.mjs`), que a referência não tem: foi o teste que achou os dois
   bugs de física da bola.

---

## 7. O que **não** copiamos

| Da referência | Por quê |
|---|---|
| Rebuild de texturas WebGPU por bioma | tem bugs próprios de ciclo de vida; nosso cache por bioma já funciona |
| Canvas de terreno gigante (~19 MB/andar) | eles mesmos abandonaram; nosso `terrainCanvas` por plataforma é melhor |
| Terreno como geometria mesclada com UV de atlas | nossa grade de cor por bioma/sat/contraste dá o look que queremos |
| Fatores de parallax 0.18→0.78 | os nossos (0.16→**1.43**, frente passando na frente) vendem mais profundidade |
| Pulo com ×2.25 ao soltar | já temos altura variável; misturar as duas ficaria imprevisível |
| `endThrow` com hop de −250 px | convertido para o nosso equivalente (`vy 6.4`), não literal |

---

## 8. Verificação

`node --check` limpo, `npm run build` → **✓ built in ~0.4 s**.

Suítes (`/tmp/t/*.test.mjs`), todas verdes:

```
art      ARTE OK            level  NÍVEIS OK (andar 4 completo, 4 manivelas)
coin     moedas 1/42        boss   derrotado, explosão: true
view     VIEW OK            smoke  pós-lançamento ok
tapa     TAPA OK            layers CAMADAS OK
floors   ANDARES OK         mech   MECÂNICAS OK
coinrun  MOEDAS OK          spawn  SPAWN OK (24 seeds)
```

`mech.test.mjs` (novo), saída literal:

```
manivela: meio-termo não completa: true | completou em 0.80s | progresso 1.00
manivela: progresso 1.00 → 0.40 (volta ao soltar)
arremesso: dano com carga cheia = 3 | quiques: 2 ground,ground | apex 9.3 | inércia no quique 29%
bloco vivo: wind → dash → recover → patrol → wind → dash → recover → patrol | vx final 1.02
MECÂNICAS OK
```

O que cada caso garante: (1) segurar meio segundo **não** completa a manivela, 0.8 s sim;
(2) soltar faz o progresso voltar (1.00 → 0.40 em 0.4 s); (3) carga cheia = 3 de dano, o arremesso
quica **duas vezes** no chão e chega ao apex 9.3 u; (4) o bloco vivo percorre os quatro estados na
ordem certa e volta a patrulhar.

---

## 9. Próximos passos sugeridos

1. **Barra de telegrafia** no bloco vivo (0→1 em 0.42 s) desenhada no `levelview`, para o aviso ficar
   legível mesmo com a câmera longe.
2. **Onda de choque do chefe** com `hitstop` no impacto (o som/partícula já existem).
3. **Dash do bloco respeitando paredes**: hoje ele pode encostar e ficar tremendo no `recover`.
4. **Teste de regressão de build** no CI (`npm run build` + as 10 suítes) para não voltarmos a
   quebrar a manivela sem perceber.
