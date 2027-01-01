// Os códigos curtos que o programa cria para provas e alunos e que vão no QR Code.
// Sem vogais (para não formar palavras) nem 0 e 1 (parecidos com O e I).
const LETRAS = "BCDFGHJKLMNPQRSTVWXYZ";
export const SIMBOLOS = LETRAS + "23456789";

const sortear = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;

/** Completa "inicio" até o tamanho com letras e números sorteados, fora dos já usados (Set). Sempre começa com letra. */
export function sortearCodigo(inicio, tamanho, usados, sorteio = sortear) {
  for (;;) {
    let codigo = inicio || LETRAS[sorteio(LETRAS.length)];
    while (codigo.length < tamanho) codigo += SIMBOLOS[sorteio(SIMBOLOS.length)];
    if (!usados.has(codigo)) return codigo;
  }
}
