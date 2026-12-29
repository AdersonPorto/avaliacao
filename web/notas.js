// Tela "Notas": a nota de cada aluno de uma turma numa prova, os cartões que
// faltam e o que ainda precisa ser conferido. Com dúvidas por revisar, a nota é
// provisória e não entra na média.
import { calcularNota, leiturasDivergem } from "../src/nota.js";
import { pendentesDe, valoresFinais } from "../src/revisao.js";
import { separarQR } from "../src/qr.js";
import { questoesDe } from "../src/modelos.js";
import { esc, comVirgula } from "./texto.js";

export function criarTelaNotas({ caixa, cadastro, leituras, revisar }) {
  let prova = null, turma = null; // escolhas, mantidas enquanto a página está aberta

  return function mostrar() {
    const { provas, turmas } = cadastro;
    if (!provas.length || !turmas.length) {
      caixa.innerHTML = `<p class="dados">Cadastre uma prova e uma turma em "Turmas e provas" para ver as notas aqui.</p>`;
      return;
    }
    if (!provas.includes(prova)) prova = provas[0];
    if (!turmas.includes(turma)) turma = turmas[0];

    // leituras desta prova, por aluno, da mais antiga para a mais nova
    const porAluno = new Map();
    for (const l of leituras) {
      const qr = separarQR(l.qr);
      if (qr?.avaliacao !== prova.codigo) continue;
      if (!porAluno.has(qr.aluno)) porAluno.set(qr.aluno, []);
      porAluno.get(qr.aluno).push(l);
    }
    const linha = (nome, lista) => {
      if (!lista) return { html: `<tr class="falta"><td>${esc(nome)}</td><td>—</td><td>—</td><td>—</td><td>sem cartão lido</td></tr>` };
      const ultima = lista.at(-1);
      const r = calcularNota(ultima, prova, questoesDe(prova.codigo));
      const obs = [];
      if (r.nota === null) obs.push(r.motivo);
      const duvidas = pendentesDe(ultima).length;
      const provisoria = r.nota !== null && duvidas > 0;
      if (leiturasDivergem(lista)) obs.push(`${lista.length} leituras diferentes; vale a última`);
      const botao = duvidas ? `<button class="botao secundario pequeno revisar" type="button" data-leitura="${leituras.indexOf(ultima)}">Revisar ${duvidas} ${duvidas === 1 ? "dúvida" : "dúvidas"}</button>` : "";
      return { r, provisoria, pendente: obs.length > 0 || duvidas > 0, html: `<tr><td>${esc(nome)}</td><td>${esc(valoresFinais(ultima).versao || "—")}</td><td>${r.nota === null ? "—" : `${r.acertos}/${r.total}`}</td>
        <td><b>${r.nota === null ? "—" : comVirgula(r.nota)}</b>${provisoria ? `<br><span class="dados">provisória</span>` : ""}</td><td class="${obs.length ? "aviso" : ""}">${esc(obs.join("; "))}${obs.length && botao ? "<br>" : ""}${botao}</td></tr>` };
    };

    const itens = turma.alunos.map((a) => linha(a.nome, porAluno.get(a.id)));
    const notas = itens.filter((i) => i.r && i.r.nota !== null && !i.provisoria).map((i) => i.r.nota);
    const lidos = itens.filter((i) => i.r).length;
    const pendentes = itens.filter((i) => i.pendente).length;
    const estranhos = [...porAluno.keys()].filter((id) => !cadastro.acharAluno(id));
    const opcoes = (lista, atual) => lista.map((x, i) => `<option value="${i}"${x === atual ? " selected" : ""}>${esc(x.nome || "sem nome")}</option>`).join("");

    caixa.innerHTML = `
      <div class="campos"><label>Prova<select class="qual-prova">${opcoes(provas, prova)}</select></label>
        <label>Turma<select class="qual-turma">${opcoes(turmas, turma)}</select></label></div>
      <p><b>${lidos} de ${turma.alunos.length}</b> cartões lidos · <b>${notas.length}</b> com nota final${notas.length ? ` · média <b>${comVirgula(notas.reduce((s, x) => s + x, 0) / notas.length)}</b> de ${comVirgula(prova.valor)}` : ""}${pendentes ? ` · <b>${pendentes}</b> para conferir` : ""}</p>
      <div class="rolar"><table class="notas"><tr><th>Aluno</th><th>Tipo</th><th>Acertos</th><th>Nota</th><th>Situação</th></tr>${itens.map((i) => i.html).join("")}</table></div>
      ${estranhos.length ? `<h2 class="secao">Cartões de alunos que não estão em nenhuma turma</h2>
        <div class="rolar"><table class="notas"><tr><th>ID</th><th>Tipo</th><th>Acertos</th><th>Nota</th><th>Situação</th></tr>${estranhos.map((id) => linha(id, porAluno.get(id)).html).join("")}</table></div>` : ""}`;
    for (const b of caixa.querySelectorAll(".revisar")) b.addEventListener("click", () => revisar(leituras[b.dataset.leitura]));
    caixa.querySelector(".qual-prova").addEventListener("change", (e) => { prova = provas[e.target.value]; mostrar(); });
    caixa.querySelector(".qual-turma").addEventListener("change", (e) => { turma = turmas[e.target.value]; mostrar(); });
  };
}
