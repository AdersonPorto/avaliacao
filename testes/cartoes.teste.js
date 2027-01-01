// Testes da geração dos cartões. Uso: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { jsPDF } from "jspdf";
import { gerarCartoes, impedimentos } from "../src/cartoes.js";
import { layoutDoQR, layoutDoModelo, modeloDe, novoCodigo, questoesDe } from "../src/modelos.js";
import { LETRAS, conteudoQR } from "../src/qr.js";

const prova = (codigo, tipos = 4) => ({ codigo, nome: "Prova", versoes: Array.from({ length: tipos }, (_, i) => ({ nome: LETRAS[i], gabarito: {} })) });
const alunos = (n) => Array.from({ length: n }, (_, i) => ({ id: String(90401 + i), nome: `Aluno Teste ${i + 1}` }));

test("o código da prova diz o modelo do cartão", () => {
  assert.deepEqual(["T001", "T040", "3001", "4099", "XYZ", "5001"].map(modeloDe), ["T001", "T040", "T001", "T040", "T001", "T001"]);
  assert.equal(questoesDe("4001").length, 40);
  assert.equal(questoesDe("4001"), questoesDe("T040"));
});

test("prova nova recebe um código sorteado, com o modelo certo e sem repetir", () => {
  const usados = [];
  for (let i = 0; i < 600; i++) {
    const tamanho = i % 2 ? 40 : 30, c = novoCodigo(tamanho, usados);
    assert.match(c, /^[PQ][B-DF-HJ-NP-TV-Z2-9]{3}$/);
    assert.equal(questoesDe(c).length, tamanho);
    assert.deepEqual(impedimentos(prova(c), alunos(1)), []);
    usados.push(c);
  }
  assert.equal(new Set(usados).size, 600);
  assert.equal(modeloDe("QUIZ"), "T001"); // um código antigo escrito à mão não muda de modelo
});

test("todos os tamanhos de prova cabem no cartão, com 1 a 26 tipos, e o leitor acha a mesma planta", () => {
  for (const codigo of ["3001", "4001", "P7KD", "QM4X"]) for (let n = 1; n <= 26; n++) {
    const versoes = LETRAS.slice(0, n);
    const planta = layoutDoModelo(codigo, { versoes, versoesNoFim: true });
    assert.equal(layoutDoQR(conteudoQR({ avaliacao: codigo, aluno: "90401", versoes, versoesNoFim: true })), planta);
  }
});

test("dois cartões por folha", () => {
  for (const [n, folhas] of [[1, 1], [2, 1], [5, 3]]) {
    const doc = gerarCartoes(jsPDF, { prova: prova("4001"), turma: { nome: "7º Z" }, alunos: alunos(n) });
    assert.equal(doc.getNumberOfPages(), folhas);
  }
});

test("ID ou código que não cabe no QR Code testado impede a geração", () => {
  assert.deepEqual(impedimentos(prova("3001"), alunos(3)), []);
  assert.match(impedimentos(prova("3001"), [{ id: "123456", nome: "X" }])[0], /123456.*até 5/);
  assert.match(impedimentos(prova("3001"), [{ id: "José", nome: "X" }])[0], /José/);
  assert.equal(impedimentos(prova(""), alunos(1)).length, 1);
  assert.throws(() => gerarCartoes(jsPDF, { prova: prova("3001"), turma: { nome: "" }, alunos: [{ id: "123456", nome: "X" }] }));
});
