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
npm test         # física, IK, níveis, puzzles e um bot jogando do início ao fim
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

- **Quadril unificado**: IK e render usam a mesma altura de quadril (`IK.hipHeight`), então
  as patas dobram em vez de ficarem sempre esticadas no limite.
- **Gait de aranha**: no máximo **metade** das pernas fica no ar por vez; as pernas que mais
  se deslocaram do repouso são as primeiras a dar o passo, e a perna espelhada do mesmo
  grupo espera a vez. Em corrida dá para ver 2 patas no ar e 6 no chão.
- **Auto-plantio**: cada pé procura a superfície mais próxima (chão, parede ou teto) e só
  dá o passo quando a distância até o repouso passa do limiar.
- **Clamp de alcance**: quando um pé sai do alcance ele volta para o **chão** dentro do
  círculo da perna (não para um ponto no ar), então o apoio nunca parece flutuando.
  Garantia testada: nenhuma perna passa de 1.0x o comprimento (sem hiperextensão).
- **Tuck no salto**: no ar as patas se recolhem sob o chassi em direção ao corpo; ao pousar
  a mola de squash entra.

### Regra de dano (por que o jogo é justo)

Espinho não é parede: o corpo pode encostar na coluna dele enquanto ainda está no chão.
Por isso o espinho só fere quando o corpo está **sobre** a coluna e **não está subindo**
de um pulo — qualquer pulo iniciado antes da faixa passa. Caiu em cima do espinho, morreu.
Ácido e espuma preenchem a célula inteira e usam teste de penetração.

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
  run.mjs     física, IK, integridade dos níveis (83 asserções)
  reach2.mjs  prova de alcançabilidade por simulação
  headless.mjs  sobe o jogo real em jsdom com stub de WebGL (35 asserções)
  puzzles.mjs   resolução dos puzzles de cada nível com um agente (20 asserções)
  gameplay.mjs  bot jogando: atravessa o ácido, sobe a escada, coleta gemas (9 asserções)
  preview.mjs   renderiza uma cena com SVGRenderer + resvg (inspeção visual)
```
