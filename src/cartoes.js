// Os cartões de uma turma em PDF, dois por folha A4. Só o desenho, sem tela: funciona
// igual no navegador e no Node. Quem chama entrega o jsPDF.
import { FORMATO_MEIO_A4 } from "./layout.js";
import { layoutDoModelo } from "./modelos.js";
import { LETRAS, conteudoQR } from "./qr.js";
import { desenharCartao, desenharLinhaCorte } from "./desenhar-pdf.js";

// Até 14 letras o QR Code fica no menor desenho, o que foi testado no papel. Um
// texto maior deixaria os quadradinhos mais finos e difíceis de ler.
const MAX_QR = 14;

const versoesDe = (prova) => LETRAS.slice(0, prova.versoes.length);
const qrDe = (prova, aluno) => conteudoQR({ avaliacao: prova.codigo, aluno: aluno.id, versoes: versoesDe(prova), versoesNoFim: true });

/** O que impede de gerar os cartões, em frases para o professor. Lista vazia: tudo certo. */
export function impedimentos(prova, alunos) {
  if (!prova.codigo) return ["A prova está sem código."];
  if (!/^[A-Za-z0-9]+$/.test(prova.codigo)) return [`O código da prova (${prova.codigo}) não cabe no QR Code. Crie uma prova nova para gerar os cartões.`];
  const ruins = alunos.filter((a) => !/^[A-Za-z0-9._-]+$/.test(a.id) || qrDe(prova, a).length > MAX_QR);
  if (!ruins.length) return [];
  const limite = MAX_QR - qrDe(prova, { id: "" }).length;
  return [limite < 1 ? `O código da prova (${prova.codigo}) não cabe no QR Code. Crie uma prova nova para gerar os cartões.`
    : `Estes IDs não cabem no QR Code: ${ruins.slice(0, 5).map((a) => a.id).join(", ")}${ruins.length > 5 ? ` e mais ${ruins.length - 5}` : ""}. Use até ${limite} letras sem acento ou números.`];
}

/** Desenha os cartões dos alunos, na ordem da lista, e devolve o documento jsPDF. */
export function gerarCartoes(jsPDF, { prova, turma, alunos }) {
  const [problema] = impedimentos(prova, alunos);
  if (problema) throw new Error(problema);
  const versoes = versoesDe(prova);
  const layout = layoutDoModelo(prova.codigo, { versoes, versoesNoFim: true });
  const formato = FORMATO_MEIO_A4, n = formato.cartoesPorPagina;
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  alunos.forEach((aluno, i) => {
    if (i && i % n === 0) doc.addPage();
    if (i % n === 0) desenharLinhaCorte(doc, formato.paginaAltura / 2, formato.paginaLargura);
    desenharCartao(doc, layout, formato.origens[i % n], {
      avaliacaoNome: prova.nome, avaliacao: prova.codigo, versoesNoFim: true,
      aluno: aluno.id, alunoNome: aluno.nome, turma: turma.nome,
      rodape: `Prova ${prova.codigo} · ${layout.linhas.length} questões · ${versoes.length === 1 ? "tipo A" : `tipos A a ${versoes.at(-1)}`} · layout v${layout.versaoLayout}`,
    });
  });
  return doc;
}
