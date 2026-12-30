// Desenha cartões-resposta em PDF a partir da planta calculada em layout.js.
import qrcode from "qrcode-generator";
import { MEDIDAS } from "./layout.js";
import { conteudoQR } from "./qr.js";

const CINZA_CONTORNO = 110;
const CINZA_LETRA = 140;
const LARGURA_TEXTO = 138; // do cabeçalho, em mm: antes do QR Code

export { conteudoQR };

/**
 * Desenha um cartão na página atual.
 * doc: documento jsPDF; layout: resultado de calcularLayout;
 * origem: {x, y} em mm na página; dados: { avaliacaoNome, avaliacao, aluno, alunoNome, turma, rodape, exemplo }
 */
export function desenharCartao(doc, layout, origem, dados) {
  const P = (u, v) => [origem.x + u, origem.y + v];
  const M = MEDIDAS;

  // Quadrados de alinhamento
  doc.setFillColor(0);
  for (const m of layout.marcadores) {
    const [x, y] = P(m.u, m.v);
    const s = layout.tamanhoMarcador;
    doc.rect(x - s / 2, y - s / 2, s, s, "F");
  }

  // Cabeçalho com identificação impressa
  doc.setTextColor(0);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text(caber(doc, `Avaliação: ${dados.avaliacaoNome}`, LARGURA_TEXTO, 7), ...P(8, 3));
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text(caber(doc, dados.alunoNome, LARGURA_TEXTO, 9), ...P(8, 10.5));
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(caber(doc, `ID ${dados.aluno}    Turma ${dados.turma}`, LARGURA_TEXTO, 7), ...P(8, 16));
  doc.setDrawColor(CINZA_CONTORNO);
  doc.setLineWidth(0.2);
  doc.line(...P(8, 19.5), ...P(140, 19.5));
  doc.setFontSize(7);
  doc.setTextColor(90);
  doc.text("Preencha toda a bolinha com caneta azul ou preta.", ...P(8, 23));

  // QR Code
  desenharQR(doc, conteudoQR({ ...dados, versoes: layout.bolinhas.filter((b) => b.questao === "versao").map((b) => b.valor).join("") || undefined, versoesNoFim: dados.versoesNoFim }), ...P(layout.qr.u, layout.qr.v), layout.qr.tamanho);

  // Linhas de questões
  for (const linha of layout.linhas) {
    const [x, y] = P(linha.u, linha.v);
    doc.setTextColor(0);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.text(String(linha.questao), x + M.larguraNumero - 1.2, y + 1, { align: "right" });
    if (linha.tipo === "numero") {
      // etiqueta no lugar das bolinhas, como na folha do PAS
      doc.setFillColor(60);
      doc.roundedRect(x + M.larguraNumero, y - 2.3, 15, 4.6, 0.8, 0.8, "F");
      doc.setTextColor(255);
      doc.setFontSize(7);
      doc.text("Tipo B", x + M.larguraNumero + 7.5, y + 0.9, { align: "center" });
    }
  }

  // Bolinhas de letras (questões e versão)
  for (const b of layout.bolinhas) {
    if (b.coluna) continue; // bolinhas do tipo B são desenhadas com o bloco
    bolinha(doc, ...P(b.u, b.v), b.valor, layout.raioBolinha);
  }

  // Campo de versão da prova
  if (layout.versao) {
    const [x, y] = P(layout.versao.u, layout.versao.v);
    doc.setTextColor(0);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.text("Tipo de prova", x, y - 1);
    doc.setDrawColor(CINZA_CONTORNO);
    doc.rect(x, y, layout.versao.largura, layout.versao.altura);
  }

  // Blocos do tipo B
  for (const bloco of layout.blocosNumericos) {
    const [x, y] = P(bloco.u, bloco.v);
    doc.setDrawColor(CINZA_CONTORNO);
    doc.setLineWidth(0.2);
    doc.rect(x, y, bloco.largura, bloco.altura);
    doc.setFillColor(60);
    doc.rect(x, y, bloco.largura, 5, "F");
    doc.setTextColor(255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.text(`Questão ${bloco.questao}`, x + bloco.largura / 2, y + 3.6, { align: "center" });
    doc.setTextColor(0);
    doc.setFontSize(7);
    ["C", "D", "U"].forEach((r, k) => {
      doc.text(r, x + 2 + M.raioBolinha + k * M.passoBolinha, y + 8.6, { align: "center" });
    });
    for (const b of layout.bolinhas) {
      if (b.questao === bloco.questao && b.coluna) {
        bolinha(doc, ...P(b.u, b.v), b.valor, layout.raioBolinha);
      }
    }
  }

  // Rodapé
  if (dados.rodape) {
    doc.setTextColor(120);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.5);
    doc.text(caber(doc, dados.rodape, layout.largura - 12, 5), ...P(layout.largura / 2, layout.altura + 1), { align: "center" });
  }
}

/** Um texto comprido diminui de letra até caber; no menor tamanho, é cortado. Nunca chega ao QR Code. */
function caber(doc, texto, largura, menor) {
  let tamanho = doc.getFontSize();
  while (doc.getTextWidth(texto) > largura && tamanho > menor) doc.setFontSize(tamanho = Math.max(menor, tamanho - 0.5));
  if (doc.getTextWidth(texto) <= largura) return texto;
  while (doc.getTextWidth(`${texto}...`) > largura) texto = texto.slice(0, -1);
  return `${texto.trimEnd()}...`;
}

function bolinha(doc, x, y, rotulo, r) {
  doc.setDrawColor(CINZA_CONTORNO);
  doc.setLineWidth(0.2);
  doc.circle(x, y, r, "S");
  doc.setTextColor(CINZA_LETRA);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(5.5);
  doc.text(rotulo, x, y + 0.7, { align: "center" });
}

function desenharQR(doc, texto, x, y, tamanho) {
  const qr = qrcode(0, "M");
  qr.addData(texto);
  qr.make();
  const n = qr.getModuleCount();
  const margem = 2; // zona clara em volta, necessária para leitura
  const passo = tamanho / (n + 2 * margem);
  doc.setFillColor(0);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (qr.isDark(i, j)) {
        // leve sobreposição evita frestas brancas entre os módulos
        doc.rect(x + (j + margem) * passo, y + (i + margem) * passo, passo + 0.02, passo + 0.02, "F");
      }
    }
  }
}

/** Linha tracejada de corte entre os cartões da mesma folha. */
export function desenharLinhaCorte(doc, y, largura) {
  doc.setDrawColor(170);
  doc.setLineWidth(0.2);
  doc.setLineDashPattern([2, 2], 0);
  doc.line(5, y, largura - 5, y);
  doc.setLineDashPattern([], 0);
}
