// O texto do QR Code: "QG?|avaliação|aluno". Só identificadores, sem nome, nota ou gabarito.
//
// O terceiro caractere diz qual é o desenho do cartão, para o leitor saber onde
// procurar as bolinhas:
//   "1"        os primeiros cartões, com os tipos de prova de A a D
//   "A" a "Z"  o último tipo de prova impresso no cartão ("H": de A a H)
// Continua com o mesmo tamanho de antes: um texto maior deixaria o QR Code mais
// fino e difícil de ler. Um desenho novo do cartão (o campo "Tipo de prova" em
// outro lugar, por exemplo) pode usar outros caracteres, como as minúsculas.

export const LETRAS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export const VERSOES_PADRAO = "ABCD";

export function conteudoQR({ avaliacao, aluno, versoes = VERSOES_PADRAO }) {
  if (!versoes || !LETRAS.startsWith(versoes)) throw new Error(`Tipos de prova "${versoes}": use as letras em ordem, a partir do A.`);
  return `QG${versoes === VERSOES_PADRAO ? "1" : versoes.at(-1)}|${avaliacao}|${aluno}`;
}

/** Devolve { avaliacao, aluno, versoes }, ou null se o QR Code não for de um cartão nosso. */
export function separarQR(qr) {
  const m = (qr ?? "").match(/^QG([1A-Z])\|([^|]+)\|([^|]+)$/);
  if (!m) return null;
  return { avaliacao: m[2], aluno: m[3], versoes: m[1] === "1" ? VERSOES_PADRAO : LETRAS.slice(0, LETRAS.indexOf(m[1]) + 1) };
}
