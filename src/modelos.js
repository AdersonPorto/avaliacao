// Os modelos de cartão, cada um com quantos tipos de prova for preciso, de A a Z.
import { blocos, calcularLayout } from "./layout.js";
import { separarQR, VERSOES_PADRAO } from "./qr.js";

// pelo código da avaliação, que vai no QR Code; um código que não está aqui usa o T001
const QUESTOES = {
  T001: blocos(["CE", 10], ["ABCD", 14], ["ABCDE", 4], ["numero", 2]),
  T040: blocos(["CE", 10], ["ABCD", 28], ["numero", 2]), // prova multidisciplinar de 40 questões
};
const prontas = new Map();

/** Planta de um modelo. versoesNoFim: "Tipo de prova" depois das questões do tipo B. */
export function layoutDoModelo(codigo, { versoes = VERSOES_PADRAO, versoesNoFim = false } = {}) {
  if (!Object.hasOwn(QUESTOES, codigo)) codigo = "T001";
  const chave = `${codigo}|${versoes}|${versoesNoFim}`;
  if (!prontas.has(chave)) prontas.set(chave, calcularLayout({ codigo, versoes, versoesNoFim, questoes: QUESTOES[codigo] }));
  return prontas.get(chave);
}

export const layoutT001 = (versoes) => layoutDoModelo("T001", { versoes });

/** Questões da prova que tem este código. */
export const questoesDe = (codigo) => layoutDoModelo(codigo).linhas;
export const CODIGOS = Object.keys(QUESTOES);

/** Planta do cartão que tem este QR Code (a comum, se o QR Code não for nosso). */
export function layoutDoQR(qr) {
  const q = separarQR(qr);
  return q ? layoutDoModelo(q.avaliacao, q) : layoutT001();
}
