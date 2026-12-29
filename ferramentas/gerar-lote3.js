// Gera o lote 3: 4 cartões de teste com os tipos de prova de A a H (dados fictícios).
// Uso, na pasta do projeto:   node ferramentas/gerar-lote3.js
//
// Saída em testes/lote3: cartoes_lote3.pdf (2 folhas A4), roteiro_lote3.pdf e
// respostas_esperadas.json. Os gabaritos são os da "Prova fictícia" da página, e o
// roteiro traz a nota que cada cartão deve receber. IDs 90201 a 90204.
import { mkdirSync, writeFileSync } from "node:fs";
import { jsPDF } from "jspdf";
import { FORMATO_MEIO_A4 } from "../src/layout.js";
import { layoutT001 } from "../src/modelo-t001.js";
import { provaFicticia } from "../src/exemplo.js";
import { calcularNota } from "../src/nota.js";
import { conteudoQR } from "../src/qr.js";
import { desenharCartao, desenharLinhaCorte } from "../src/desenhar-pdf.js";

const PASTA = "testes/lote3";
const VERSOES = "ABCDEFGH";
mkdirSync(PASTA, { recursive: true });
const layout = layoutT001(VERSOES);
const prova = provaFicticia(layout.linhas, layout.modelo, VERSOES.length);

// só as questões 1 a 15 são preenchidas, para o teste ser rápido; "erradas" fogem do gabarito
const cartoes = [
  { versao: "E", erradas: [] },
  { versao: "H", erradas: [2, 12] },
  { versao: "F", erradas: [5] },
  { versao: "B", erradas: [11, 14, 15] },
].map(({ versao, erradas }, i) => {
  const { gabarito } = prova.versoes.find((v) => v.nome === versao);
  const respostas = Object.fromEntries(layout.linhas.map((l) => {
    if (l.questao > 15) return [l.questao, ""];
    const certa = gabarito[l.questao];
    return [l.questao, erradas.includes(l.questao) ? l.letras[(l.letras.indexOf(certa) + 1) % l.letras.length] : certa];
  }));
  const aluno = String(90201 + i);
  return { cartao: 201 + i, aluno, qr: conteudoQR({ avaliacao: "T001", aluno, versoes: VERSOES }), cenario: "Tipos de prova de A a H", versao, respostas };
});
writeFileSync(`${PASTA}/respostas_esperadas.json`, JSON.stringify({ modelo: "T001", avaliacao: "T001", lote: 3, versoes: VERSOES, cartoes }, null, 2) + "\n");

const novo = () => { const d = new jsPDF({ unit: "mm", format: "a4" }); d.setCreationDate(new Date(2026, 11, 28)); return d; };
const nome = (c) => `3-${String(c.cartao - 200).padStart(2, "0")}`;
const doc = novo();
cartoes.forEach((c, i) => {
  if (i && i % 2 === 0) doc.addPage();
  if (i % 2 === 0) desenharLinhaCorte(doc, 148.5, 210);
  desenharCartao(doc, layout, FORMATO_MEIO_A4.origens[i % 2], {
    avaliacaoNome: "Teste de tipos de prova", avaliacao: "T001", aluno: c.aluno, alunoNome: `Aluno Teste ${nome(c)}`, turma: "7º Z",
    rodape: `Lote 3 · cartão ${nome(c)} · modelo T001, tipos A a H · layout v${layout.versaoLayout}`,
  });
});
writeFileSync(`${PASTA}/cartoes_lote3.pdf`, Buffer.from(doc.output("arraybuffer")));

const r = novo();
r.setFont("helvetica", "bold"); r.setFontSize(14);
r.text("Lote 3: cartões com oito tipos de prova", 15, 18);
r.setFont("helvetica", "normal"); r.setFontSize(10);
r.text([
  "1. Imprima em tamanho real (100%) e preencha com caneta só o tipo de prova e as questões 1 a 15.",
  "2. Na página do leitor, em \"Turmas e provas\", toque em \"Criar dados fictícios\".",
  "3. Leia os cartões e compare o tipo de prova e a nota com os deste roteiro.",
], 15, 27);
let y = 52;
for (const c of cartoes) {
  const n = calcularNota({ ...c, avisos: [] }, prova, layout.linhas);
  r.setFont("helvetica", "bold");
  r.text(`Cartão ${nome(c)} · Tipo de prova: ${c.versao} · Nota esperada: ${n.nota.toFixed(2).replace(".", ",")} (${n.acertos} certas)`, 15, y);
  r.setFont("helvetica", "normal");
  for (let k = 0; k < 3; k++) {
    y += 6;
    for (let j = 1; j <= 5; j++) r.text(`${k * 5 + j}: ${c.respostas[k * 5 + j]}`, 20 + (j - 1) * 30, y);
  }
  y += 13;
}
writeFileSync(`${PASTA}/roteiro_lote3.pdf`, Buffer.from(r.output("arraybuffer")));
console.log(`Gerados em ${PASTA}/`);
