// Gera o lote 2 de cartões de teste (30 cartões, dados fictícios), para o ponto
// de controle da leitura (10/01/2027). São cartões que o leitor nunca viu.
//
// Como usar, na pasta do projeto:   node ferramentas/gerar-lote2.js
//
// Saída na pasta "testes/lote2":
//   cartoes_lote2.pdf          30 cartões para imprimir (2 por folha A4, 15 folhas)
//   roteiro_lote2.pdf          o que marcar em cada cartão e como ler cada um
//   respostas_esperadas.json   as mesmas respostas, para o leitor comparar sozinho
//
// O modelo do cartão é o mesmo do lote 1 (T001, mesma planta). Os IDs dos alunos
// vão de 90101 a 90130, para não se confundir com o lote 1 (90001 a 90012).
import { mkdirSync, writeFileSync } from "node:fs";
import { jsPDF } from "jspdf";
import { calcularLayout, blocos, FORMATO_MEIO_A4 } from "../src/layout.js";
import { desenharCartao, desenharLinhaCorte, conteudoQR } from "../src/desenhar-pdf.js";

const PASTA = "testes/lote2";
mkdirSync(PASTA, { recursive: true });

const modelo = {
  codigo: "T001",
  versoes: "ABCD",
  questoes: blocos(["CE", 10], ["ABCD", 14], ["ABCDE", 4], ["numero", 2]),
};
const layout = calcularLayout(modelo);

// Sorteio sempre igual (semente fixa), diferente do lote 1
function sorteador(semente) {
  return () => {
    semente |= 0;
    semente = (semente + 0x6d2b79f5) | 0;
    let t = Math.imul(semente ^ (semente >>> 15), 1 | semente);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const sorteio = sorteador(2028);
const escolher = (s) => s[Math.floor(sorteio() * s.length)];
const numero3 = () => String(Math.floor(sorteio() * 1000)).padStart(3, "0");

// Como ler cada cartão (varia a luz de propósito)
const DIA = "luz do dia (perto da janela)";
const LAMPADA = "à noite, com a lâmpada do cômodo";
const ESCURO = "cômodo escuro, sem flash";
const LANTERNA = "cômodo escuro, com a lanterna do app";

const branco = (ns) => (c) => { for (const n of ns) c.respostas[n] = ""; };
const duas = (ns) => (c) => {
  for (const n of ns) {
    const q = modelo.questoes[n - 1];
    const outra = [...q.letras].find((l) => l !== c.respostas[n]);
    c.respostas[n] = [c.respostas[n], outra].sort().join("");
  }
};
const rasura = (ns) => (c) => {
  for (const n of ns) {
    const q = modelo.questoes[n - 1];
    c.observacoes[n] = `riscar ${[...q.letras].find((l) => l !== c.respostas[n])}`;
  }
};

const cenarios = [
  { titulo: "Normal, caneta preta", leitura: DIA, instrucao: "Preencha cada bolinha por inteiro, com capricho." },
  { titulo: "Normal, caneta preta", leitura: LAMPADA, instrucao: "Preencha cada bolinha por inteiro, com capricho." },
  { titulo: "Normal, caneta azul", leitura: DIA, instrucao: "Preencha cada bolinha por inteiro, com capricho." },
  { titulo: "Normal, caneta azul", leitura: ESCURO, instrucao: "Preencha cada bolinha por inteiro, com capricho." },
  { titulo: "Pintura apressada, caneta preta", leitura: LANTERNA, instrucao: "Pinte depressa, como um aluno com pressa: rabiscos que cobrem a maior parte da bolinha, mas não toda." },
  { titulo: "Pintura apressada, caneta azul", leitura: LAMPADA, instrucao: "Pinte depressa, como um aluno com pressa: rabiscos que cobrem a maior parte da bolinha, mas não toda." },
  { titulo: "Outra caneta", leitura: DIA, instrucao: "Use uma caneta diferente das que você usou até agora (outra marca, ponta mais fina ou mais grossa). Preencha por inteiro." },
  { titulo: "Lápis", leitura: DIA, instrucao: "Preencha com lápis comum (o cartão pede caneta, mas alguns alunos usam lápis)." },
  { titulo: "Marcas fracas, caneta azul", leitura: LAMPADA, instrucao: "Preencha com pouca pressão, deixando a marca clara, mas dentro da bolinha." },
  { titulo: "Marcas fracas, caneta preta", leitura: ESCURO, instrucao: "Preencha com pouca pressão, deixando a marca clara, mas dentro da bolinha." },
  { titulo: "X sobre a bolinha", leitura: DIA, instrucao: "Em vez de preencher, faça um X sobre a bolinha (caneta azul)." },
  { titulo: "Um traço só", leitura: LAMPADA, instrucao: "Em vez de preencher, faça só um traço (/) atravessando a bolinha." },
  { titulo: "Meia bolinha", leitura: DIA, instrucao: "Preencha só metade de cada bolinha (a metade de cima ou a da esquerda)." },
  { titulo: "Ponto no meio", leitura: LANTERNA, instrucao: "Em vez de preencher, faça um ponto bem forte no centro da bolinha, do tamanho de um grão de arroz." },
  { titulo: "Passando da bolinha", leitura: LAMPADA, instrucao: "Preencha passando um pouco da borda, às vezes encostando na bolinha vizinha (sem pintá-la)." },
  { titulo: "Questões em branco", leitura: DIA, instrucao: "Deixe em branco as questões marcadas com — (inclusive o tipo de prova).", ajustar: (c) => { branco([1, 7, 13, 19, 25, 30])(c); c.versao = ""; } },
  { titulo: "Quase tudo em branco", leitura: ESCURO, instrucao: "Responda só as questões indicadas; deixe todas as outras em branco.", ajustar: (c) => { for (const n of Object.keys(c.respostas)) if (![4, 10, 16, 21, 28].includes(Number(n))) c.respostas[n] = ""; } },
  { titulo: "Duas marcações", leitura: LAMPADA, instrucao: "Nas questões com duas letras, preencha as duas bolinhas.", ajustar: duas([5, 14, 22, 28]) },
  { titulo: "Duas marcações", leitura: DIA, instrucao: "Nas questões com duas letras, preencha as duas bolinhas.", ajustar: duas([2, 11, 17, 26]) },
  { titulo: "Rasuras, caneta preta", leitura: DIA, instrucao: "Nas questões indicadas, preencha primeiro a alternativa RISCADA, faça um X grande sobre ela e depois preencha a alternativa certa.", ajustar: rasura([6, 15, 24]) },
  { titulo: "Rasuras, caneta azul", leitura: LAMPADA, instrucao: "Nas questões indicadas, preencha primeiro a alternativa RISCADA, faça um X grande sobre ela e depois preencha a alternativa certa.", ajustar: rasura([3, 18, 27]) },
  { titulo: "Tipo B com zeros", leitura: DIA, instrucao: "Questão 29: 000. Questão 30: 090.", ajustar: (c) => { c.respostas[29] = "000"; c.respostas[30] = "090"; } },
  { titulo: "Tipo B só na unidade", leitura: LAMPADA, instrucao: "Questão 29: marque só a unidade 7, deixando centena e dezena vazias. Questão 30: 999.", ajustar: (c) => { c.respostas[29] = "__7"; c.respostas[30] = "999"; } },
  { titulo: "Cartão dobrado", leitura: DIA, instrucao: "Preencha normalmente. Depois dobre o cartão ao meio, com vinco bem marcado, e desdobre antes de ler." },
  { titulo: "Cartão amassado", leitura: LAMPADA, instrucao: "Preencha normalmente. Depois amasse o cartão de leve, desamasse com a mão e leia sem passar a ferro." },
  { titulo: "Contas e rabiscos", leitura: DIA, instrucao: "Preencha normalmente e faça contas e rabiscos nas margens e nos espaços entre as questões, sem encostar nas bolinhas nem nos quadrados pretos." },
  { titulo: "Fundo claro", leitura: DIA, instrucao: "Preencha normalmente. Na leitura, apoie o cartão sobre uma folha branca ou uma mesa clara (até agora o fundo foi sempre escuro)." },
  { titulo: "Cópia na multifuncional", leitura: DIA, instrucao: "Preencha normalmente. Tire uma cópia na multifuncional (função copiar, que imprime) e leia o original e a cópia." },
  { titulo: "Cópia clara", leitura: LAMPADA, instrucao: "Preencha normalmente. Tire uma cópia na multifuncional no modo mais claro ou econômico que ela tiver, e leia o original e a cópia." },
  { titulo: "Cópia da cópia", leitura: DIA, instrucao: "Preencha normalmente. Copie na multifuncional, depois copie a cópia, e leia o original e a cópia da cópia (imita uma xerox ruim)." },
];

const esperadas = { modelo: modelo.codigo, avaliacao: "T001", lote: 2, cartoes: [] };
cenarios.forEach((cen, i) => {
  const numero = i + 1;
  const aluno = String(90100 + numero);
  const c = { respostas: {}, observacoes: {}, versao: "" };
  for (const q of modelo.questoes) c.respostas[q.n] = q.tipo === "numero" ? numero3() : escolher(q.letras);
  c.versao = escolher(modelo.versoes);
  if (cen.ajustar) cen.ajustar(c);
  esperadas.cartoes.push({
    cartao: 100 + numero,
    aluno,
    qr: conteudoQR({ avaliacao: "T001", aluno }),
    cenario: cen.titulo,
    leitura: cen.leitura,
    versao: c.versao,
    respostas: c.respostas,
    observacoes: c.observacoes,
  });
});
writeFileSync(`${PASTA}/respostas_esperadas.json`, JSON.stringify(esperadas, null, 2));

const rotulo = (c) => `2-${String(c.cartao - 100).padStart(2, "0")}`;

// ---------- PDF dos cartões ----------
const F = FORMATO_MEIO_A4;
const doc = new jsPDF({ unit: "mm", format: "a4" });
esperadas.cartoes.forEach((c, i) => {
  const posicao = i % F.cartoesPorPagina;
  if (i > 0 && posicao === 0) doc.addPage();
  if (posicao === 0) desenharLinhaCorte(doc, F.paginaAltura / 2, F.paginaLargura);
  desenharCartao(doc, layout, F.origens[posicao], {
    avaliacaoNome: "Teste de leitura 2",
    avaliacao: "T001",
    aluno: c.aluno,
    alunoNome: `Aluno Teste ${rotulo(c)}`,
    turma: "7º Z",
    rodape: `Lote 2 · cartão ${rotulo(c)} · modelo T001 · layout v${layout.versaoLayout}`,
  });
});
writeFileSync(`${PASTA}/cartoes_lote2.pdf`, Buffer.from(doc.output("arraybuffer")));

// ---------- PDF do roteiro ----------
const r = new jsPDF({ unit: "mm", format: "a4" });
r.setFont("helvetica", "bold");
r.setFontSize(14);
r.text("Lote 2: roteiro de preenchimento e leitura", 15, 18);
r.setFont("helvetica", "normal");
r.setFontSize(9);
r.text(
  [
    "1. Preencha cada cartão como indicado, com caneta salvo indicação em contrário. Um traço (—) é deixar em",
    "   branco. Tipo B: uma bolinha por coluna (centena, dezena, unidade); _ é coluna vazia.",
    "2. Leia com a câmera do app, na luz indicada em \"Ler:\". Recarregue a página antes de começar.",
    "3. Antes de olhar o resultado do app, corrija cada cartão à mão. Depois compare: anote toda questão",
    "   em que o app errou SEM aviso (é o erro grave) e quantos cartões vieram com aviso.",
    "4. Se o papel ficar diferente do roteiro (engano ao preencher), anote: vale o que está no papel.",
    "5. As cópias (2-28 a 2-30) têm o mesmo QR Code do original. Leia os originais com os outros cartões;",
    "   para ler as cópias, recarregue a página antes (senão o app diz \"Cartão já lido\").",
  ],
  15,
  26,
);
let y = 64;
for (const c of esperadas.cartoes) {
  const cen = cenarios[c.cartao - 101];
  const linhasInstrucao = r.splitTextToSize(cen.instrucao, 180);
  const altura = 14 + linhasInstrucao.length * 4 + 5 * 4.2;
  if (y + altura > 285) {
    r.addPage();
    y = 18;
  }
  r.setFont("helvetica", "bold");
  r.setFontSize(10);
  r.text(`Cartão ${rotulo(c)} (ID ${c.aluno}) · ${c.cenario}`, 15, y);
  r.setFont("helvetica", "normal");
  r.setFontSize(8.5);
  r.text(linhasInstrucao, 15, y + 5);
  y += 5 + linhasInstrucao.length * 4;
  r.setFont("helvetica", "bold");
  r.text(`Ler: ${c.leitura}`, 15, y + 1);
  r.setFont("helvetica", "normal");
  r.text(`Tipo de prova: ${c.versao || "—"}`, 110, y + 1);
  y += 5;
  const itens = Object.entries(c.respostas).map(([n, resp]) => {
    let texto = resp === "" ? "—" : resp.replaceAll("_", " _ ").trim();
    if (c.observacoes[n]) texto += ` (${c.observacoes[n]})`;
    return `${n}: ${texto}`;
  });
  for (let k = 0; k < itens.length; k += 6) {
    itens.slice(k, k + 6).forEach((t, j) => r.text(t, 15 + j * 31, y));
    y += 4.2;
  }
  y += 5;
}
writeFileSync(`${PASTA}/roteiro_lote2.pdf`, Buffer.from(r.output("arraybuffer")));

console.log("Gerados em testes/lote2/: cartoes_lote2.pdf, roteiro_lote2.pdf, respostas_esperadas.json");
