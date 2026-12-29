// O texto do QR Code: "QG?|avaliação|aluno". Só identificadores, sem nome, nota ou gabarito.
//
// O terceiro caractere diz qual é o desenho do cartão, para o leitor saber onde
// procurar as bolinhas:
//   "1"        os primeiros cartões, com os tipos de prova de A a D
//   "A" a "Z"  o último tipo de prova impresso no cartão ("H": de A a H)
//   "a" a "z"  o mesmo, com o campo "Tipo de prova" no final, depois do tipo B
// O texto tem sempre o mesmo tamanho: um maior deixaria o QR Code mais fino e
// difícil de ler.

export const LETRAS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export const VERSOES_PADRAO = "ABCD";

export function conteudoQR({ avaliacao, aluno, versoes = VERSOES_PADRAO, versoesNoFim = false }) {
  if (!versoes || !LETRAS.startsWith(versoes)) throw new Error(`Tipos de prova "${versoes}": use as letras em ordem, a partir do A.`);
  const ultima = versoes.at(-1);
  return `QG${versoesNoFim ? ultima.toLowerCase() : versoes === VERSOES_PADRAO ? "1" : ultima}|${avaliacao}|${aluno}`;
}

/** Devolve { avaliacao, aluno, versoes, versoesNoFim }, ou null se o QR Code não for de um cartão nosso. */
export function separarQR(qr) {
  const m = (qr ?? "").match(/^QG([1A-Za-z])\|([^|]+)\|([^|]+)$/);
  if (!m) return null;
  const ultima = m[1].toUpperCase();
  return {
    avaliacao: m[2], aluno: m[3], versoesNoFim: /[a-z]/.test(m[1]),
    versoes: ultima === "1" ? VERSOES_PADRAO : LETRAS.slice(0, LETRAS.indexOf(ultima) + 1),
  };
}
