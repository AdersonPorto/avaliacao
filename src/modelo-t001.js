// O modelo de cartão T001 (30 questões), com quantos tipos de prova for preciso, de A a Z.
import { blocos, calcularLayout } from "./layout.js";
import { separarQR, VERSOES_PADRAO } from "./qr.js";

const prontas = new Map();

/** Planta do cartão T001 com estes tipos de prova. */
export function layoutT001(versoes = VERSOES_PADRAO) {
  if (!prontas.has(versoes)) {
    prontas.set(versoes, calcularLayout({ codigo: "T001", versoes, questoes: blocos(["CE", 10], ["ABCD", 14], ["ABCDE", 4], ["numero", 2]) }));
  }
  return prontas.get(versoes);
}

/** Planta do cartão que tem este QR Code (a comum, se o QR Code não for nosso). */
export const layoutDoQR = (qr) => layoutT001(separarQR(qr)?.versoes);
