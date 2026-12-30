// Testes do lançamento na planilha. Uso: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { conferirDepois, conferirPlanilha, lerListaDeNotas, lerPlanilha, letraDaColuna, pedacosParaColar, separarCelulas } from "../src/planilha.js";
import { lerListaAlunos } from "../src/nota.js";
import { paraCSV, tabelaDeNotas } from "../src/relatorio.js";

const sit = (nome, nota, mais = {}) => ({ aluno: { id: nome, nome, ...(mais.chamada && { chamada: mais.chamada }) }, lida: true, final: true, provisoria: false, obs: [], r: { nota }, ...mais });
const folha = (...linhas) => ["N\tALUNO\tPROJETO\tMULTI", ...linhas].join("\n");
const conferir = (texto, situacoes, substituir) => {
  const p = lerPlanilha(texto);
  assert.equal(p.erro, undefined);
  return { p, ...conferirPlanilha(p, p.sugerida, situacoes, substituir) };
};
const estados = (r) => r.itens.map((x) => x.estado);

test("lê células com quebra de linha, aspas e linhas vazias no fim", () => {
  assert.deepEqual(separarCelulas('a\t"b ""x""\nc"\td\r\n1\t\t\n\t\t\n'), [["a", 'b "x"\nc', "d"], ["1", "", ""]]);
  assert.deepEqual(separarCelulas(""), []);
  assert.equal(letraDaColuna(3), "D");
  assert.equal(letraDaColuna(27), "AB");
});

test("acha os títulos, mesmo com linhas antes e tema do projeto em duas linhas", () => {
  const p = lerPlanilha('7º Z\t\t\t\nNº\tAluno\t"TEMA:\nÁGUA"\tMulti\n2\tANA\t1.4\t');
  assert.deepEqual([p.cabecalho, p.chamada, p.aluno, p.sugerida, p.colunas.length], [1, 0, 1, 3, 2]);
  assert.match(lerPlanilha("1\tANA\t3").erro, /ALUNO/);
  assert.match(lerPlanilha("N\tALUNO\tMULTI").erro, /títulos/);
  assert.equal(lerPlanilha("N\tALUNO\tMULTI\tMULTI\n1\tANA").sugerida, null);
});

test("não depende da ordem, nem de acento, maiúscula ou espaço", () => {
  const r = conferir(folha("9\tJOAO  DA SILVA\t1.4\t", "2\tÂNGELA REIS\t3,4\t"), [sit("Angela Reis", 1.5), sit("João da Silva", 3)]);
  assert.deepEqual(r.itens.map((x) => [x.estado, x.nota]), [["lancar", 3], ["lancar", 1.5]]);
});

test("homônimos: só com a chamada, senão bloqueia", () => {
  const texto = folha("3\tANA LIMA\t\t", "8\tANA LIMA\t\t");
  assert.deepEqual(estados(conferir(texto, [sit("Ana Lima", 1), sit("Ana Lima", 2)])), ["bloqueada", "bloqueada"]);
  assert.deepEqual(conferir(texto, [sit("Ana Lima", 1, { chamada: "8" }), sit("Ana Lima", 2, { chamada: "03" })]).itens.map((x) => x.nota), [2, 1]);
  // um só no cadastro, dois na planilha: não adivinha
  assert.deepEqual(estados(conferir(texto, [sit("Ana Lima", 1)])), ["bloqueada", "bloqueada"]);
  // dois no cadastro, um na planilha
  assert.deepEqual(estados(conferir(folha("3\tANA LIMA\t\t"), [sit("Ana Lima", 1), sit("Ana Lima", 2)])), ["bloqueada"]);
  // a mesma chamada nas duas linhas não resolve
  assert.deepEqual(estados(conferir(folha("3\tANA LIMA", "3\tANA LIMA"), [sit("Ana Lima", 1, { chamada: "3" })])), ["bloqueada", "bloqueada"]);
});

test("chamada diferente da cadastrada bloqueia", () => {
  assert.deepEqual(estados(conferir(folha("3\tANA\t\t"), [sit("Ana", 1, { chamada: "4" })])), ["bloqueada"]);
});

test("nota existente, traço, sem cartão, provisória e aluno de outra turma", () => {
  const situacoes = [sit("A", 1.5), sit("B", 2), sit("C", 3.4), { aluno: { id: "d", nome: "D" }, lida: false }, sit("E", 2, { final: false, provisoria: true }), sit("Z", 4)];
  const texto = folha("1\tA\t\t-", "2\tB\t\t1,2", "3\tC\t\t3.4", "4\tD\t\t", "5\tE\t\t", "6\tX\t\t");
  const r = conferir(texto, situacoes);
  assert.deepEqual(estados(r), ["existe", "existe", "igual", "sem-nota", "sem-nota", "fora"]);
  assert.deepEqual(r.semLinha.map((s) => s.aluno.nome), ["Z"]);
  assert.deepEqual(pedacosParaColar(r.p, 3, r.itens), []);
  assert.equal(estados(conferir(texto, situacoes, new Set([2])))[1], "substituir");
});

test("nota zero é lançada, e zero já escrito não é célula vazia", () => {
  const r = conferir(folha("1\tA\t\t", "2\tB\t\t0"), [sit("A", 0), sit("B", 2)]);
  assert.deepEqual(estados(r), ["lancar", "existe"]);
  assert.deepEqual(pedacosParaColar(r.p, 3, r.itens)[0].celulas, ["0,00"]);
});

test("os pedaços nunca passam por cima de célula escrita", () => {
  const r = conferir(folha("1\tA\t\t", "2\tF\t\t", "3\tB\t\t", "4\tC\t\t3,3", "5\tD\t\t", "6\tG\t\t", "\tMÉDIA\t\t2,5"), [sit("A", 1), sit("B", 2), sit("C", 3), sit("D", 4)]);
  assert.deepEqual(pedacosParaColar(r.p, 3, r.itens).map((x) => [x.inicio, x.celulas]), [[1, ["1,00", "", "2,00"]], [5, ["4,00"]]]);
  assert.deepEqual(pedacosParaColar(r.p, 3, r.itens, ".")[1].celulas, ["4.00"]);
});

test("conferência depois de colar", () => {
  const antes = folha("1\tA\t1,4\t", "2\tB\t2\t");
  const { p, itens } = conferir(antes, [sit("A", 3.84), sit("B", 2)]);
  const ver = (...l) => conferirDepois(p, lerPlanilha(folha(...l)), 3, itens);
  assert.deepEqual(ver("1\tA\t1,4\t3,84", "2\tB\t2\t2"), { certas: 2, erradas: [], mudaram: [] });
  assert.match(ver("1\tA\t1,4\t384", "2\tB\t2\t2").erradas[0].dica, /vírgula/);
  assert.match(ver("1\tA\t1,4\t3,8", "2\tB\t2\t2").erradas[0].dica, /arredondada/);
  assert.equal(ver("1\tA\t1,4\t", "2\tB\t2\t2").erradas.length, 1);
  assert.deepEqual(ver("1\tA\t9\t3,84", "2\tB\t2\t2").mudaram, [{ celula: "C2", antes: "1,4", depois: "9" }]);
  assert.match(ver("2\tB\t2\t2", "1\tA\t1,4\t3,84").erro, /ordem/);
});

test("lista de alunos com a chamada, que é opcional", () => {
  const r = lerListaAlunos("1; Ana Lima; 7\n2\tBeto\t12\n3 Caio\n4; Davi; 7");
  assert.deepEqual(r.alunos.slice(0, 3), [{ id: "1", nome: "Ana Lima", chamada: "7" }, { id: "2", nome: "Beto", chamada: "12" }, { id: "3", nome: "Caio" }]);
  assert.match(r.erros[0], /chamada 7/);
});

// Como o aplicativo do celular copia (vídeo de 30/12/2026): antes de cada linha, outra só com o número dela.
const doCelular = (texto, { primeiro = false, de = 1 } = {}) => texto.split("\n").flatMap((l, i) => (i || primeiro ? [String(i + de), l] : [l])).join("\n");

test("cópia do aplicativo do celular: mesmo resultado que a do computador", () => {
  const texto = folha("2\tA\t1.4\t\t0", "3\tB\t3,4\t\t0", "4\tC\t2\t3,4\t0", "5\tD\t\t\t0", "", "7\tE\t\t\t0");
  const situacoes = [sit("A", 1), sit("B", 2), sit("C", 3), sit("D", 4), sit("E", 0.5)];
  const pc = conferir(texto, situacoes);
  for (const copia of [doCelular(texto), doCelular(texto, { primeiro: true }), doCelular(texto).replaceAll("\n", "\r\n"), doCelular(texto) + "\n8\n\n9"]) {
    const r = conferir(copia, situacoes);
    assert.deepEqual(r.p, pc.p);
    assert.deepEqual(pedacosParaColar(r.p, 3, r.itens), pedacosParaColar(pc.p, 3, pc.itens));
  }
  assert.deepEqual(pedacosParaColar(pc.p, 3, pc.itens).map((x) => [pc.p.numeros[x.inicio], x.celulas]), [[2, ["1,00", "2,00"]], [5, ["4,00", "", "0,50"]]]);
  const depois = lerPlanilha(doCelular(folha("2\tA\t1.4\t1,00\t0", "3\tB\t3,4\t2,00\t0", "4\tC\t2\t3,4\t0", "5\tD\t\t4,00\t0", "", "7\tE\t\t0,50\t0")));
  assert.deepEqual(conferirDepois(pc.p, depois, 3, pc.itens), { certas: 4, erradas: [], mudaram: [] });
});

test("com os números das linhas, a célula certa não depende de copiar desde a A1", () => {
  const r = conferir(doCelular(folha("2\tA\t\t"), { de: 4 }), [sit("A", 1)]);
  assert.deepEqual(r.p.numeros, [4, 5]);
});

test("linhas escondidas separam as partes; números que não se encaixam dão erro", () => {
  const r = conferir("N\tALUNO\tP\tMULTI\n2\n1\tA\t\t\n5\n4\tB\t\t", [sit("A", 1), sit("B", 2)]);
  assert.deepEqual(pedacosParaColar(r.p, 3, r.itens).map((x) => [r.p.numeros[x.inicio], x.celulas]), [[2, ["1,00"]], [5, ["2,00"]]]);
  assert.match(lerPlanilha("N\tALUNO\tMULTI\n2\n1\tA\t\n3\n4\n2\tB\t\n5\n3\tC\t").erro, /números de linha/);
});

test("aluno sem nome no fim da lista não é confundido com número de linha", () => {
  const p = lerPlanilha(folha("1\tA\t\t", "2\t\t\t", "3\t\t\t"));
  assert.deepEqual([p.linhas.length, p.numeros], [4, [1, 2, 3, 4]]);
});

test("lista de notas do celular: ida e volta do CSV", () => {
  const turma = { nome: "7º Z; tarde" }, prova = { nome: "Prova 1", valor: 4 };
  const comTudo = (s) => ({ ...s, versao: "A", r: { nota: s.r?.nota ?? null, acertos: 1, total: 2 } });
  const situacoes = [
    comTudo(sit("Ana", 3.84, { chamada: "7" })), comTudo(sit("Beto", 0)), { aluno: { id: "c", nome: "Caio" }, lida: false },
    comTudo(sit("Davi", 2, { final: false, provisoria: true, duvidas: 1 })), comTudo(sit("Eva", 1, { obs: ["2 leituras diferentes; vale a última"] })),
  ];
  const csv = paraCSV(tabelaDeNotas(situacoes, turma, prova));
  const r = lerListaDeNotas(csv);
  assert.deepEqual([r.prova, r.turma], ["Prova 1", "7º Z; tarde"]);
  assert.deepEqual(r.situacoes.map((s) => [s.aluno.nome, s.lida, s.final, s.r.nota]), [["Ana", true, true, 3.84], ["Beto", true, true, 0], ["Caio", false, false, null], ["Davi", true, false, null], ["Eva", true, true, 1]]);
  assert.equal(r.situacoes[0].aluno.chamada, "7");
  // a conferência dá o mesmo resultado que no celular
  const texto = folha("7\tANA\t\t", "1\tBETO\t\t", "2\tCAIO\t\t", "3\tDAVI\t\t", "4\tEVA\t\t");
  const resumo = (x) => x.itens.map((i) => [i.estado, i.nota]);
  assert.deepEqual(resumo(conferir(texto, r.situacoes)), resumo(conferir(texto, situacoes)));
  assert.match(conferir(texto, r.situacoes).itens[3].motivo, /provisória/);
  assert.match(lerListaDeNotas("a;b\n1;2").erro, /não é a lista/);
  assert.match(lerListaDeNotas(csv.replace("3,84", "384")).erro, /linha 2/);
  assert.match(lerListaDeNotas(csv.replace("Beto;", ";")).erro, /linha 3/);
});
