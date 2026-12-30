// Testes do arquivo que leva as leituras do celular ao computador. Uso: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { lerEnvio, montarEnvio, posicaoPorHora, separarChegada } from "../src/envio.js";

const ler = (min, mudar = {}) => ({
  id: min, quando: `2026-12-30T12:${String(min).padStart(2, "0")}:00.000Z`, origem: "Câmera", ms: 90, qr: "QGd|3001|90401", versao: "A",
  respostas: { 1: "C", 29: "007" }, avisos: [{ questao: 1, motivo: "marca fraca" }], bolinhas: [{ questao: 1, valor: "C", u: 1, v: 2, du: 0, dv: 0, rel: 0.5 }],
  pxmm: 5, margem: 6, cartao: "AAAA", nome: "BBB=", ...mudar,
});

test("vai e volta sem perder nada, a não ser o número do aparelho", () => {
  const l = ler(1, { revisao: { 1: { valor: "E", quando: "2026-12-30T13:00:00Z" } } });
  const { id, ...resto } = l;
  assert.deepEqual(lerEnvio(montarEnvio([l])).leituras, [resto]);
});

test("arquivo errado, cortado ou com leitura estragada não entra", () => {
  const bom = montarEnvio([ler(1), ler(2)]);
  for (const t of ["", "ID;Aluno;Nota", "{}", "[]", "null", bom.slice(0, -20)]) assert.match(lerEnvio(t).erro, /não é o das leituras/);
  for (const mudar of [{ ms: "<b>" }, { cartao: "" }, { quando: "ontem" }, { respostas: { 1: 3 } }, { revisao: { 1: null } }]) {
    assert.match(lerEnvio(montarEnvio([ler(1), ler(2, mudar)])).erro, /^1 de 2/);
  }
});

test("o mesmo arquivo de novo não repete leituras nem troca a revisão daqui", () => {
  const revisao = { 1: { valor: "E" } }, daqui = [ler(1, { revisao: { 1: { valor: "C" } } }), ler(2)];
  const r = separarChegada(daqui, [ler(1, { revisao }), ler(2, { revisao }), ler(3), ler(3)]);
  assert.deepEqual(r.novas.map((l) => l.id), [3]);
  assert.deepEqual(r.revisoes, [{ leitura: daqui[1], revisao }]);
});

test("a leitura entra na ordem em que foi feita", () => {
  const lista = [ler(1), ler(5)];
  assert.deepEqual([0, 1, 3, 9].map((m) => posicaoPorHora(lista, ler(m))), [0, 1, 1, 2]);
});
