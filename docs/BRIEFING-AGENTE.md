# BRIEFING PARA OUTRO AGENTE — caçar bugs neste jogo

Documento para colar/entregar a outro agente. Tudo aqui foi verificado no
repositório; o que é opinião está marcado.

---

## 1. O que é isto

Jogo de plataformas 2D com **uma bola vermelha** que rola, salta e bate.
Sem biblioteca de física: motor próprio.

| peça | ficheiro | o que faz |
|---|---|---|
| física da bola | `src/game/ballbody.js` | `BallBody.step(dt, {solids, gravity})`: gravidade → resolução círculo-vs-retângulo/polígono (3 iterações) → contacto (impulso normal `jn = -(1+e)vn`, atrito `jt = -slip/3` com limite de Coulomb, giro acoplado) |
| geometria | `src/game/physics.js` | `makeSolid`, `collide` (AABB com sub-passos), `makeRamp` (triângulo com `points`, `slope`, `entry`) |
| movimento do jogador | `src/game/player.js` | aceleração/travagem por perfil, salto (`JUMP 14.4`), duplo salto, parede, rampa, quiques, pancada |
| temperamentos 1..5 | `src/game/feel-profile.js` | Tênis, Basquete, Borracha, Praia, Pinball. `DEFAULT_FEEL = 1` é Tênis, mas o jogo arranca no 2 (Basquete) |
| refino (2 números) | `src/game/refino.js` | `jumpKeepRise` (0 = referência) e `airReverseMul` (1 = referência) |
| nível | `src/game/levelgen.js` | `generateFloor(3)` → 253,4 u, 47 sólidos, 91 moedas, 8 inimigos, 2 perigos, 5 móveis, 9 caixotes, 3 manivelas |
| bancada de testes | `src/game/testbench.js` | percurso de 11 secções na tecla **B** |
| desenho | `src/game/levelview.js`, `src/ui/ui.js` | three.js (WebGPU) + canvas 2D para texturas/UI |

Stack: Vite + three.js 0.188. Sem TypeScript. Módulos ES.

## 2. O mapa do nível (para localizar bugs)

- **`docs/nivel-faixas.png`** — o andar 3 inteiro em 4 faixas com zoom, etiquetas
  (`S` perigos, `E` inimigos, `K` manivelas, `M` plataformas móveis, `c` caixotes)
  e **a largura de cada vão medida**.
- **`docs/nivel-panorama.png`** — a mesma coisa numa tira contínua (leitura rápida).
- **`docs/nivel-mapa.md`** — todas as entidades com coordenadas exactas
  (sólidos, perigos, inimigos, manivelas, móveis, caixotes, 91 moedas).

Regenerar: `node tools/panorama.mjs` (usa `generateFloor(3)` real; não há
coordenadas escritas à mão).

Como ler as coordenadas: 1 u ≈ 1 bloco; y cresce para cima; morte em y < −14;
a bola tem raio 0,42 u e velocidade máxima 7,6 u/s; o salto normal sobe ~2,7 u e
alcança ~6,2 u na horizontal (com o salto segurado).

## 3. Comandos

```bash
npm install
npm run dev      # http://localhost:5173  B = bancada, T = telemetria, 1..5 = perfis
npm run build
node tools/panorama.mjs
```

Testes (Node puro, sem browser; não importar `three/webgpu`):

```bash
for f in art level coin boss view smoke tapa layers floors mech coinrun spawn \
         face feel bola fisica pancada parede motor movimento rampas refino; do
  node /tmp/t/$f.test.mjs || echo "FALHOU: $f"
done
node /tmp/t/tapa-view.test.mjs
```

Estado no último commit: **22/22 suítes verdes**, build ✓ 368 ms.

## 4. Medições que já existem (não repetir)

| grandeza | valor medido |
|---|---|
| aceleração a descer rampa 20° | 10,03 u/s² (teoria `5/7·g·senθ` = 10,75) |
| salto no plano | sobe 2,70 u · alcança 6,20 u |
| salto a sair de rampa 20° | sobe 2,70 u · alcança 6,84 u |
| inversão no ar | 0,27 s até vx = 0 (era 0,18 s antes do refino) |
| consistência 30/60/120 fps | 26,95 / 27,14 / 26,96 u/s |

## 5. Bugs/problemas conhecidos (abertos)

1. **Rampas não podem sobrepor-se a outro sólido** — o centro da bola entra no
   triângulo e o motor tem de a expulsar. O gerador ainda não cria rampas.
2. **Sem atrito estático** — numa rampa a bola rola sempre para baixo, nunca fica
   parada. Rampas de 5° são "escorregas".
3. **Ondulação em rampa** — ~0,39 u/s de velocidade por quadro ao subir.
   Medida, não corrigida (aparentemente invisível a 60 fps).
4. **Plataformas móveis** — os 5 móveis (`M1..M5`, ver mapa) não têm teste de
   percurso fiável: o bot automático não sabe esperar pela fase do móvel e conta
   como queda.
5. **Bancada sem conteúdo de jogo** — não tem moedas a valer nem inimigos.
6. **Correspondência de perfil por provar** — o "Momentum" aprovado num
   protótipo anterior não está neste repositório; o perfil 2 (Basquete) é a
   referência provisória, travada em `refino.test.mjs`.

## 6. O que ainda não foi validado por um humano

- Sensação a jogar as rampas (a bancada existe para isso, tecla **B**).
- Se os vãos do andar 3 são todos atravessáveis com o salto de 6,2 u
  (as larguras estão na folha; ainda não houve uma passagem completa a jogar).
- Se algum caixote/manivela fica inalcançável depois de certo movimento.

## 7. Regras do projecto (importantes para não estragar o que existe)

- Uma alteração de cada vez; medir antes e depois; reverter se não melhorar.
- Não usar `sed -i` com regex complexo (usar `python3` ou patch).
- Não usar playwright/dev server para verificar visuais: gerar **PNG com
  `@napi-rs/canvas`** e olhar para ele.
- Nos testes, não importar `three/webgpu`; há um stub em `/tmp/t/stub.mjs`.
- A bola é **uma só**, vermelha; a malha dos olhos não gira.
- O Momentum domina: rampas não podem dar velocidade de graça; a mola é a única
  fonte legítima de energia extra.
