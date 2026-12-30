// Tela "Notas": a nota de cada aluno de uma turma numa prova, os cartões que
// faltam e o que ainda precisa ser conferido. Com dúvidas por revisar, a nota é
// provisória e não entra na média.
import { leiturasPorAluno, paraCSV, situacaoDaTurma, situacaoDoAluno, tabelaDeNotas } from "../src/relatorio.js";
import { questoesDe } from "../src/modelos.js";
import { baixar, compartilhar, criarEscolha, esc, comVirgula } from "./texto.js";

/** escolha: a prova e a turma escolhidas, as mesmas na tela "Relatórios". */
export function criarTelaNotas({ caixa, cadastro, leituras, revisar, escolha, irParaPlanilha }) {
  return function mostrar() {
    const campos = criarEscolha(cadastro, escolha, mostrar);
    if (!campos) {
      caixa.innerHTML = `<p class="dados">Cadastre uma prova e uma turma em "Turmas e provas" para ver as notas aqui. As leituras feitas no celular chegam pelo botão "Abrir leituras do celular", em "Ler cartões".</p>
        <p>Já tem uma lista de notas em CSV? <button class="ligacao lancar" type="button">Abrir a lista</button></p>`;
      caixa.querySelector(".lancar").addEventListener("click", irParaPlanilha);
      return;
    }
    const { prova, turma } = escolha;
    const linhas = questoesDe(prova.codigo);
    const linha = (s, nome) => {
      if (!s.lida) return `<tr class="falta"><td>${esc(nome)}</td><td>—</td><td>—</td><td>—</td><td>sem cartão lido</td></tr>`;
      const { r, obs, duvidas } = s;
      const botao = duvidas ? `<button class="botao secundario pequeno revisar" type="button" data-leitura="${leituras.indexOf(s.leitura)}">Revisar ${duvidas} ${duvidas === 1 ? "dúvida" : "dúvidas"}</button>` : "";
      return `<tr><td>${esc(nome)}</td><td>${esc(s.versao || "—")}</td><td>${r.nota === null ? "—" : `${r.acertos}/${r.total}`}</td>
        <td><b>${r.nota === null ? "—" : comVirgula(r.nota)}</b>${s.provisoria ? `<br><span class="dados">provisória</span>` : ""}</td><td class="${obs.length ? "aviso" : ""}">${esc(obs.join("; "))}${obs.length && botao ? "<br>" : ""}${botao}</td></tr>`;
    };

    const itens = situacaoDaTurma(turma, prova, leituras, linhas);
    const notas = itens.filter((s) => s.final).map((s) => s.r.nota);
    const lidos = itens.filter((s) => s.lida).length;
    const pendentes = itens.filter((s) => s.lida && (s.obs.length || s.duvidas)).length;
    const estranhos = [...leiturasPorAluno(leituras, prova)].filter(([id]) => !cadastro.acharAluno(id));

    caixa.innerHTML = `
      <p><b>${lidos} de ${turma.alunos.length}</b> cartões lidos · <b>${notas.length}</b> com nota final${notas.length ? ` · média <b>${comVirgula(notas.reduce((s, x) => s + x, 0) / notas.length)}</b> de ${comVirgula(prova.valor)}` : ""}${pendentes ? ` · <b>${pendentes}</b> para conferir` : ""}</p>
      <div class="botoes-linha"><button class="botao pequeno lancar" type="button">Lançar na planilha</button>
        <button class="botao secundario pequeno enviar" type="button">Enviar lista de notas</button>
        <button class="botao secundario pequeno baixar" type="button">Baixar lista de notas</button>
        <span class="dados">A lista é um CSV, com nomes e notas. Nota provisória fica só na coluna "Situação".</span></div>
      <div class="rolar"><table class="notas"><tr><th>Aluno</th><th>Tipo</th><th>Acertos</th><th>Nota</th><th>Situação</th></tr>${itens.map((s) => linha(s, s.aluno.nome)).join("")}</table></div>
      ${estranhos.length ? `<h2 class="secao">Cartões de alunos que não estão em nenhuma turma</h2>
        <div class="rolar"><table class="notas"><tr><th>ID</th><th>Tipo</th><th>Acertos</th><th>Nota</th><th>Situação</th></tr>${estranhos.map(([id, lista]) => linha(situacaoDoAluno({ id }, lista, prova, linhas), id)).join("")}</table></div>` : ""}`;
    caixa.prepend(campos);
    for (const b of caixa.querySelectorAll(".revisar")) b.addEventListener("click", () => revisar(leituras[b.dataset.leitura]));
    caixa.querySelector(".lancar").addEventListener("click", irParaPlanilha);
    const arquivo = () => [`notas ${prova.nome} ${turma.nome}.csv`, paraCSV(tabelaDeNotas(itens, turma, prova))];
    caixa.querySelector(".baixar").addEventListener("click", () => baixar(...arquivo()));
    caixa.querySelector(".enviar").addEventListener("click", () => compartilhar(...arquivo()));
  };
}
