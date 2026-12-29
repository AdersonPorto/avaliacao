// Tela "Relatórios": acertos, erros e brancos de cada questão numa turma e, ao tocar
// na questão, quantos alunos marcaram cada alternativa.
import { maisMarcadas, numeroCurto, resultadoPorQuestao, situacaoDaTurma } from "../src/relatorio.js";
import { VARIAS } from "../src/revisao.js";
import { questoesDe } from "../src/modelos.js";
import { criarEscolha, esc } from "./texto.js";

const PARTES = [["certos", "Acertos"], ["erros", "Erros"], ["brancos", "Em branco"], ["conferir", "A conferir"]];
const porcento = (n, total) => `${Math.round((100 * n) / total)}%`;
const cartoesTexto = (n) => `${n} ${n === 1 ? "cartão" : "cartões"}`;

export function criarTelaRelatorios({ caixa, cadastro, leituras, escolha, irParaNotas }) {
  let tipo = null; // um tipo de prova, ou null para todos
  let ordem = "cartao";

  return function mostrar() {
    const campos = criarEscolha(cadastro, escolha, mostrar);
    if (!campos) {
      caixa.innerHTML = `<p class="dados">Cadastre uma prova e uma turma em "Turmas e provas" para ver os relatórios aqui.</p>`;
      return;
    }
    const { prova, turma } = escolha;
    const linhas = questoesDe(prova.codigo);
    const itens = situacaoDaTurma(turma, prova, leituras, linhas);
    let r = resultadoPorQuestao(itens, linhas, tipo);
    if (tipo && !r.tipos.includes(tipo)) { tipo = null; r = resultadoPorQuestao(itens, linhas); }
    const lidos = itens.filter((s) => s.lida).length;
    const semCartao = itens.length - lidos;

    caixa.innerHTML = `
      <p><b>${lidos} de ${itens.length}</b> cartões lidos${semCartao ? ` · <b>${semCartao}</b> sem cartão, fora das contas` : ""} · <button class="ligacao" type="button">ver as notas</button></p>
      ${r.fora.length ? `<details class="fora"><summary>${cartoesTexto(r.fora.length)} lido${r.fora.length === 1 ? "" : "s"} fora das contas</summary>
        <ul class="lista">${r.fora.map((f) => `<li>${esc(f.aluno.nome)}: ${esc(f.motivo)}</li>`).join("")}</ul></details>` : ""}
      <div class="resultado"></div>`;
    caixa.prepend(campos);
    caixa.querySelector(".ligacao").addEventListener("click", irParaNotas);

    const resultado = caixa.querySelector(".resultado");
    if (!r.cartoes) {
      resultado.innerHTML = `<p class="dados">Ainda não há cartão desta turma com nota nesta prova.</p>`;
      return;
    }
    const temConferir = r.questoes.some((q) => q.conferir);
    resultado.innerHTML = `
      <div class="campos">
        <label>Tipo de prova<select class="qual-tipo"><option value="">Todos (${r.tipos.map(esc).join(", ")})</option>${r.tipos.map((t) => `<option${t === tipo ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></label>
        <label>Ordem das questões<select class="qual-ordem"><option value="cartao">Do cartão</option><option value="dificeis"${ordem === "dificeis" ? " selected" : ""}>Menos acertos primeiro</option></select></label>
      </div>
      ${!tipo && r.tipos.length > 1 ? `<p class="dados">Todos os tipos somados: só vale se a questão 1 for a mesma em todos eles, e assim por diante. Se a ordem das questões muda, escolha um tipo.</p>` : ""}
      <h2 class="secao">Resultado por questão <span class="dados">${cartoesTexto(r.cartoes)}</span></h2>
      <p class="legenda-barras">${PARTES.filter(([p]) => p !== "conferir" || temConferir).map(([p, nome]) => `<span><i class="${p}"></i>${nome}</span>`).join("")}</p>
      ${temConferir ? `<p class="dados">"A conferir" são respostas com dúvida pendente. Elas só entram na porcentagem depois da revisão.</p>` : ""}
      <p class="dados">Toque numa questão para ver as alternativas marcadas.</p>
      <div class="questoes"></div>`;
    resultado.querySelector(".qual-tipo").addEventListener("change", (e) => { tipo = e.target.value || null; mostrar(); });
    resultado.querySelector(".qual-ordem").addEventListener("change", (e) => { ordem = e.target.value; mostrar(); });

    const taxa = (q) => (q.validos ? q.certos / q.validos : 2); // sem resposta válida, vai para o fim
    const lista = ordem === "dificeis" ? r.questoes.toSorted((a, b) => taxa(a) - taxa(b)) : r.questoes;
    resultado.querySelector(".questoes").innerHTML = lista.map(questaoEmHtml).join("");
  };
}

function questaoEmHtml(q) {
  const total = q.validos + q.conferir;
  const texto = PARTES.filter(([p]) => q[p]).map(([p, nome]) => `${nome.toLowerCase()}: ${q[p]}`).join(", ");
  const barra = PARTES.filter(([p]) => q[p]).map(([p, nome]) => `<i class="${p}" style="flex-grow:${q[p]}" title="${nome}: ${q[p]} de ${total}"></i>`).join("");
  return `<details class="por-questao"><summary><b>${q.questao}</b><span class="barra" role="img" aria-label="${texto}">${barra}</span>
      <span class="taxa">${q.validos ? `<b>${porcento(q.certos, q.validos)}</b> <span class="dados">${q.certos} de ${q.validos}</span>` : `<span class="dados">a conferir</span>`}</span></summary>
    <div class="detalhe"><p>Questão ${q.questao}: ${texto}.</p>${q.linha.tipo === "numero" ? numerosEmHtml(q) : letrasEmHtml(q)}</div></details>`;
}

const celula = (n, certa, mais) => `<td class="${[certa && "certo", mais && "mais"].filter(Boolean).join(" ")}">${n || "–"}${certa ? " ✓" : ""}</td>`;

function letrasEmHtml(q) {
  const letras = [...q.linha.letras];
  return `<div class="rolar"><table class="alternativas"><tr><th>Tipo</th>${letras.map((l) => `<th>${l}</th>`).join("")}<th>Branco</th><th>Mais de uma</th></tr>
    ${q.porTipo.map((t) => {
      const mais = maisMarcadas(t);
      const quantos = (x) => t.respostas.get(x) ?? 0;
      return `<tr><td>${esc(t.tipo)}</td>${letras.map((l) => celula(quantos(l), l === t.gabarito, mais.includes(l))).join("")}${celula(quantos(""))}${celula(quantos(VARIAS))}</tr>`;
    }).join("")}</table></div><p class="dados">✓ resposta certa · fundo: a mais marcada</p>`;
}

/** Tipo B: são mil respostas possíveis, então só aparecem as que alguém marcou, da mais comum para a menos. */
function numerosEmHtml(q) {
  return `<div class="rolar"><table class="alternativas"><tr><th>Tipo</th><th>Certa</th><th>Respostas marcadas</th></tr>
    ${q.porTipo.map((t) => {
      const curtas = new Map(); // "1?7" pode juntar respostas incompletas diferentes
      for (const [x, n] of t.respostas) { const c = x ? numeroCurto(x) : "em branco"; curtas.set(c, (curtas.get(c) ?? 0) + n); }
      const lista = [...curtas].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      return `<tr><td>${esc(t.tipo)}</td><td class="certo">${esc(t.gabarito)}</td><td>${lista.map(([x, n]) => (x === t.gabarito ? `<span class="certo">${esc(x)} ✓ (${n})</span>` : `${esc(x)} (${n})`)).join(" · ") || "–"}</td></tr>`;
    }).join("")}</table></div><p class="dados">? = coluna vazia ou com mais de uma marca</p>`;
}
