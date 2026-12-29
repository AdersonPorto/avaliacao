// Regras da nota: compara as respostas lidas com o gabarito do tipo de prova
// marcado no cartão. Só contas, sem tela: funciona igual no navegador e no Node.
//
// prova = {
//   codigo: "T001"                       código que vai no QR Code dos cartões
//   nome, valor: 4                       quanto vale a prova inteira
//   pesos: { CE: 1, ABCD: 2, ... }       pontos de cada questão, pelo formato
//   versoes: [ { nome: "A", gabarito: { 1: "C", ..., 29: "007" } }, ... ]   de 1 a 26
// }
import { LETRAS } from "./qr.js";
import { pendentesDe, valoresFinais } from "./revisao.js";

/** Nome do tipo de prova pela posição: A, B, ..., Z. */
export const nomeVersao = (i) => LETRAS[i];
export const MAX_VERSOES = LETRAS.length; // o cartão marca o tipo com uma letra só

/** Formato de uma questão da planta: "CE", "ABCD", "ABCDE" ou "numero". */
export const formatoDe = (linha) => (linha.tipo === "numero" ? "numero" : linha.letras);

export const NOME_FORMATO = {
  CE: "Certo ou errado (tipo A)",
  numero: "Número de 000 a 999 (tipo B)",
  ABCD: "Alternativas A a D (tipo C)",
  ABCDE: "Alternativas A a E",
};

// O professor costuma dar 1 ponto ao tipo A e 2 ao tipo C; os outros são só um começo.
const PESO_INICIAL = { CE: 1 };
export const pesosIniciais = (linhas) => Object.fromEntries(linhas.map((l) => [formatoDe(l), PESO_INICIAL[formatoDe(l)] ?? 2]));

/** Questões ainda sem resposta no gabarito de um tipo de prova. */
export const faltamNoGabarito = (versao, linhas) => linhas.filter((l) => !versao.gabarito[l.questao]).map((l) => l.questao);

/**
 * Nota de uma leitura. Sem erro silencioso: quando não dá para ter certeza da
 * nota, devolve { nota: null, motivo }. Senão, devolve { nota, pontos, maximo,
 * acertos, total, questoes, conferir }, em que "conferir" são as questões com
 * dúvida que o professor ainda não revisou: enquanto houver alguma, a nota é
 * provisória. As já revisadas contam como o professor decidiu.
 * Branco, marcação dupla e coluna vazia valem zero; erro não desconta.
 */
export function calcularNota(leitura, prova, linhas) {
  const semNota = (motivo) => ({ nota: null, motivo });
  const lido = valoresFinais(leitura);
  if (!lido.versao) return semNota("tipo de prova em branco");
  const versao = prova.versoes.find((v) => v.nome === lido.versao);
  if (!versao) {
    // "AB" pode ser marcação dupla: o cartão só tem letras sozinhas
    return semNota(lido.versao.length > 1 ? `mais de um tipo de prova marcado (${[...lido.versao].join(" e ")})` : `a prova não tem o tipo ${lido.versao}`);
  }
  const faltam = faltamNoGabarito(versao, linhas);
  if (faltam.length) return semNota(`gabarito do tipo ${versao.nome} incompleto`);

  let pontos = 0, maximo = 0, acertos = 0;
  const questoes = {};
  for (const l of linhas) {
    const peso = prova.pesos[formatoDe(l)] ?? 0;
    const certo = lido.respostas[l.questao] === versao.gabarito[l.questao];
    maximo += peso;
    if (certo) { pontos += peso; acertos++; }
    questoes[l.questao] = { gabarito: versao.gabarito[l.questao], certo, pontos: certo ? peso : 0 };
  }
  if (!(maximo > 0)) return semNota("os pontos das questões somam zero");
  return {
    nota: arredondar((pontos * prova.valor) / maximo),
    pontos, maximo, acertos, total: linhas.length, questoes,
    conferir: pendentesDe(leitura).map((d) => d.questao),
  };
}

/** Duas casas, com a metade para cima (2,345 → 2,35). */
const arredondar = (x) => Math.round(x * 100 + 1e-7) / 100;

/** As leituras do mesmo cartão dizem coisas diferentes (contando a revisão)? */
export function leiturasDivergem(leituras) {
  const resumo = (l) => {
    const { versao, respostas } = valoresFinais(l);
    return JSON.stringify([versao, Object.entries(respostas).sort()]);
  };
  return new Set(leituras.map(resumo)).size > 1;
}

/**
 * Lê a lista de alunos colada: uma linha por aluno, ID e nome separados por
 * ponto e vírgula, tabulação (como sai de uma planilha) ou espaço. Depois do nome
 * pode vir "; número da chamada", que separa homônimos na planilha da escola.
 * Devolve { alunos, erros }.
 */
export function lerListaAlunos(texto) {
  const alunos = [], erros = [], vistos = new Set(), chamadas = new Set();
  texto.split(/\r?\n/).forEach((linha, i) => {
    if (!linha.trim()) return;
    const m = linha.trim().match(/^([^\s;|]+)(?:\s*[;\t]\s*|\s+)(\S.*)$/);
    if (!m) return erros.push(`linha ${i + 1}: escreva o ID e o nome`);
    const id = m[1];
    const [, nome, chamada] = m[2].match(/^(.*?)(?:\s*[;\t]\s*(\d+))?[\s;]*$/);
    if (vistos.has(id)) return erros.push(`linha ${i + 1}: o ID ${id} está repetido`);
    vistos.add(id);
    if (chamada && chamadas.has(Number(chamada))) return erros.push(`linha ${i + 1}: a chamada ${chamada} está repetida`);
    if (chamada) chamadas.add(Number(chamada));
    alunos.push({ id, nome: nome.trim(), ...(chamada && { chamada }) });
  });
  return { alunos, erros };
}
