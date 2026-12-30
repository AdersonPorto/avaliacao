// Os modelos de cartão, cada um com quantos tipos de prova for preciso, de A a Z.
import { blocos, calcularLayout } from "./layout.js";
import { SIMBOLOS, sortearCodigo } from "./sorteio.js";
import { separarQR, VERSOES_PADRAO } from "./qr.js";

const QUESTOES = {
  T001: blocos(["CE", 10], ["ABCD", 14], ["ABCDE", 4], ["numero", 2]),
  T040: blocos(["CE", 10], ["ABCD", 28], ["numero", 2]), // prova multidisciplinar de 40 questões
};
// O código da avaliação vai no QR Code e diz também qual é o modelo, para o celular saber
// onde procurar as bolinhas sem ter a prova cadastrada:
//   "T001" e "T040"   o próprio modelo (cartões de teste)
//   "P" ou "Q" e três sorteados   provas de 30 ("P7KD") e de 40 questões ("QM4X")
//   "30xx" e "40xx"   o mesmo, nas provas criadas em 30/12/2026
// Um código diferente desses usa o T001.
const POR_TAMANHO = { 30: { modelo: "T001", inicial: "P" }, 40: { modelo: "T040", inicial: "Q" } };
export const TAMANHOS = Object.keys(POR_TAMANHO).map(Number);
const FORMATO_CODIGO = new RegExp(`^([PQ])[${SIMBOLOS}]{3}$`);
export function modeloDe(codigo) {
  if (Object.hasOwn(QUESTOES, codigo)) return codigo;
  const inicial = String(codigo).match(FORMATO_CODIGO)?.[1], antigo = String(codigo).match(/^(\d\d)\d\d$/)?.[1];
  return (Object.values(POR_TAMANHO).find((t) => t.inicial === inicial) ?? POR_TAMANHO[antigo])?.modelo ?? "T001";
}

/** Um código para uma prova nova. É sorteado, e não contado, para dois computadores não darem o mesmo a provas diferentes. */
export const novoCodigo = (tamanho, usados, sorteio) => sortearCodigo(POR_TAMANHO[tamanho].inicial, 4, new Set(usados), sorteio);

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
