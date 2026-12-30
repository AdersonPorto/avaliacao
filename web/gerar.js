// Tela "Gerar cartões": o professor escolhe a prova, a turma e os alunos, e a página faz
// o PDF para imprimir, dois cartões por folha A4. Tudo acontece neste aparelho.
import { gerarCartoes, impedimentos } from "../src/cartoes.js";
import { questoesDe } from "../src/modelos.js";
import { faltamNoGabarito } from "../src/nota.js";
import { baixar, criarEscolha, esc } from "./texto.js";

const cartoesTexto = (n) => `${n} ${n === 1 ? "cartão" : "cartões"}`;

/** O jsPDF só é baixado aqui: quem usa a página para ler cartões não precisa dele. */
let carga = null;
function carregarJsPDF() {
  carga ??= new Promise((ok, falhou) => {
    const s = document.createElement("script");
    s.src = "vendor/jspdf.umd.min.js";
    s.onload = () => ok(window.jspdf.jsPDF);
    s.onerror = () => { carga = null; s.remove(); falhou(new Error("não consegui baixar uma parte da página; confira a internet")); };
    document.head.append(s);
  });
  return carga;
}

/** escolha: a prova e a turma escolhidas, as mesmas nas outras telas. */
export function criarTelaGerar({ caixa, cadastro, escolha, irParaCadastro }) {
  let fora = new Set(), de = null; // IDs desmarcados, e a turma a que pertencem
  let endereco = null; // o PDF pronto, enquanto está na tela

  return function mostrar() {
    descartar();
    const campos = criarEscolha(cadastro, escolha, mostrar);
    if (!campos) {
      caixa.innerHTML = `<p>Para gerar cartões, cadastre antes uma prova e uma turma.</p>
        <button class="botao cadastrar" type="button">Ir para Turmas e provas</button>`;
      caixa.querySelector(".cadastrar").addEventListener("click", irParaCadastro);
      return;
    }
    const { prova, turma } = escolha;
    if (de !== turma) { fora = new Set(); de = turma; }
    const linhas = questoesDe(prova.codigo);
    const tipos = prova.versoes.length;
    const incompletos = prova.versoes.filter((v) => faltamNoGabarito(v, linhas).length).length;

    caixa.innerHTML = `
      <div class="passo"><h2>O que vai no cartão</h2>
        <p><b>${linhas.length} questões</b> · ${tipos === 1 ? "um tipo de prova, <b>A</b>" : `tipos de prova de <b>A a ${esc(prova.versoes.at(-1).nome)}</b>`} · código <b>${esc(prova.codigo || "—")}</b></p>
        <p class="dados">Os tipos de prova impressos são os da tela "Turmas e provas". Se faltar algum, acrescente lá antes de imprimir.${incompletos ? " O gabarito pode ser completado depois da impressão." : ""}</p></div>
      <div class="passo"><h2>Alunos</h2>
        <details><summary>Escolher alunos</summary>
          <div class="botoes-linha"><button class="botao secundario pequeno todos" type="button">Marcar todos</button>
            <button class="botao secundario pequeno nenhum" type="button">Desmarcar todos</button></div>
          <div class="alunos">${turma.alunos.map((a, i) => `<label class="trocar"><input type="checkbox" data-aluno="${i}">${esc(a.nome)} <span class="dados">${esc(a.id)}</span></label>`).join("")}</div></details>
        <p class="quantos"></p>
        <p class="dados erro impede" role="alert"></p>
        <button class="botao gerar" type="button">Gerar PDF</button>
        <div class="pronto" role="status"></div></div>`;
    caixa.prepend(campos);

    const $ = (s) => caixa.querySelector(s);
    const marcas = [...caixa.querySelectorAll("[data-aluno]")];
    const escolhidos = () => turma.alunos.filter((a) => !fora.has(a.id));
    function atualizar() {
      descartar();
      $(".pronto").replaceChildren();
      for (const c of marcas) c.checked = !fora.has(turma.alunos[c.dataset.aluno].id);
      const lista = escolhidos(), folhas = Math.ceil(lista.length / 2);
      $(".quantos").innerHTML = turma.alunos.length ? `<b>${cartoesTexto(lista.length)}</b> em ${folhas} ${folhas === 1 ? "folha" : "folhas"} A4` : "Esta turma ainda não tem alunos.";
      const problemas = impedimentos(prova, lista);
      $(".impede").textContent = problemas.join(" ");
      $(".gerar").disabled = !lista.length || problemas.length > 0;
    }
    for (const c of marcas) c.addEventListener("change", () => {
      const { id } = turma.alunos[c.dataset.aluno];
      if (c.checked) fora.delete(id); else fora.add(id);
      atualizar();
    });
    $(".todos").addEventListener("click", () => { fora.clear(); atualizar(); });
    $(".nenhum").addEventListener("click", () => { fora = new Set(turma.alunos.map((a) => a.id)); atualizar(); });

    $(".gerar").addEventListener("click", async () => {
      const bt = $(".gerar"), pronto = $(".pronto"), alunos = escolhidos();
      bt.disabled = true;
      pronto.textContent = "Gerando…";
      try {
        const jsPDF = await carregarJsPDF();
        await new Promise((r) => setTimeout(r, 0)); // deixa o "Gerando…" aparecer
        const pdf = gerarCartoes(jsPDF, { prova, turma, alunos }).output("blob");
        if (!pronto.isConnected) return; // trocou de prova ou de turma enquanto gerava
        descartar();
        endereco = URL.createObjectURL(pdf);
        pronto.innerHTML = `<p><b class="certo">PDF pronto, com ${cartoesTexto(alunos.length)}.</b></p>
          <div class="botoes-linha"><a class="botao abrir" target="_blank">Abrir para imprimir</a>
            <button class="botao secundario baixar" type="button">Baixar PDF</button></div>
          <p>Ao imprimir, escolha papel A4 e escala <b>100%</b> ou "Tamanho real", nunca "Ajustar à página". Depois, corte na linha tracejada.</p>`;
        pronto.querySelector(".abrir").href = endereco;
        pronto.querySelector(".baixar").addEventListener("click", () => baixar(`cartoes ${prova.nome} ${turma.nome}.pdf`, pdf, "application/pdf"));
      } catch (e) { pronto.innerHTML = `<p class="dados erro">Não consegui gerar o PDF: ${esc(e.message || e.name)}.</p>`; } finally { bt.disabled = false; }
    });
    atualizar();
  };

  function descartar() {
    if (endereco) URL.revokeObjectURL(endereco);
    endereco = null;
  }
}
