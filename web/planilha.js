// Tela "Lançar na planilha": o professor copia as linhas da planilha da escola, confere
// os pares aqui e cola de volta só as notas. No celular, a página pode fechar enquanto ele
// está na planilha: por isso o andamento fica guardado neste aparelho, por até um dia, e a
// tela volta no mesmo ponto. Nada é enviado.
import { situacaoDaTurma } from "../src/relatorio.js";
import { conferirDepois, conferirPlanilha, lerListaDeNotas, lerPlanilha, letraDaColuna, pedacosParaColar, textoDaNota, vaiGravar } from "../src/planilha.js";
import { questoesDe } from "../src/modelos.js";
import { criarEscolha, esc } from "./texto.js";

const CHAVE = "lancar-na-planilha";
const VALIDADE = 24 * 3600 * 1000;

const alunosTexto = (n) => `${n} ${n === 1 ? "aluno" : "alunos"}`;
const notasTexto = (n) => `${n} ${n === 1 ? "nota" : "notas"}`;

export function criarTelaPlanilha({ caixa, cadastro, leituras, escolha, irParaNotas }) {
  let texto = "", coluna = null, separador = ",", substituir = new Set(), textoDepois = "", de = null;
  let copiadas = new Set(); // as partes já copiadas, pela célula e pelas notas
  let lista = null; // { prova, turma, situacoes } de um arquivo vindo do celular, ou null para as leituras deste aparelho
  let aberta = false, guardou = true;

  function guardar() {
    try {
      if (!texto.trim() && !lista) localStorage.removeItem(CHAVE);
      else localStorage.setItem(CHAVE, JSON.stringify({
        quando: Date.now(), aberta, prova: escolha.prova?.id, turma: escolha.turma?.id,
        lista, texto, coluna, separador, substituir: [...substituir], copiadas: [...copiadas], textoDepois,
      }));
      guardou = true;
    } catch { guardou = false; }
    const aviso = caixa.querySelector(".guardado");
    if (aviso) aviso.textContent = guardou
      ? "O que você abre ou cola aqui fica guardado só neste aparelho, por até um dia, para a tela voltar no mesmo ponto. Nada é enviado."
      : "Este navegador não deixou guardar o que você colou: se a página fechar, será preciso colar de novo.";
    const apagar = caixa.querySelector(".limpar");
    if (apagar) apagar.hidden = !texto && !lista;
  }
  const recomecar = () => { coluna = null; substituir = new Set(); copiadas = new Set(); textoDepois = ""; };
  function limpar() {
    texto = "";
    lista = null;
    recomecar();
    mostrar();
    scrollTo(0, 0);
  }

  async function receberLista(e) {
    const [arquivo] = e.target.files;
    if (!arquivo) return;
    const lida = lerListaDeNotas(await arquivo.text());
    e.target.value = "";
    if (lida.erro) { caixa.querySelector(".erro-lista").textContent = lida.erro; return; }
    lista = lida;
    texto = "";
    recomecar();
    mostrar();
  }

  /** Recupera o que estava guardado. Devolve true se a tela estava aberta quando a página fechou. */
  function retomar() {
    try {
      const g = JSON.parse(localStorage.getItem(CHAVE));
      if (!g) return false;
      const prova = cadastro.provas.find((p) => p.id === g.prova), turma = cadastro.turmas.find((t) => t.id === g.turma);
      if ((!g.lista && (!prova || !turma)) || !(Date.now() - g.quando < VALIDADE)) { localStorage.removeItem(CHAVE); return false; }
      if (!g.lista) Object.assign(escolha, { prova, turma });
      de = { ...escolha };
      ({ lista, texto, coluna, separador, textoDepois } = g);
      substituir = new Set(g.substituir);
      copiadas = new Set(g.copiadas);
      return g.aberta;
    } catch { return false; }
  }
  /** Rola até a próxima parte por copiar ou, se já foram todas, até a conferência. */
  function irAoPonto() {
    const proxima = [...caixa.querySelectorAll("[data-pedaco]")].find((b) => b.dataset.copiada !== "sim");
    if (copiadas.size) (proxima?.closest(".pedaco") ?? caixa.querySelector(".resultado")?.closest(".passo"))?.scrollIntoView({ block: "center" });
  }
  return { mostrar, retomar, irAoPonto, sair() { if (aberta) { aberta = false; guardar(); } } };

  function mostrar() {
    aberta = true;
    const campos = lista ? null : criarEscolha(cadastro, escolha, mostrar);
    const abrirLista = `<label class="botao ${campos ? "secundario " : ""}pequeno">Abrir lista de notas<input class="arquivo" type="file" accept=".csv,text/csv"></label>`;
    if (!campos && !lista) {
      caixa.innerHTML = `<div class="passo"><h2>Notas lidas no celular</h2>
        <p>No celular, abra "Notas", toque em "Enviar lista de notas" e escolha por onde mandar, como o Google Drive. Aqui, baixe o arquivo e abra:</p>
        <p>${abrirLista}</p><p class="dados erro erro-lista" role="alert"></p></div>`;
      caixa.querySelector(".arquivo").addEventListener("change", receberLista);
      guardar(); // sem nada para guardar, apaga o que havia
      return;
    }
    // trocas aceitas para uma turma ou prova não valem para outra
    if (!lista && (de?.prova !== escolha.prova || de?.turma !== escolha.turma)) { recomecar(); de = { ...escolha }; }
    caixa.innerHTML = `
      <p><button class="ligacao voltar" type="button">Voltar às notas</button></p>
      ${lista ? `<div class="passo"><h2>Notas do celular</h2><p><b>${esc(lista.prova)}</b> · <b>${esc(lista.turma)}</b> · ${notasTexto(lista.situacoes.filter((s) => s.final).length)} de ${alunosTexto(lista.situacoes.length)}</p></div>`
        : `<details><summary>Usar notas enviadas por outro aparelho</summary><p>${abrirLista}</p><p class="dados erro erro-lista" role="alert"></p></details>`}
      <div class="passo"><h2>1. Copie da planilha</h2>
        <p>Na planilha, selecione da célula A1 até a última linha dos alunos, com os títulos e a coluna MULTI. Copie e cole aqui.</p>
        <textarea class="antes" rows="4" spellcheck="false" autocomplete="off" aria-label="Linhas copiadas da planilha"></textarea>
        <p class="dados guardado"></p>
        <button class="apagar limpar" type="button">Apagar daqui</button></div>
      <div class="conferir"></div>`;
    if (campos) caixa.prepend(campos);
    caixa.querySelector(".arquivo")?.addEventListener("change", receberLista);
    caixa.querySelector(".voltar").addEventListener("click", irParaNotas);
    const area = caixa.querySelector(".antes");
    area.value = texto;
    area.addEventListener("input", () => { texto = area.value; recomecar(); conferir(); guardar(); });
    caixa.querySelector(".limpar").addEventListener("click", limpar);
    conferir();
    guardar();
  }

  function conferir() {
    const el = caixa.querySelector(".conferir");
    if (!texto.trim()) { el.innerHTML = ""; return; }
    const planilha = lerPlanilha(texto);
    if (planilha.erro) { el.innerHTML = `<p class="dados erro" role="alert">${esc(planilha.erro)}</p>`; return; }
    coluna ??= planilha.sugerida;
    el.innerHTML = `
      <div class="passo"><h2>2. Confira</h2>
        <div class="campos">
          <label>Coluna que recebe a nota<select class="coluna">${coluna === null ? `<option value="">Escolha…</option>` : ""}${planilha.colunas.map((c) => `<option value="${c.indice}"${c.indice === coluna ? " selected" : ""}>${letraDaColuna(c.indice)}: ${esc(c.nome)}</option>`).join("")}</select></label>
          <label>Separador decimal<select class="separador"><option value=",">Vírgula (3,84)</option><option value="."${separador === "." ? " selected" : ""}>Ponto (3.84)</option></select></label>
        </div><div class="pares"></div></div>
      <div class="colar"></div>`;
    el.querySelector(".coluna").addEventListener("change", (e) => { const nova = Number(e.target.value); recomecar(); coluna = nova; conferir(); guardar(); });
    el.querySelector(".separador").addEventListener("change", (e) => { separador = e.target.value; mostrarPares(planilha); guardar(); });
    if (coluna !== null) mostrarPares(planilha);
  }

  function mostrarPares(planilha) {
    const { prova, turma } = escolha;
    const situacoes = lista ? lista.situacoes : situacaoDaTurma(turma, prova, leituras, questoesDe(prova.codigo));
    const { itens, semLinha } = conferirPlanilha(planilha, coluna, situacoes, substituir);
    const quantos = (...e) => itens.filter((x) => e.includes(x.estado)).length;
    const nota = (n) => (n === null ? "—" : textoDaNota(n, separador));
    const situacao = (x) => {
      const mais = x.motivo ? `<br><span class="dados">${esc(x.motivo)}</span>` : "";
      if (x.estado === "lancar") return `vai lançar${mais}`;
      if (x.estado === "igual") return `já está lá${mais}`;
      if (x.estado === "existe" || x.estado === "substituir")
        return `<label class="trocar"><input type="checkbox" data-linha="${x.linha}"${x.estado === "substituir" ? " checked" : ""}>Trocar "${esc(x.atual)}"</label>${mais}`;
      return `${x.estado === "bloqueada" ? "bloqueado: " : ""}${esc(x.motivo)}${x.atual ? `<br><span class="dados">já tem "${esc(x.atual)}", que fica como está</span>` : ""}`;
    };
    const classe = (x) => ({ existe: "aviso", substituir: "aviso", bloqueada: "erro" })[x.estado] ?? "";
    const comNotaFora = semLinha.filter((s) => s.final);
    const pares = caixa.querySelector(".pares");
    pares.innerHTML = `
      <p><b>${quantos("lancar", "substituir")}</b> para lançar${quantos("igual") ? ` · <b>${quantos("igual")}</b> já na planilha` : ""}${quantos("existe") ? ` · <b>${quantos("existe")}</b> com outra coisa escrita` : ""}${quantos("bloqueada") ? ` · <b>${quantos("bloqueada")}</b> bloqueados` : ""} · <b>${quantos("sem-nota", "fora")}</b> sem nota</p>
      <p class="dados">Quem não tem nota final não recebe nada: a célula fica como está.</p>
      ${quantos("bloqueada") ? `<p class="dados">Para desbloquear, escreva o número da chamada antes do nome, na lista de alunos da turma em "Turmas e provas"${lista ? ", no celular, e envie a lista de novo" : ""}.</p>` : ""}
      ${comNotaFora.length ? `<p class="dados erro">${alunosTexto(comNotaFora.length)} com nota não ${comNotaFora.length === 1 ? "está" : "estão"} na planilha com esse nome: ${esc(comNotaFora.map((s) => `${s.aluno.nome} (${nota(s.r.nota)})`).join("; "))}.</p>` : ""}
      <div class="rolar"><table class="notas"><tr>${planilha.chamada === null ? "" : "<th>Nº</th>"}<th>Aluno na planilha</th><th>Nota</th><th>Situação</th></tr>
      ${itens.map((x) => `<tr class="${["sem-nota", "fora"].includes(x.estado) ? "falta" : ""}">${planilha.chamada === null ? "" : `<td>${esc(x.chamada)}</td>`}<td>${esc(x.nome)}</td><td><b>${nota(x.nota)}</b></td><td class="${classe(x)}">${situacao(x)}</td></tr>`).join("")}</table></div>`;
    for (const c of pares.querySelectorAll("[data-linha]")) {
      c.addEventListener("change", () => {
        if (c.checked) substituir.add(Number(c.dataset.linha)); else substituir.delete(Number(c.dataset.linha));
        const { x, y } = { x: scrollX, y: scrollY };
        mostrarPares(planilha);
        scrollTo(x, y);
        guardar();
      });
    }
    mostrarColar(planilha, itens);
  }

  function mostrarColar(planilha, itens) {
    const el = caixa.querySelector(".colar");
    const pedacos = pedacosParaColar(planilha, coluna, itens, separador);
    if (!pedacos.length) { el.innerHTML = `<p class="dados">Não há nota para lançar nesta planilha.</p>`; return; }
    const celula = (i) => `${letraDaColuna(coluna)}${planilha.numeros[i]}`;
    const chave = (p) => `${celula(p.inicio)} ${p.celulas.join(" ")}`;
    el.innerHTML = `
      <div class="passo"><h2>3. Cole na planilha</h2>
        <p>${pedacos.length === 1 ? "Copie as notas, toque uma vez na célula indicada e cole." : `São ${pedacos.length} partes, para não mexer no que já está escrito. Copie e cole uma de cada vez.`}</p>
        ${pedacos.map((p, k) => `<div class="pedaco"><p>Célula <b>${celula(p.inicio)}</b>, na linha de <b>${esc(p.itens[0].nome)}</b></p>
          <button class="botao pequeno" type="button" data-pedaco="${k}">Copiar ${notasTexto(p.itens.length)}</button> <span class="dados" role="status"></span></div>`).join("")}
        <p class="dados">Antes de colar, veja se a célula está mesmo na linha desse aluno. Se não estiver, pare e copie a planilha de novo, desde a célula A1.</p></div>
      <div class="passo"><h2>4. Confira o resultado</h2>
        <p>Depois de colar, copie as mesmas linhas da planilha mais uma vez e cole aqui.</p>
        <textarea class="depois" rows="4" spellcheck="false" autocomplete="off" aria-label="Linhas da planilha depois de colar as notas"></textarea>
        <div class="resultado" role="status"></div></div>`;
    const marcar = (b, p) => {
      b.dataset.copiada = "sim";
      b.classList.add("secundario");
      b.nextElementSibling.textContent = `✓ Copiado. Cole em ${celula(p.inicio)}.`;
    };
    for (const b of el.querySelectorAll("[data-pedaco]")) {
      if (copiadas.has(chave(pedacos[b.dataset.pedaco]))) marcar(b, pedacos[b.dataset.pedaco]);
      b.addEventListener("click", async () => {
        const p = pedacos[b.dataset.pedaco], aviso = b.nextElementSibling;
        try {
          await copiar(p.celulas);
          marcar(b, p);
          copiadas.add(chave(p));
          guardar();
        } catch (e) { aviso.textContent = `Não consegui copiar (${e.message || e.name}).`; }
      });
    }
    const area = el.querySelector(".depois");
    const verificar = () => {
      const r = el.querySelector(".resultado");
      if (!textoDepois.trim()) { r.innerHTML = ""; return; }
      const c = conferirDepois(planilha, lerPlanilha(textoDepois), coluna, itens, separador);
      if (c.erro) { r.innerHTML = `<p class="dados erro">${esc(c.erro)}</p>`; return; }
      const total = itens.filter(vaiGravar).length;
      r.innerHTML = `<p class="${c.erradas.length ? "dados erro" : ""}"><b${c.erradas.length ? "" : ` class="certo"`}>${c.certas} de ${total}</b> notas certas na planilha.</p>
        ${c.erradas.length ? `<ul class="lista">${c.erradas.map((x) => `<li class="erro">${esc(x.item.nome)}: esperava ${textoDaNota(x.item.nota, separador)}, veio ${x.veio ? `"${esc(x.veio)}"` : "vazio"}${x.dica ? ` (${esc(x.dica)})` : ""}</li>`).join("")}</ul>` : ""}
        ${c.mudaram.length ? `<p>Outras células que mudaram. É normal só em fórmulas que usam a nota:</p><ul class="lista">${c.mudaram.map((m) => `<li class="aviso">${m.celula}: "${esc(m.antes)}" → "${esc(m.depois)}"</li>`).join("")}</ul>` : `<p>Nenhuma outra célula mudou.</p>`}
        ${c.erradas.length ? "" : `<button class="botao pequeno concluir" type="button">Concluir e apagar daqui</button>`}`;
      r.querySelector(".concluir")?.addEventListener("click", limpar);
    };
    area.value = textoDepois;
    area.addEventListener("input", () => { textoDepois = area.value; verificar(); guardar(); });
    verificar();
  }
}

/** Copia uma coluna. Vai também como tabela, para cada nota cair na sua célula, e não todas em uma só. */
async function copiar(celulas) {
  const simples = celulas.join("\n");
  if (window.ClipboardItem && navigator.clipboard?.write) {
    const html = `<table><tbody>${celulas.map((c) => `<tr><td>${esc(c)}</td></tr>`).join("")}</tbody></table>`;
    try {
      return await navigator.clipboard.write([new ClipboardItem({
        "text/plain": new Blob([simples], { type: "text/plain" }), "text/html": new Blob([html], { type: "text/html" }),
      })]);
    } catch { /* alguns navegadores só aceitam texto simples */ }
  }
  if (!navigator.clipboard) throw new Error("o navegador só deixa copiar em endereço https");
  await navigator.clipboard.writeText(simples);
}
