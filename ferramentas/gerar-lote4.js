// Gera o lote 4: cartões com o "Tipo de prova" no final (dados fictícios), para o
// modelo de 30 questões (T001) e o da prova multidisciplinar de 40 questões (T040).
// Uso, na pasta do projeto:   node ferramentas/gerar-lote4.js
//
// Saída em testes/lote4: cartoes_lote4.pdf (3 folhas A4), roteiro_lote4.pdf e
// respostas_esperadas.json. IDs 90301 a 90306; os dois últimos são reservas em branco.
import { mkdirSync, writeFileSync } from "node:fs";
import { jsPDF } from "jspdf";
import { FORMATO_MEIO_A4 } from "../src/layout.js";
import { layoutDoModelo } from "../src/modelos.js";
import { provaFicticia } from "../src/exemplo.js";
import { calcularNota } from "../src/nota.js";
import { conteudoQR } from "../src/qr.js";
import { desenharCartao, desenharLinhaCorte } from "../src/desenhar-pdf.js";

const PASTA = "testes/lote4";
const VERSOES = "ABCDEFGH";
mkdirSync(PASTA, { recursive: true });

// "preencher": questões marcadas, as outras ficam em branco; "erradas" fogem do gabarito;
// "duplas" têm duas alternativas marcadas; "rasuras" têm outra alternativa riscada com X
const cartoes = [
  { modelo: "T001", versao: "G", preencher: [1, 2, 3, 4, 5, 11, 12, 13, 14, 15, 16, 25, 28, 29, 30], erradas: [3, 13] },
  { modelo: "T001", versao: "C", preencher: [6, 7, 8, 9, 10, 17, 18, 19, 20, 21, 22, 26, 27, 29, 30], erradas: [7], duplas: [18], rasuras: [20] },
  { modelo: "T040", versao: "F", preencher: [1, 5, 10, 11, 15, 16, 20, 25, 30, 31, 34, 36, 38, 39, 40], erradas: [20] },
  { modelo: "T040", versao: "A", preencher: [2, 6, 9, 12, 14, 18, 22, 27, 29, 32, 33, 35, 37, 39, 40], erradas: [9, 32], duplas: [14], rasuras: [35] },
  { modelo: "T001", reserva: true },
  { modelo: "T040", reserva: true },
].map((c, i) => {
  const layout = layoutDoModelo(c.modelo, { versoes: VERSOES, versoesNoFim: true });
  const aluno = String(90301 + i);
  const base = { ...c, cartao: 301 + i, aluno, layout, qr: conteudoQR({ avaliacao: c.modelo, aluno, versoes: VERSOES, versoesNoFim: true }) };
  if (c.reserva) return base;
  const prova = provaFicticia(layout.linhas, c.modelo, VERSOES.length);
  const { gabarito } = prova.versoes.find((v) => v.nome === c.versao);
  const respostas = {}, observacoes = {};
  for (const l of layout.linhas) {
    const q = l.questao, certa = gabarito[q];
    const vizinha = l.letras && l.letras[(l.letras.indexOf(certa) + 1) % l.letras.length];
    respostas[q] = !c.preencher.includes(q) ? "" : c.erradas?.includes(q) ? vizinha : c.duplas?.includes(q) ? [certa, vizinha].sort().join("") : certa;
    if (c.rasuras?.includes(q)) observacoes[q] = vizinha;
  }
  return { ...base, prova, respostas, observacoes };
});
writeFileSync(`${PASTA}/respostas_esperadas.json`, JSON.stringify({
  lote: 4, versoes: VERSOES,
  cartoes: cartoes.filter((c) => !c.reserva).map(({ cartao, modelo, aluno, qr, versao, respostas, observacoes }) => ({ cartao, modelo, aluno, qr, cenario: "Tipo de prova no final", versao, respostas, observacoes })),
}, null, 2) + "\n");

const novo = () => { const d = new jsPDF({ unit: "mm", format: "a4" }); d.setCreationDate(new Date(2026, 11, 29)); return d; };
const nome = (c) => `4-${String(c.cartao - 300).padStart(2, "0")}`;
const doc = novo();
cartoes.forEach((c, i) => {
  if (i && i % 2 === 0) doc.addPage();
  if (i % 2 === 0) desenharLinhaCorte(doc, 148.5, 210);
  desenharCartao(doc, c.layout, FORMATO_MEIO_A4.origens[i % 2], {
    avaliacaoNome: c.modelo === "T040" ? "Teste de 40 questões" : "Teste do tipo de prova no final",
    avaliacao: c.modelo, versoesNoFim: true, aluno: c.aluno, alunoNome: `Aluno Teste ${nome(c)}`, turma: "7º Z",
    rodape: `Lote 4 · cartão ${nome(c)}${c.reserva ? " (reserva)" : ""} · modelo ${c.modelo}, tipos A a H no final · layout v${c.layout.versaoLayout}`,
  });
});
writeFileSync(`${PASTA}/cartoes_lote4.pdf`, Buffer.from(doc.output("arraybuffer")));

const r = novo();
r.setFont("helvetica", "bold"); r.setFontSize(14);
r.text("Lote 4: tipo de prova no final e prova de 40 questões", 15, 18);
r.setFont("helvetica", "normal"); r.setFontSize(10);
r.text([
  "1. Imprima em tamanho real (100%). Preencha com caneta o tipo de prova e só as questões listadas; as outras ficam em branco.",
  "2. Duas letras juntas (como AB): marque as duas. \"Riscar X\": pinte também a letra X e faça um X por cima dela.",
  "3. Nas questões de número, marque um dígito em cada coluna: 007 é 0, 0 e 7.",
  "4. Os cartões 4-05 e 4-06 são reservas: deixe em branco.",
  "5. Espere o aviso de que a página já lê estes cartões antes de usar a câmera.",
], 15, 26, { maxWidth: 182 });
let y = 62;
for (const c of cartoes.filter((x) => !x.reserva)) {
  const n = calcularNota({ ...c, avisos: [] }, c.prova, c.layout.linhas);
  r.setFont("helvetica", "bold");
  r.text(`Cartão ${nome(c)} · Tipo de prova: ${c.versao} · Nota esperada: ${n.nota.toFixed(2).replace(".", ",")} (${n.acertos} certas)`, 15, y);
  r.setFont("helvetica", "normal");
  c.preencher.forEach((q, k) => {
    if (k % 5 === 0) y += 6;
    r.text(`${q}: ${c.respostas[q]}${c.observacoes[q] ? ` (riscar ${c.observacoes[q]})` : ""}`, 20 + (k % 5) * 34, y);
  });
  y += 13;
}
writeFileSync(`${PASTA}/roteiro_lote4.pdf`, Buffer.from(r.output("arraybuffer")));
console.log(`Gerados em ${PASTA}/`);
