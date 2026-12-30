// Testes da lista de alunos e do ID criado pelo programa. Uso: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { chamadaRepetida, juntarAlunos, lerNomes, novoId } from "../src/alunos.js";
import { impedimentos } from "../src/cartoes.js";

test("ID: cabe no cartão, começa com letra e não se repete", () => {
  const usados = new Set();
  for (let i = 0; i < 3000; i++) usados.add(novoId(usados));
  assert.equal(usados.size, 3000);
  for (const id of usados) assert.match(id, /^[B-DF-HJ-NP-TV-Z][B-DF-HJ-NP-TV-Z2-9]{4}$/);
  assert.deepEqual(impedimentos({ codigo: "4099", versoes: [{}] }, [...usados].map((id) => ({ id }))), []);
  const sorteios = [0, 0, 0, 0, 0, 1, 0, 0, 0, 0]; // o primeiro sorteado já existe
  assert.equal(novoId(new Set(["BBBBB"]), () => sorteios.shift()), "CBBBB");
});

test("nomes colados de várias formas", () => {
  const r = lerNomes("N\tALUNO\tProjeto\n5\tAna  Lima\t2,7\t-\nBeto; 07\n8 Caio\n9; Davi\n\nEva Souza\r\n");
  assert.deepEqual(r.erros, []);
  assert.deepEqual(r.alunos, [{ nome: "Ana Lima", chamada: "5" }, { nome: "Beto", chamada: "7" }, { nome: "Caio", chamada: "8" }, { nome: "Davi", chamada: "9" }, { nome: "Eva Souza" }]);
});

test("matrícula não entra", () => {
  for (const t of ["123456; Ana", "Ana\t123456", "123456 Ana"]) {
    const r = lerNomes(t);
    assert.equal(r.alunos.length, 0);
    assert.match(r.erros[0], /matrícula/);
  }
  assert.match(lerNomes("12").erros[0], /falta o nome/);
});

const turma = [{ id: "90101", nome: "Ana Lima" }, { id: "KKKKK", nome: "Beto", chamada: "2" }];
const usados = turma.map((a) => a.id);

test("colar a turma de novo, em outra ordem, mantém os IDs", () => {
  const r = juntarAlunos(turma, lerNomes("3; Caio\n2; BETO\n1; ana lima").alunos, usados);
  assert.deepEqual([r.novos, r.jaEstavam, r.homonimos], [1, 2, []]);
  assert.deepEqual(r.alunos.slice(0, 2), [{ id: "90101", nome: "Ana Lima", chamada: "1" }, turma[1]]);
  assert.equal(r.alunos[2].nome, "Caio");
  assert.equal(turma[0].chamada, undefined); // a turma de antes não é mexida
});

test("homônimos só entram com o número da chamada", () => {
  assert.match(juntarAlunos([], [{ nome: "Ana" }, { nome: "ANA" }], []).erros[0], /mais de uma vez/);
  const r = juntarAlunos([], [{ nome: "Ana", chamada: "1" }, { nome: "Ana", chamada: "2" }], []);
  assert.equal(new Set(r.alunos.map((a) => a.id)).size, 2);
  assert.deepEqual(juntarAlunos(turma, [{ nome: "Beto", chamada: "9" }], usados).homonimos, ["Beto"]);
  // o par certo é o de mesma chamada, mesmo que outro venha antes
  assert.equal(juntarAlunos([{ id: "X", nome: "Ana" }, { id: "Y", nome: "Ana", chamada: "2" }], [{ nome: "Ana", chamada: "2" }], []).novos, 0);
});

test("chamada repetida", () => {
  assert.match(juntarAlunos(turma, [{ nome: "Caio", chamada: "2" }], usados).erros[0], /chamada 2/);
  assert.equal(chamadaRepetida([{ chamada: "1" }, {}, {}, { chamada: "2" }]), null);
});
