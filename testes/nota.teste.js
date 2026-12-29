// Testes das regras da nota. Uso: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { calcularNota, nomeVersao, lerListaAlunos, leiturasDivergem, pesosIniciais } from "../src/nota.js";
import { colunasDe, duvidasDe, juntarColunas, leiturasQueValem, pendentesDe, porExtenso } from "../src/revisao.js";
import { conteudoQR, separarQR } from "../src/qr.js";
import { layoutDoModelo, layoutDoQR, layoutT001 } from "../src/modelos.js";

const { linhas } = JSON.parse(readFileSync(new URL("./layout_T001.json", import.meta.url)));
const certa = (l, k = 0) => (l.tipo === "numero" ? "007" : l.letras[(l.questao + k) % l.letras.length]);
const gabarito = (k) => Object.fromEntries(linhas.map((l) => [l.questao, certa(l, k)]));
// 7 tipos de prova: a quantidade não é fixa
const prova = { codigo: "T001", valor: 4, pesos: pesosIniciais(linhas), versoes: Array.from({ length: 7 }, (_, i) => ({ nome: nomeVersao(i), gabarito: gabarito(i) })) };
const leitura = (versao, k, mudar = {}, avisos = []) => ({ versao, respostas: { ...gabarito(k), ...mudar }, avisos });

test("os tipos de prova vão de A a Z", () => {
  assert.deepEqual([0, 3, 4, 25].map(nomeVersao), ["A", "D", "E", "Z"]);
});

test("cada tipo usa o seu gabarito, inclusive o sétimo", () => {
  for (let i = 0; i < 7; i++) assert.equal(calcularNota(leitura(nomeVersao(i), i), prova, linhas).nota, 4);
  assert.ok(calcularNota(leitura("G", 0), prova, linhas).nota < 4);
});

test("pesos: 10 x 1 + 20 x 2 = 50 pontos", () => {
  // erra a 1 (1 ponto) e a 11 (2 pontos): 47 de 50, vezes 4 = 3,76
  const r = calcularNota(leitura("A", 0, { 1: "", 11: "AB" }), prova, linhas);
  assert.deepEqual([r.pontos, r.maximo, r.acertos, r.nota], [47, 50, 28, 3.76]);
});

test("coluna vazia do tipo B não vale como zero", () => {
  const r = calcularNota(leitura("A", 0, { 29: "_07" }), prova, linhas);
  assert.equal(r.questoes[29].certo, false);
  assert.equal(r.questoes[30].certo, true);
});

test("sem certeza do tipo ou do gabarito, não há nota", () => {
  assert.match(calcularNota(leitura("", 0), prova, linhas).motivo, /em branco/);
  assert.match(calcularNota(leitura("AB", 0), prova, linhas).motivo, /mais de um/);
  assert.match(calcularNota(leitura("H", 0), prova, linhas).motivo, /não tem o tipo H/);
  const incompleta = { ...prova, versoes: [{ nome: "A", gabarito: { ...gabarito(0), 30: "" } }] };
  assert.match(calcularNota(leitura("A", 0), incompleta, linhas).motivo, /incompleto/);
  const zerada = { ...prova, pesos: {} };
  assert.equal(calcularNota(leitura("A", 0), zerada, linhas).nota, null);
});

test("aviso de leitura fica marcado para conferir", () => {
  const r = calcularNota(leitura("A", 0, {}, [{ questao: 15, motivo: "rasura" }]), prova, linhas);
  assert.deepEqual([r.nota, r.conferir], [4, ["15"]]);
});

test("lista de alunos: planilha, ponto e vírgula, homônimos e erros", () => {
  const r = lerListaAlunos("1\tAna Lima\n2; Ana Lima\n\n3 Beto  \n2;Caio\n9");
  assert.deepEqual(r.alunos, [{ id: "1", nome: "Ana Lima" }, { id: "2", nome: "Ana Lima" }, { id: "3", nome: "Beto" }]);
  assert.equal(r.erros.length, 2);
});

test("QR Code e leituras repetidas", () => {
  assert.deepEqual(separarQR("QG1|T001|90101"), { avaliacao: "T001", aluno: "90101", versoes: "ABCD", versoesNoFim: false });
  for (const versoes of ["AB", "ABCD", "ABCDEFGH", "ABCDEFGHIJKLMNOPQRSTUVWXYZ"]) {
    const qr = conteudoQR({ avaliacao: "T001", aluno: "1", versoes });
    assert.equal(separarQR(qr).versoes, versoes);
    assert.equal(qr.length, "QG1|T001|1".length);
  }
  assert.equal(separarQR(null), null);
  assert.equal(separarQR("https://exemplo"), null);
  assert.equal(leiturasDivergem([leitura("A", 0), leitura("A", 0)]), false);
  assert.equal(leiturasDivergem([leitura("A", 0), leitura("A", 0, { 3: "" })]), true);
});

test("a planta de A a D é a mesma dos cartões já impressos", () => {
  const impressa = JSON.parse(readFileSync(new URL("./layout_T001.json", import.meta.url)));
  const { altura, ...versao } = layoutT001().versao;
  assert.deepEqual({ ...layoutT001(), versao }, impressa);
});

test("de 1 a 26 tipos: todos no cartão, sem bolinhas encostadas", () => {
  for (let n = 1; n <= 26; n++) {
    const l = layoutT001("ABCDEFGHIJKLMNOPQRSTUVWXYZ".slice(0, n));
    assert.equal(l.bolinhas.filter((b) => b.questao === "versao").length, n);
    l.bolinhas.forEach((a, i) => l.bolinhas.slice(i + 1).forEach((b) => assert.ok(Math.hypot(a.u - b.u, a.v - b.v) > 5, `${n}: ${a.questao}${a.valor} e ${b.questao}${b.valor}`)));
  }
});

test("revisão: a nota usa a decisão do professor e deixa de ser provisória", () => {
  const avisos = [{ questao: 15, motivo: "rasura" }, { questao: 29, motivo: "coluna numérica vazia" }];
  const l = leitura("A", 0, { 15: "", 29: "_07" }, avisos);
  const antes = calcularNota(l, prova, linhas);
  assert.deepEqual([antes.nota, antes.conferir], [3.68, ["15", "29"]]);
  l.revisao = { 15: { valor: gabarito(0)[15] } };
  const meio = calcularNota(l, prova, linhas);
  assert.deepEqual([meio.nota, meio.conferir], [3.84, ["29"]]);
  l.revisao[29] = { valor: "_07" }; // confirmada como o leitor leu: continua errada
  const fim = calcularNota(l, prova, linhas);
  assert.deepEqual([fim.nota, fim.conferir], [3.84, []]);
  assert.equal(l.respostas[15], ""); // o que o leitor leu não muda
});

test("revisão: confirmar em branco também decide", () => {
  const l = { ...leitura("A", 0, { 3: "" }, [{ questao: 3, motivo: "marca fraca" }]), revisao: { 3: { valor: "" } } };
  assert.equal(pendentesDe(l).length, 0);
});

test("revisão: tipo de prova em branco ou duplo é dúvida, mesmo sem aviso", () => {
  assert.deepEqual(duvidasDe(leitura("A", 0)), []);
  assert.equal(duvidasDe(leitura("AB", 0))[0].motivo, "mais de uma marca");
  const l = leitura("", 0);
  assert.equal(duvidasDe(l)[0].questao, "versao");
  l.revisao = { versao: { valor: "A" } };
  assert.deepEqual([calcularNota(l, prova, linhas).nota, pendentesDe(l).length], [4, 0]);
});

test("revisão: só a última leitura de cada cartão, e nenhuma sem QR Code", () => {
  const [a, b, c, d] = ["x", "y", "x", null].map((qr) => ({ qr }));
  assert.deepEqual(new Set(leiturasQueValem([a, b, c, d])), new Set([b, c]));
  assert.ok(leiturasQueValem([a, b, c, d]).includes(c) && !leiturasQueValem([a, b, c, d]).some((l) => l === a));
});

test("revisão: colunas do tipo B", () => {
  assert.deepEqual(colunasDe("_07"), ["", "0", "7"]);
  assert.deepEqual(colunasDe("1|23|"), ["1", "*", ""]);
  assert.deepEqual(["007", "_07", ""].map((r) => juntarColunas(colunasDe(r))), ["007", "_07", ""]);
  assert.equal(porExtenso("_07", true), "?07 (centena vazia)");
  assert.equal(porExtenso("AB"), "A e B");
});

test("tipo de prova no final, com 30 e 40 questões: tudo separado e dentro do cartão", () => {
  for (const codigo of ["T001", "T040"]) {
    for (let n = 1; n <= 26; n++) {
      const versoes = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".slice(0, n);
      const l = layoutDoModelo(codigo, { versoes, versoesNoFim: true });
      const tipos = l.bolinhas.filter((b) => b.questao === "versao");
      assert.equal(tipos.length, n);
      assert.ok(tipos.every((b) => l.bolinhas.filter((x) => x.coluna).every((x) => b.v > x.v)));
      assert.ok(l.versao.v + l.versao.altura <= 124 && l.versao.u + l.versao.largura <= 176);
      l.bolinhas.forEach((a, i) => l.bolinhas.slice(i + 1).forEach((b) => assert.ok(Math.hypot(a.u - b.u, a.v - b.v) > 5)));
      const qr = conteudoQR({ avaliacao: codigo, aluno: "90301", versoes, versoesNoFim: true });
      assert.equal(qr.length, 14);
      assert.equal(layoutDoQR(qr), l);
    }
  }
});
