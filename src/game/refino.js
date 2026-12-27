// INTERRUPTOR DE REFINO — dois mecanismos, um de cada vez.
//
// Este ficheiro existe para uma coisa só: poder voltar ao comportamento de
// REFERÊNCIA (o perfil Basquete como estava) mudando um número, sem git.
// Tudo aqui está a 1 = comportamento original, bit a bit.
//
// Regra: uma alteração de cada vez, medida contra a referência, e só se ficar.
export const REFINO = {
  // 1. SALTO EM RAMPA
  // 0 = o salto limita-se a pôr vy = JUMP (a subida que a bola já trazia é apagada)
  // 1 = o salto SOMA a subida que a bola já trazia (só quando o apoio está
  //     inclinado; em piso horizontal é exactamente o mesmo que 0)
  jumpKeepRise: 0,   // medido: a variante 1 dá +40% de altura em rampa (deixa de ser previsível)

  // 2. CONTROLO AÉREO
  // 1 = inverter no ar usa a mesma travagem do chão (motor invisível)
  // <1 = inverter no ar é mais fraco: corriges a trajetória, mas não freias o
  //      momento de um lado para o outro num piscar
  airReverseMul: 0.6, // medido: inverter passa de 0,18 s a 0,27 s, mantendo 77% da correção
};
