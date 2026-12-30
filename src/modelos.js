// Os modelos de cartão, cada um com quantos tipos de prova for preciso, de A a Z.
import { blocos, calcularLayout } from "./layout.js";
import { separarQR, VERSOES_PADRAO } from "./qr.js";

const QUESTOES = {
  T001: blocos(["CE", 10], ["ABCD", 14], ["ABCDE", 4], ["numero", 2]),
  T040: blocos(["CE", 10], ["ABCD", 28], ["numero", 2]), // prova multidisciplinar de 40 questões
};
// O código da avaliação vai no QR Code e diz também qual é o modelo, para o celular saber
// onde procurar as bolinhas sem ter a prova cadastrada:
//   "T001" e "T040"   o próprio modelo (cartões de teste)
//   "3001" a "3099"   provas de 30 questões; "4001" a "4099", de 40 questões
// Um código diferente desses usa o T001.
const POR_TAMANHO = { 30: "T001", 40: "T040" };
export const TAMANHOS = Object.keys(POR_TAMANHO).map(Number);
export function modeloDe(codigo) {
  if (Object.hasOwn(QUESTOES, codigo)) return codigo;
  const m = String(codigo).match(/^(\d\d)\d\d$/);
  return POR_TAMANHO[m?.[1]] ?? "T001";
}

/** O próximo código de prova com esse número de questões, depois de todos os usados. Null se acabaram. */
export function proximoCodigo(tamanho, usados) {
  const numeros = usados.filter((c) => /^\d{4}$/.test(c) && c.startsWith(String(tamanho))).map((c) => Number(c.slice(2)));
  const n = Math.max(0, ...numeros) + 1;
  return n > 99 ? null : `${tamanho}${String(n).padStart(2, "0")}`;
}

const prontas = new Map();

/** Planta de um modelo. versoesNoFim: "Tipo de prova" depois das questões do tipo B. */
export function layoutDoModelo(codigo, { versoes = VERSOES_PADRAO, versoesNoFim = false } = {}) {
  codigo = modeloDe(codigo);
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
