// Gera os cartões de teste da semana 1 (dados fictícios).
//
// Como usar, na pasta do projeto:   node ferramentas/gerar-cartoes-teste.js
//
// Saída na pasta "testes":
//   cartoes_teste.pdf          12 cartões para imprimir (2 por folha A4)
//   roteiro_preenchimento.pdf  o que marcar em cada cartão
//   respostas_esperadas.json   as mesmas respostas, para o leitor comparar sozinho
//   layout_T001.json           a planta do cartão, usada pelo leitor
import { mkdirSync, writeFileSync } from "node:fs";
import { jsPDF } from "jspdf";
import { calcularLayout, blocos, FORMATO_MEIO_A4 } from "../src/layout.js";
import { desenharCartao, desenharLinhaCorte, conteudoQR } from "../src/desenhar-pdf.js";

const PASTA = "testes";
mkdirSync(PASTA, { recursive: true });

const modelo = {
  codigo: "T001",
  versoes: "ABCD",
  questoes: blocos(["CE", 10], ["ABCD", 14], ["ABCDE", 4], ["numero", 2]),
};
const layout = calcularLayout(modelo);
writeFileSync(`${PASTA}/layout_T001.json`, JSON.stringify(layout, null, 2));

// Gerador de números "aleatórios" sempre igual, para os arquivos não mudarem a cada execução
function sorteador(semente) {
  return () => {
    semente |= 0;
    semente = (semente + 0x6d2b79f5) | 0;
    let t = Math.imul(semente ^ (semente >>> 15), 1 | semente);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const sorteio = sorteador(2027);
const escolher = (s) => s[Math.floor(sorteio() * s.length)];
const numero3 = () => String(Math.floor(sorteio() * 1000)).padStart(3, "0");

const cenarios = [
  { titulo: "Normal, caneta preta", instrucao: "Preencha cada bolinha por inteiro." },
  { titulo: "Normal, caneta preta", instrucao: "Preencha cada bolinha por inteiro." },
  { titulo: "Normal, caneta azul", instrucao: "Preencha cada bolinha por inteiro." },
  { titulo: "Normal, caneta azul", instrucao: "Preencha cada bolinha por inteiro." },
  { titulo: "Marcas fracas", instrucao: "Preencha com pouca pressão, deixando a marca clara, mas dentro da bolinha." },
  { titulo: "X ou risco", instrucao: "Em vez de preencher, faça um X ou um risco sobre a bolinha, como alguns alunos fazem." },
  { titulo: "Questões em branco", instrucao: "Deixe em branco as questões marcadas com —. Deixe também o tipo de prova em branco." },
  { titulo: "Duas marcações", instrucao: "Nas questões com duas letras, preencha as duas bolinhas." },
  { titulo: "Rasuras", instrucao: "Nas questões indicadas, preencha primeiro a alternativa RISCADA, faça um X grande sobre ela e depois preencha a alternativa CERTA." },
  { titulo: "Tipo B especiais", instrucao: "Questão 29: 007 (zeros à esquerda). Questão 30: deixe a coluna da dezena vazia, marcando só a centena 5 e a unidade 3." },
  { titulo: "Fotos difíceis", instrucao: "Preencha normalmente. Depois, fotografe este cartão inclinado, com pouca luz e com sombra." },
  { titulo: "Cópia xerox", instrucao: "Preencha normalmente. Depois tire uma cópia xerox deste cartão preenchido e leia também a cópia." },
];

const esperadas = { modelo: modelo.codigo, avaliacao: "T001", cartoes: [] };

cenarios.forEach((cen, i) => {
  const numero = i + 1;
  const aluno = String(90000 + numero);
  const respostas = {};
  const observacoes = {};
  for (const q of modelo.questoes) {
    respostas[q.n] = q.tipo === "numero" ? numero3() : escolher(q.letras);
  }
  let versao = escolher(modelo.versoes);

  if (cen.titulo === "Questões em branco") {
    for (const n of [2, 9, 15, 26, 29]) respostas[n] = "";
    versao = "";
  }
  if (cen.titulo === "Duas marcações") {
    for (const n of [3, 12, 20, 27]) {
      const q = modelo.questoes[n - 1];
      const outra = [...q.letras].find((l) => l !== respostas[n]);
      respostas[n] = [respostas[n], outra].sort().join("");
    }
  }
  if (cen.titulo === "Rasuras") {
    for (const n of [4, 13, 22]) {
      const q = modelo.questoes[n - 1];
      const riscada = [...q.letras].find((l) => l !== respostas[n]);
      observacoes[n] = `riscar ${riscada}`;
    }
  }
  if (cen.titulo === "Tipo B especiais") {
    respostas[29] = "007";
    respostas[30] = "5_3"; // _ = coluna vazia
  }

  esperadas.cartoes.push({
    cartao: numero,
    aluno,
    qr: conteudoQR({ avaliacao: "T001", aluno }),
    cenario: cen.titulo,
    versao,
    respostas,
    observacoes,
  });
});
writeFileSync(`${PASTA}/respostas_esperadas.json`, JSON.stringify(esperadas, null, 2));

// ---------- PDF dos cartões ----------
const F = FORMATO_MEIO_A4;
const doc = new jsPDF({ unit: "mm", format: "a4" });
esperadas.cartoes.forEach((c, i) => {
  const posicao = i % F.cartoesPorPagina;
  if (i > 0 && posicao === 0) doc.addPage();
  if (posicao === 0) desenharLinhaCorte(doc, F.paginaAltura / 2, F.paginaLargura);
  desenharCartao(doc, layout, F.origens[posicao], {
    avaliacaoNome: "Teste de leitura 1",
    avaliacao: "T001",
    aluno: c.aluno,
    alunoNome: `Aluno Teste ${String(c.cartao).padStart(2, "0")}`,
    turma: "7º Z",
    rodape: `Cartão de teste ${String(c.cartao).padStart(2, "0")} · modelo T001 · layout v${layout.versaoLayout}`,
  });
});
writeFileSync(`${PASTA}/cartoes_teste.pdf`, Buffer.from(doc.output("arraybuffer")));

// ---------- PDF do roteiro de preenchimento ----------
const r = new jsPDF({ unit: "mm", format: "a4" });
r.setFont("helvetica", "bold");
r.setFontSize(14);
r.text("Roteiro de preenchimento dos cartões de teste", 15, 18);
r.setFont("helvetica", "normal");
r.setFontSize(9);
r.text(
  [
    "Cada cartão tem um cenário. Marque exatamente o que está indicado; o leitor vai comparar sua",
    "leitura com estas respostas. Use caneta, salvo indicação em contrário. Tipo B: marque uma",
    "bolinha por coluna (centena, dezena, unidade). Um traço (—) significa deixar em branco.",
  ],
  15,
  26,
);
let y = 44;
for (const c of esperadas.cartoes) {
  if (y > 250) {
    r.addPage();
    y = 18;
  }
  r.setFont("helvetica", "bold");
  r.setFontSize(10);
  r.text(`Cartão ${String(c.cartao).padStart(2, "0")} (ID ${c.aluno}) · ${c.cenario}`, 15, y);
  r.setFont("helvetica", "normal");
  r.setFontSize(8.5);
  const cen = cenarios[c.cartao - 1];
  const linhasInstrucao = r.splitTextToSize(cen.instrucao, 180);
  r.text(linhasInstrucao, 15, y + 5);
  y += 5 + linhasInstrucao.length * 4;
  r.text(`Tipo de prova: ${c.versao || "—"}`, 15, y + 1);
  y += 5;
  const itens = Object.entries(c.respostas).map(([n, resp]) => {
    let texto = resp === "" ? "—" : resp.replace("_", " _ ");
    if (c.observacoes[n]) texto += ` (${c.observacoes[n]})`;
    return `${n}: ${texto}`;
  });
  const porLinha = 6;
  for (let k = 0; k < itens.length; k += porLinha) {
    itens.slice(k, k + porLinha).forEach((t, j) => r.text(t, 15 + j * 31, y));
    y += 4.2;
  }
  y += 5;
}
writeFileSync(`${PASTA}/roteiro_preenchimento.pdf`, Buffer.from(r.output("arraybuffer")));

console.log("Gerados em testes/: cartoes_teste.pdf, roteiro_preenchimento.pdf, respostas_esperadas.json, layout_T001.json");
