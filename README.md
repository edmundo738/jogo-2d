# ARANHA-9 · fugitivo do ninho

Um jogo de **puzzle-platformer 2.5D** com um mini robô de oito pernas, IK de aranha,
puzzles de física e muita dopamina: estrelas, combos, hit-stop, screen shake, slow-mo,
poeira, partículas e som 100% procedural.

> **2.5D**: o mundo é 3D de verdade (luzes, sombras, profundidade, bloom), mas toda a arte
> é 2D desenhada em canvas em tempo de execução. Nenhuma imagem ou áudio externo.

## Rodando o jogo

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # build de produção em dist/
npm run preview  # serve o build
npm test         # física, IK, níveis e alcançabilidade
node test/headless.mjs  # smoke test do jogo inteiro (jsdom + stub de WebGL)
```

Abra no navegador (desktop ou mobile — o jogo detecta touch e mostra controles na tela).

## Controles

| Ação | Teclado | Touch |
| --- | --- | --- |
| Andar | `A` `D` / setas | ◀ ▶ |
| Pular / salto duplo | `ESPAÇO` (2× no ar) | SALTAR |
| Wall jump | pular encostado na parede | idem |
| Reiniciar nível | `R` | — |
| Mutar | `M` | — |
| Pausa | `ESC` / `P` | ❚❚ |

## A aranha mecânica

O corpo é um sprite 2D com squash & stretch; as **8 patas são IK de dois ossos** resolvido
a cada frame em 2D (`src/game/ik.js`) e desenhado como meshes 3D — então elas recebem luz e
sombra reais.

- **Gait alternado**: as pernas andam em dois grupos, então nunca levantam todas juntas.
- **Auto-plantio**: cada pé procura a superfície mais próxima (chão, parede ou teto) e só
  dá o passo quando a distância até o repouso passa do limiar.
- **Clamp de alcance**: alvo e arco do passo são limitados ao alcance da perna, então a
  perna nunca "desconecta" nem estica de forma impossível.
- **Tuck no salto**: ao pular os pés se recolhem; ao pousar a mola de squash entra.

## Sistemas de game feel (`src/game/feel.js`)

hit-stop · slow-mo · trauma-based camera shake · FOV kick · flash de tela · aberração
cromática · squash & stretch com mola · buffers de input (coyote time, jump buffer,
variável jump height) · poeira de pouso · faíscas · popups 3D de texto · contagem animada
de pontos · música que fica tensa quando um caçador te vê.

## Mecânicas e perigos

- **Cristais** — velocidade de coleta, combo crescente (o pitch do som sobe com o combo).
- **Discos** — colecionáveis raros (slow-mo + flash ao pegar).
- **Grades** — abrem com botões temporizados, placas de pressão (com caixa em cima) ou chaves.
- **Caixas** — empurráveis (ande contra elas), dão peso para placas e servem de cobertura.
- **Espinhos / ácido / espuma** — perigos letais, alguns com janela de tempo (jatos de espuma).
- **Caçadores** — drones com linha de visão: esconda-se atrás das caixas ou **pule na
  cabeça deles para atordoar**.
- **Primaveras** — impulso alto com cooldown.
- **Checkpoints** — bandeiras que registram o respawn.

## Níveis

1. **BOOT SEQUENCE** — andar, pular, salto duplo, primeiro ácido e espinhos.
2. **COOLANT FLOOD** — jatos de espuma temporizados + poço de manutenção para escalar.
3. **LOCKSMITH** — placas, caixas, botão temporizado e três grades.
4. **THE HUNTER** — drones, cobertura e rotas verticais.
5. **THE NEST** — tudo junto, com chave e torre final.

Cada nível tem um **validador de alcançabilidade** (`test/reach2.mjs`) que simula o
física real do jogo a partir de cada plataforma e prova que a saída, os cristais, os
discos e as chaves são alcançáveis. Se um nível ficar impossível, o `npm test` falha.

## Estrutura

```
src/
  game/       lógica pura (física, IK, níveis, entidades, feel) — testável sem browser
  render/     camada visual (sprites canvas, tiles 3D, jogador, partículas, backdrop)
  engine/     three.js: renderer, bloom, grader, câmera
  audio/      síntese WebAudio (SFX + música)
  ui/         HUD, menus e input (teclado + touch)
test/
  run.mjs     física, IK, integridade dos níveis (78 asserções)
  reach2.mjs  prova de alcançabilidade por simulação
  headless.mjs  sobe o jogo real em jsdom com stub de WebGL (44 asserções)
  preview.mjs   renderiza uma cena com SVGRenderer + resvg (inspeção visual)
```
