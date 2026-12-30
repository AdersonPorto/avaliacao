// Relatórios da turma: situação de cada aluno, resultado de cada questão e as listas
// para baixar. Só contas, sem tela: funciona igual no navegador e no Node.
import { calcularNota, leiturasDivergem } from "./nota.js";
import { colunasDe, pendentesDe, valoresFinais, VARIAS } from "./revisao.js";
import { separarQR } from "./qr.js";

/** As leituras de uma prova por aluno, da mais antiga para a mais nova: Map(id → [leitura]). */
export function leiturasPorAluno(leituras, prova) {
  const porAluno = new Map();
  for (const l of leituras) {
    const qr = separarQR(l.qr);
    if (qr?.avaliacao !== prova.codigo) continue;
    if (!porAluno.has(qr.aluno)) porAluno.set(qr.aluno, []);
    porAluno.get(qr.aluno).push(l);
  }
  return porAluno;
}

/**
 * A situação de um aluno na prova. Sem cartão lido, só { aluno, lida: false }. Senão:
 *   leitura      a última, que é a que vale
 *   r            o resultado de calcularNota
 *   duvidas      quantas ainda esperam a revisão; com alguma, a nota é provisória
 *   obs          o que impede a nota ou precisa ser conferido
 */
export function situacaoDoAluno(aluno, lista, prova, linhas) {
  if (!lista?.length) return { aluno, lida: false };
  const leitura = lista.at(-1);
  const r = calcularNota(leitura, prova, linhas);
  const duvidas = pendentesDe(leitura).length;
  const obs = [];
  if (r.nota === null) obs.push(r.motivo);
  if (leiturasDivergem(lista)) obs.push(`${lista.length} leituras diferentes; vale a última`);
  return { aluno, lida: true, leitura, versao: valoresFinais(leitura).versao, r, duvidas, obs, provisoria: r.nota !== null && duvidas > 0, final: r.nota !== null && !duvidas };
}

export function situacaoDaTurma(turma, prova, leituras, linhas) {
  const porAluno = leiturasPorAluno(leituras, prova);
  return turma.alunos.map((a) => situacaoDoAluno(a, porAluno.get(a.id), prova, linhas));
}

/** Por que um cartão lido não entra nas contas por questão, ou null se entra. */
function motivoFora(s) {
  if (s.r.nota === null) return s.r.motivo;
  // sem certeza do tipo, não se sabe com qual gabarito comparar
  return s.r.conferir.includes("versao") ? "tipo de prova a conferir" : null;
}

/**
 * Resultado de cada questão, contando um cartão por aluno (a última leitura).
 * "versao" limita a um tipo de prova; null junta todos.
 * Devolve { cartoes, fora, tipos, questoes }:
 *   fora       [{ aluno, motivo }]: cartões lidos que não entram na conta
 *   tipos      os tipos de prova dos cartões contados, em ordem
 *   questoes   [{ questao, linha, certos, erros, brancos, conferir, validos, porTipo }]
 * "conferir" são as respostas com dúvida pendente: ficam fora dos válidos até a revisão.
 * porTipo = [{ tipo, gabarito, respostas: Map(resposta → quantos), validos }], porque a mesma
 * letra não é a mesma alternativa em tipos de prova diferentes. Marcação dupla vira VARIAS.
 */
export function resultadoPorQuestao(situacoes, linhas, versao = null) {
  const lidas = situacoes.filter((s) => s.lida);
  const fora = lidas.map((s) => ({ aluno: s.aluno, motivo: motivoFora(s) })).filter((x) => x.motivo);
  const contam = lidas.filter((s) => !motivoFora(s));
  const tipos = [...new Set(contam.map((s) => s.versao))].sort();
  const usados = versao ? contam.filter((s) => s.versao === versao) : contam;
  const questoes = linhas.map((linha) => {
    const q = { questao: linha.questao, linha, certos: 0, erros: 0, brancos: 0, conferir: 0, validos: 0, porTipo: [] };
    for (const s of usados) {
      let t = q.porTipo.find((x) => x.tipo === s.versao);
      if (!t) q.porTipo.push(t = { tipo: s.versao, gabarito: s.r.questoes[linha.questao].gabarito, respostas: new Map(), validos: 0 });
      if (s.r.conferir.includes(String(linha.questao))) { q.conferir++; continue; }
      const resposta = valoresFinais(s.leitura).respostas[linha.questao] || "";
      q.validos++; t.validos++;
      if (s.r.questoes[linha.questao].certo) q.certos++;
      else if (!resposta) q.brancos++;
      else q.erros++;
      const chave = linha.tipo !== "numero" && resposta.length > 1 ? VARIAS : resposta;
      t.respostas.set(chave, (t.respostas.get(chave) ?? 0) + 1);
    }
    q.porTipo.sort((a, b) => (a.tipo < b.tipo ? -1 : 1));
    return q;
  });
  return { cartoes: usados.length, fora, tipos, questoes };
}

/** As respostas mais marcadas de um tipo de prova (mais de uma, se empatam). Branco e marcação dupla não contam. */
export function maisMarcadas({ respostas }) {
  const marcas = [...respostas].filter(([r]) => r && r !== VARIAS);
  const maior = Math.max(0, ...marcas.map(([, n]) => n));
  return marcas.filter(([, n]) => n === maior).map(([r]) => r).sort();
}

/** Resposta do tipo B em poucas letras: "0?7" quando falta uma coluna ou ela tem mais de uma marca. */
export const numeroCurto = (resposta) => colunasDe(resposta).map((c) => (c === "" || c === VARIAS ? "?" : c)).join("");

// ---------- Listas para baixar ----------

/** Um campo do CSV. Texto que começa como fórmula ganha um apóstrofo, para a planilha não o executar. */
function campo(x) {
  if (typeof x === "number") return String(x).replace(".", ",");
  const t = /^[=+\-@\t\r]/.test(x) ? `'${x}` : x;
  return /[;"\r\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t;
}

/** CSV com ponto e vírgula e vírgula decimal, como o Excel e o Google Planilhas em português esperam. */
export const paraCSV = (tabela) => "\uFEFF" + tabela.map((l) => l.map(campo).join(";")).join("\r\n") + "\r\n";

const duvidasPorExtenso = (n) => `${n} ${n === 1 ? "dúvida" : "dúvidas"}`;

/**
 * A lista de notas. Só a nota final vai para a coluna "Nota": a provisória fica
 * escrita na situação, para ninguém lançar por engano uma nota que ainda pode mudar.
 */
export function tabelaDeNotas(situacoes, turma, prova) {
  const nota = (n) => n.toFixed(2).replace(".", ",");
  return [
    ["ID", "Aluno", "Turma", "Prova", "Tipo de prova", "Acertos", "Questões", "Nota", "Vale", "Situação", "Chamada"],
    ...situacoes.map((s) => {
      const inicio = [s.aluno.id, s.aluno.nome, turma.nome, prova.nome];
      if (!s.lida) return [...inicio, "", "", "", "", prova.valor, "sem cartão lido", s.aluno.chamada ?? ""];
      const obs = [...s.obs];
      if (s.provisoria) obs.unshift(`nota provisória ${nota(s.r.nota)}: falta revisar ${duvidasPorExtenso(s.duvidas)}`);
      const com = s.r.nota !== null;
      return [...inicio, s.versao, com ? s.r.acertos : "", com ? s.r.total : "", s.final ? s.r.nota : "", prova.valor, obs.join("; ") || "nota final", s.aluno.chamada ?? ""];
    }),
  ];
}
