// Testes dos relatórios da turma. Uso: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { maisMarcadas, numeroCurto, paraCSV, resultadoPorQuestao, situacaoDaTurma, tabelaDeNotas } from "../src/relatorio.js";
import { questoesDe } from "../src/modelos.js";
import { provaFicticia } from "../src/exemplo.js";

const linhas = questoesDe("T001");
const prova = provaFicticia(linhas, "T001", 3);
const turma = { nome: "7º Z", alunos: ["1", "2", "3", "4", "5"].map((id) => ({ id, nome: `Aluno ${id}` })) };
const ler = (aluno, versao, mudar = {}, avisos = []) => ({
  qr: `QG1|T001|${aluno}`, versao, avisos,
  respostas: { ...prova.versoes.find((v) => v.nome === versao)?.gabarito, ...mudar },
});
const outra = (versao, q, k = 1) => {
  const { letras } = linhas.find((l) => l.questao === q);
  return letras[(letras.indexOf(prova.versoes.find((v) => v.nome === versao).gabarito[q]) + k) % letras.length];
};
const contas = (q) => [q.certos, q.erros, q.brancos, q.conferir, q.validos];
const situar = (leituras) => situacaoDaTurma(turma, prova, leituras, linhas);

test("acertos, erros, brancos e dúvidas de cada questão", () => {
  const s = situar([
    ler("1", "A"), ler("2", "A", { 11: outra("A", 11) }), ler("3", "B", { 11: "" }),
    ler("4", "B", { 11: "AB", 12: "" }, [{ questao: 12, motivo: "marca fraca" }]),
  ]);
  const r = resultadoPorQuestao(s, linhas);
  assert.deepEqual([r.cartoes, r.tipos, r.fora], [4, ["A", "B"], []]);
  const de = (n) => r.questoes.find((q) => q.questao === n);
  assert.deepEqual(contas(de(11)), [1, 2, 1, 0, 4]);
  assert.deepEqual(contas(de(12)), [3, 0, 0, 1, 3]); // a dúvida fica fora dos válidos
  // as alternativas ficam separadas por tipo de prova
  assert.deepEqual(de(11).porTipo.map((t) => [t.tipo, t.validos]), [["A", 2], ["B", 2]]);
  assert.deepEqual([...de(11).porTipo[1].respostas], [["", 1], ["*", 1]]);
  for (const q of r.questoes) assert.equal(q.validos + q.conferir, 4);
});

test("só um tipo de prova", () => {
  const r = resultadoPorQuestao(situar([ler("1", "A"), ler("2", "B", { 1: "" })]), linhas, "B");
  assert.deepEqual([r.cartoes, r.tipos], [1, ["A", "B"]]);
  assert.deepEqual(contas(r.questoes[0]), [0, 0, 1, 0, 1]);
});

test("vale a última leitura, com a revisão do professor", () => {
  const nova = ler("1", "A", { 11: "" }, [{ questao: 11, motivo: "marca fraca" }]);
  nova.revisao = { 11: { valor: prova.versoes[0].gabarito[11] } };
  const s = situar([ler("1", "A", { 11: "" }), nova]);
  const r = resultadoPorQuestao(s, linhas);
  assert.deepEqual(contas(r.questoes[10]), [1, 0, 0, 0, 1]);
  assert.equal(s[0].final, true);
});

test("sem tipo de prova certo, o cartão fica fora, com o motivo", () => {
  const s = situar([ler("1", "", {}), ler("2", "Z"), ler("3", "A", {}, [{ questao: "versao", motivo: "marca fraca" }]), ler("4", "A")]);
  const r = resultadoPorQuestao(s, linhas);
  assert.equal(r.cartoes, 1);
  assert.deepEqual(r.fora.map((f) => f.motivo), ["tipo de prova em branco", "a prova não tem o tipo Z", "tipo de prova a conferir"]);
});

test("leituras de outra prova ou de outra turma não entram", () => {
  const r = resultadoPorQuestao(situar([{ ...ler("1", "A"), qr: "QG1|T040|1" }, ler("99", "A"), { ...ler("2", "A"), qr: null }]), linhas);
  assert.equal(r.cartoes, 0);
});

test("mais marcadas: empate, e nada quando só há brancos", () => {
  assert.deepEqual(maisMarcadas({ respostas: new Map([["C", 2], ["A", 2], ["", 9], ["*", 5], ["B", 1]]) }), ["A", "C"]);
  assert.deepEqual(maisMarcadas({ respostas: new Map([["", 3]]) }), []);
});

test("número curto do tipo B", () => {
  assert.deepEqual(["007", "_07", "1|23|7"].map(numeroCurto), ["007", "?07", "1?7"]);
});

test("lista de notas: a provisória não vai para a coluna da nota", () => {
  const s = situar([ler("1", "A"), ler("2", "A", { 11: "" }, [{ questao: 11, motivo: "marca fraca" }]), ler("3", "")]);
  const t = tabelaDeNotas(s, turma, prova);
  const nota = t[0].indexOf("Nota"), situacao = t[0].indexOf("Situação");
  assert.ok(t.every((l) => l.length === t[0].length));
  assert.deepEqual(t.slice(1).map((l) => l[nota]), [4, "", "", "", ""]);
  assert.match(t[2][situacao], /provisória 3,84: falta revisar 1 dúvida$/);
  assert.equal(t[3][situacao], "tipo de prova em branco");
  assert.equal(t[4][situacao], "sem cartão lido");
});

test("CSV: vírgula decimal, aspas e texto que parece fórmula", () => {
  assert.equal(paraCSV([["a", 1.5], ['x;"y"', "=1+1"]]), '\uFEFFa;1,5\r\n"x;""y""";\'=1+1\r\n');
});
