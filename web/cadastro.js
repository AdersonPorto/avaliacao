// Tela "Turmas e provas": cadastro de turmas, provas e o gabarito de cada tipo de
// prova (de 1 a 26 tipos, A a Z). Tudo fica só neste aparelho, e cada
// mudança é guardada na hora. Os formatos dos dados estão em src/nota.js e aqui:
//   turma = { id, nome, alunos: [ { id: "K7RWT" (criado em src/alunos.js), nome: "Aluno Teste", chamada: "5" (opcional) } ] }
import { criarBanco, pedirPermanencia } from "./banco.js";
import { esc, lerNumero } from "./texto.js";
import { chamadaRepetida, juntarAlunos, lerChamada, lerNomes } from "../src/alunos.js";
import { TAMANHOS, proximoCodigo, questoesDe } from "../src/modelos.js";
import { MAX_VERSOES, NOME_FORMATO, faltamNoGabarito, formatoDe, nomeVersao, pesosIniciais } from "../src/nota.js";

const banco = criarBanco("leitor-cadastro", ["turmas", "provas"]);

export async function abrirCadastro({ caixa, criarExemplo, aoMudar }) {
  const turmas = await banco("turmas", "readonly", (l) => l.getAll());
  const provas = await banco("provas", "readonly", (l) => l.getAll());

  caixa.innerHTML = `
    <div class="exemplo leitura"><p class="dados"></p>
      <button class="botao" type="button"></button></div>
    <h2 class="secao">Provas</h2><div class="provas"></div>
    <div class="botoes-linha">${TAMANHOS.map((t) => `<button class="botao secundario nova-prova" type="button" data-tamanho="${t}">Nova prova de ${t} questões</button>`).join("")}</div>
    <p class="dados erro sem-codigo" role="alert"></p>
    <h2 class="secao">Turmas</h2><div class="turmas"></div>
    <button class="botao secundario nova-turma" type="button">Nova turma</button>`;
  const $ = (s) => caixa.querySelector(s);

  // Dados fictícios: cria tudo ou, se já foram criados antes, só o que falta para os cartões de teste novos.
  function faltaNoExemplo() {
    const exemplo = criarExemplo();
    const turma = turmas.find((t) => t.nome === exemplo.turma.nome);
    if (!turma) return turmas.length + provas.length ? null : { ...exemplo, alunos: exemplo.turma.alunos, nova: true };
    const alunos = exemplo.turma.alunos.filter((a) => !turmas.some((t) => t.alunos.some((x) => x.id === a.id)));
    return alunos.length ? { turma, alunos, provas: exemplo.provas.filter((p) => !provas.some((x) => x.codigo === p.codigo)) } : null;
  }
  function mostrarExemplo() {
    const falta = faltaNoExemplo();
    $(".exemplo").hidden = !falta;
    if (!falta) return;
    $(".exemplo p").textContent = falta.nova
      ? "Ainda não há nada cadastrado. Para experimentar, crie uma turma e provas fictícias, com os alunos dos cartões de teste."
      : `Há cartões de teste novos: faltam ${falta.alunos.length} alunos fictícios${falta.provas.length ? " e a prova deles" : ""}. O que você já cadastrou não muda.`;
    $(".exemplo button").textContent = falta.nova ? "Criar dados fictícios" : "Completar dados fictícios";
  }

  /** Guarda no aparelho e mostra o resultado na linha de situação do quadro. */
  async function guardar(loja, item, quadro) {
    pedirPermanencia();
    try {
      item.id = await banco(loja, "readwrite", (l) => l.put(item));
      if (quadro) situacao(quadro, "Guardado neste aparelho.");
    } catch (e) {
      if (!quadro) throw e;
      situacao(quadro, `Não consegui guardar (${e.message || e.name}). Se a página for recarregada, esta mudança se perde.`, true);
    }
    aoMudar();
  }
  function situacao(quadro, texto, erro = false) {
    const p = quadro.querySelector(".situacao");
    p.textContent = texto;
    p.classList.toggle("erro", erro);
    if (erro) p.scrollIntoView({ block: "nearest" }); // numa turma grande, o aviso ficaria fora da tela
  }
  async function apagar(loja, lista, item, quadro, pergunta) {
    if (!confirm(pergunta)) return;
    try { await banco(loja, "readwrite", (l) => l.delete(item.id)); } catch (e) { return situacao(quadro, `Não consegui apagar: ${e.message}`, true); }
    lista.splice(lista.indexOf(item), 1);
    quadro.remove();
    mostrarExemplo();
    aoMudar();
  }

  // ---------- Provas ----------
  function quadroProva(prova, aberta) {
    const el = document.createElement("details");
    el.className = "leitura cadastro";
    el.open = aberta;
    const linhas = questoesDe(prova.codigo);
    const formatos = [...new Set(linhas.map(formatoDe))];
    el.innerHTML = `
      <summary><b class="titulo"></b> <span class="dados resumo-prova"></span></summary>
      <div class="campos">
        <label>Nome da prova<input class="nome-prova" value="${esc(prova.nome)}"></label>
        <label>Código no QR Code (não mude depois de imprimir)<input class="codigo" maxlength="4" value="${esc(prova.codigo)}" autocapitalize="characters"></label>
        <label>A prova vale (nota máxima)<input class="valor" inputmode="decimal" value="${esc(String(prova.valor).replace(".", ","))}"></label>
      </div>
      <h3>Pontos por questão</h3>
      <div class="campos">${formatos.map((f) => `<label>${esc(NOME_FORMATO[f] ?? f)}: ${linhas.filter((l) => formatoDe(l) === f).length} questões
        <input data-peso="${esc(f)}" inputmode="decimal" value="${esc(String(prova.pesos[f] ?? 0).replace(".", ","))}"></label>`).join("")}</div>
      <p class="dados">A nota é a parte dos pontos que o aluno acertou, vezes o valor da prova. Erro não desconta.</p>
      <h3>Gabarito de cada tipo de prova</h3>
      <div class="versoes"></div>
      <div class="botoes-linha"><button class="botao secundario mais" type="button"></button>
        <button class="apagar menos" type="button"></button></div>
      <p class="dados situacao" role="status"></p>
      <button class="apagar apagar-item" type="button">Apagar esta prova</button>`;
    const q = (s) => el.querySelector(s);

    const mostrarTitulo = () => {
      q(".titulo").textContent = prova.nome || "Prova sem nome";
      const prontas = prova.versoes.filter((v) => !faltamNoGabarito(v, linhas).length).length;
      q(".resumo-prova").textContent = `${prova.codigo ? `código ${prova.codigo}` : "sem código"} · ${prova.versoes.length} ${prova.versoes.length === 1 ? "tipo" : "tipos"} de prova, ${prontas} com gabarito completo`;
      q(".mais").hidden = prova.versoes.length >= MAX_VERSOES;
      q(".mais").textContent = `Adicionar tipo ${nomeVersao(prova.versoes.length)}`;
      q(".menos").hidden = prova.versoes.length < 2;
      q(".menos").textContent = `Tirar tipo ${prova.versoes.at(-1).nome}`;
    };
    const salvar = () => { mostrarTitulo(); return guardar("provas", prova, el); };

    q(".nome-prova").addEventListener("change", (e) => { prova.nome = e.target.value.trim(); salvar(); });
    q(".codigo").addEventListener("change", (e) => {
      const codigo = e.target.value.trim();
      if (!codigo) return situacao(el, "Não guardado: escreva o código que está no QR Code dos cartões.", true);
      if (!/^[A-Za-z0-9]{1,4}$/.test(codigo)) return situacao(el, "Não guardado: o código tem até 4 letras sem acento ou números.", true);
      if (provas.some((p) => p !== prova && p.codigo === codigo)) return situacao(el, `Não guardado: já há outra prova com o código ${codigo}.`, true);
      const novas = questoesDe(codigo);
      if (novas === linhas) { prova.codigo = codigo; return salvar(); }
      // outro modelo de cartão, com outras questões: o gabarito não serve mais
      if (prova.versoes.some((v) => Object.values(v.gabarito).some(Boolean)) && !confirm(`Os cartões ${codigo} têm ${novas.length} questões. Trocar o código e apagar os gabaritos desta prova?`)) {
        e.target.value = prova.codigo;
        return;
      }
      prova.codigo = codigo;
      prova.pesos = { ...pesosIniciais(novas), ...prova.pesos };
      for (const v of prova.versoes) v.gabarito = {};
      const novo = quadroProva(prova, true);
      el.replaceWith(novo);
      guardar("provas", prova, novo);
    });
    q(".valor").addEventListener("change", (e) => {
      const n = lerNumero(e.target.value);
      if (!n) return situacao(el, "Não guardado: o valor da prova precisa ser um número maior que zero.", true);
      prova.valor = n;
      salvar();
    });
    for (const c of el.querySelectorAll("[data-peso]")) {
      c.addEventListener("change", () => {
        const n = lerNumero(c.value);
        if (n === null) return situacao(el, "Não guardado: os pontos precisam ser um número, como 1 ou 0,5.", true);
        prova.pesos[c.dataset.peso] = n;
        salvar();
      });
    }

    const caixaVersoes = q(".versoes");
    const porVersao = (v) => caixaVersoes.append(quadroVersao(v, linhas, salvar));
    prova.versoes.forEach(porVersao);
    q(".mais").addEventListener("click", () => {
      const v = { nome: nomeVersao(prova.versoes.length), gabarito: {} };
      prova.versoes.push(v);
      porVersao(v);
      salvar();
    });
    q(".menos").addEventListener("click", () => {
      const v = prova.versoes.at(-1);
      if (Object.values(v.gabarito).some(Boolean) && !confirm(`Tirar o tipo ${v.nome} e o gabarito dele?`)) return;
      prova.versoes.pop();
      caixaVersoes.lastElementChild.remove();
      salvar();
    });
    q(".apagar-item").addEventListener("click", () => apagar("provas", provas, prova, el, `Apagar a prova "${prova.nome}" e todos os gabaritos dela? As leituras dos cartões continuam guardadas.`));
    mostrarTitulo();
    return el;
  }

  function quadroVersao(versao, linhas, salvar) {
    const el = document.createElement("details");
    el.className = "versao";
    el.innerHTML = `<summary>Tipo ${esc(versao.nome)} <span class="dados"></span></summary><div class="gabarito"></div>`;
    const mostrarFalta = () => {
      const n = linhas.length - faltamNoGabarito(versao, linhas).length;
      el.querySelector("summary .dados").textContent = n === linhas.length ? "completo" : `${n} de ${linhas.length} respostas`;
    };
    const grade = el.querySelector(".gabarito");
    // as questões só são montadas quando o tipo é aberto: com muitos tipos, a tela continua leve
    el.addEventListener("toggle", () => {
      if (!el.open || grade.childElementCount) return;
      for (const l of linhas) grade.append(linhaGabarito(l, versao, () => { mostrarFalta(); return salvar(); }));
    });
    mostrarFalta();
    return el;
  }

  function linhaGabarito(l, versao, salvar) {
    const el = document.createElement("div");
    el.className = "questao";
    el.setAttribute("role", "group");
    el.setAttribute("aria-label", `Questão ${l.questao}`);
    el.innerHTML = `<b>${l.questao}</b>`;
    if (l.tipo === "numero") {
      const c = document.createElement("input");
      c.inputMode = "numeric"; c.maxLength = 3; c.placeholder = "000"; c.value = versao.gabarito[l.questao] ?? "";
      c.setAttribute("aria-label", `Resposta da questão ${l.questao}, de 000 a 999`);
      c.addEventListener("change", () => {
        const t = c.value.trim();
        if (t && !/^\d{1,3}$/.test(t)) { c.value = versao.gabarito[l.questao] ?? ""; return; } // só números: volta ao que estava
        c.value = versao.gabarito[l.questao] = t && t.padStart(3, "0"); // 7 é marcado como 007
        salvar();
      });
      el.append(c);
      return el;
    }
    for (const letra of l.letras) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "letra"; b.textContent = letra;
      b.setAttribute("aria-pressed", versao.gabarito[l.questao] === letra);
      b.addEventListener("click", () => {
        versao.gabarito[l.questao] = letra;
        for (const o of el.querySelectorAll(".letra")) o.setAttribute("aria-pressed", o === b);
        salvar();
      });
      el.append(b);
    }
    return el;
  }

  for (const bt of caixa.querySelectorAll(".nova-prova")) {
    bt.addEventListener("click", async () => {
      const codigo = novoCodigo(Number(bt.dataset.tamanho));
      $(".sem-codigo").textContent = codigo ? "" : `Já foram criadas 99 provas de ${bt.dataset.tamanho} questões: não há mais códigos livres.`;
      if (!codigo) return;
      const prova = { nome: "Nova prova", codigo, valor: 4, pesos: pesosIniciais(questoesDe(codigo)), versoes: [{ nome: "A", gabarito: {} }] };
      provas.push(prova);
      const el = quadroProva(prova, true);
      $(".provas").append(el);
      mostrarExemplo();
      await guardar("provas", prova, el);
    });
  }
  /** O código de uma prova apagada não volta: cartões impressos dela seriam corrigidos pela prova errada. */
  function novoCodigo(tamanho) {
    const chave = `ultimo-codigo-${tamanho}`;
    let ultimo = "";
    try { ultimo = localStorage.getItem(chave) ?? ""; } catch { /* sem o registro, valem as provas cadastradas */ }
    const codigo = proximoCodigo(tamanho, [ultimo, ...provas.map((p) => p.codigo)]);
    try { if (codigo) localStorage.setItem(chave, codigo); } catch { /* idem */ }
    return codigo;
  }

  // ---------- Turmas ----------
  function quadroTurma(turma, aberta) {
    const el = document.createElement("details");
    el.className = "leitura cadastro";
    el.open = aberta;
    el.innerHTML = `
      <summary><b class="titulo"></b> <span class="dados"></span></summary>
      <div class="campos"><label>Nome da turma<input class="nome-turma" value="${esc(turma.nome)}"></label></div>
      <h3>Alunos</h3>
      <div class="alunos-turma"></div>
      <label class="lista-alunos">Acrescentar alunos, um por linha: o nome e, se quiser, o número da chamada. Dá para colar da planilha.
        <textarea rows="5" spellcheck="false" placeholder="5; Aluno Teste"></textarea></label>
      <button class="botao secundario pequeno acrescentar" type="button">Acrescentar</button>
      <p class="dados">O programa cria o ID de cada aluno, que vai no cartão e não muda se você corrigir o nome ou a chamada. Não use a matrícula.</p>
      <p class="dados situacao" role="status"></p>
      <button class="apagar apagar-item" type="button">Apagar esta turma</button>`;
    const mostrarTitulo = () => {
      el.querySelector(".titulo").textContent = turma.nome || "Turma sem nome";
      el.querySelector("summary .dados").textContent = `${turma.alunos.length} ${turma.alunos.length === 1 ? "aluno" : "alunos"}`;
    };
    el.querySelector(".nome-turma").addEventListener("change", (e) => { turma.nome = e.target.value.trim(); mostrarTitulo(); guardar("turmas", turma, el); });
    const lista = el.querySelector(".alunos-turma"), area = el.querySelector("textarea");
    const mostrarAlunos = () => { lista.replaceChildren(...turma.alunos.map(linhaAluno)); mostrarTitulo(); };
    function linhaAluno(aluno) {
      const linha = document.createElement("div");
      linha.className = "aluno";
      linha.innerHTML = `<input class="chamada" inputmode="numeric" maxlength="3" placeholder="Nº" aria-label="Número da chamada" value="${esc(aluno.chamada)}">
        <input class="nome-aluno" aria-label="Nome do aluno" value="${esc(aluno.nome)}"><span class="dados">${esc(aluno.id)}</span>
        <button class="apagar" type="button" aria-label="Tirar ${esc(aluno.nome)}">Tirar</button>`;
      const campoNome = linha.querySelector(".nome-aluno"), campoChamada = linha.querySelector(".chamada");
      campoNome.addEventListener("change", () => {
        const nome = campoNome.value.replace(/\s+/g, " ").trim();
        if (!nome) { campoNome.value = aluno.nome; return situacao(el, "Não guardado: o aluno precisa de um nome.", true); }
        campoNome.value = aluno.nome = nome;
        guardar("turmas", turma, el);
      });
      campoChamada.addEventListener("change", () => {
        const chamada = lerChamada(campoChamada.value);
        const problema = chamada === null ? "a chamada é um número de até 3 algarismos"
          : chamadaRepetida([...turma.alunos.filter((a) => a !== aluno), { chamada }]) ? `outro aluno já tem a chamada ${chamada}` : "";
        if (problema) { campoChamada.value = aluno.chamada ?? ""; return situacao(el, `Não guardado: ${problema}.`, true); }
        campoChamada.value = chamada;
        if (chamada) aluno.chamada = chamada; else delete aluno.chamada;
        guardar("turmas", turma, el);
      });
      linha.querySelector(".apagar").addEventListener("click", () => {
        if (!confirm(`Tirar ${aluno.nome} da turma? Os cartões já impressos com o ID ${aluno.id} ficam sem dono, e acrescentar o aluno de novo cria outro ID.`)) return;
        turma.alunos = turma.alunos.filter((a) => a !== aluno);
        mostrarAlunos();
        guardar("turmas", turma, el);
      });
      return linha;
    }
    el.querySelector(".acrescentar").addEventListener("click", async () => {
      const { alunos: colados, erros } = lerNomes(area.value);
      if (!erros.length && !colados.length) return situacao(el, "Escreva ou cole pelo menos um nome.", true);
      const r = erros.length ? { erros } : juntarAlunos(turma.alunos, colados, turmas.flatMap((t) => t.alunos.map((a) => a.id)));
      if (r.erros) return situacao(el, `Nada foi acrescentado: ${r.erros.slice(0, 5).join("; ")}${r.erros.length > 5 ? `; e mais ${r.erros.length - 5}` : ""}.`, true);
      turma.alunos = r.alunos;
      area.value = "";
      mostrarAlunos();
      await guardar("turmas", turma, el);
      if (el.querySelector(".situacao").classList.contains("erro")) return;
      situacao(el, [`${r.novos} ${r.novos === 1 ? "aluno acrescentado" : "alunos acrescentados"} e ${r.novos === 1 ? "guardado" : "guardados"} neste aparelho.`,
        r.jaEstavam ? `${r.jaEstavam} já ${r.jaEstavam === 1 ? "estava" : "estavam"} na turma, com o mesmo ID.` : "",
        r.homonimos.length ? `Confira: já havia aluno com este nome e outra chamada: ${r.homonimos.join(", ")}.` : ""].filter(Boolean).join(" "));
    });
    el.querySelector(".apagar-item").addEventListener("click", () => apagar("turmas", turmas, turma, el, `Apagar a turma "${turma.nome}" e a lista de alunos? As leituras dos cartões continuam guardadas.`));
    mostrarAlunos();
    return el;
  }

  $(".nova-turma").addEventListener("click", () => {
    const turma = { nome: "Nova turma", alunos: [] };
    turmas.push(turma);
    const el = quadroTurma(turma, true);
    $(".turmas").append(el);
    mostrarExemplo();
    guardar("turmas", turma, el);
  });

  $(".exemplo button").addEventListener("click", async (e) => {
    e.target.disabled = true;
    const { turma, alunos, provas: novas, nova } = faltaNoExemplo();
    if (nova) turmas.push(turma);
    else turma.alunos = [...turma.alunos, ...alunos];
    const qt = quadroTurma(turma, false);
    if (nova) $(".turmas").append(qt);
    else $(".turmas").children[turmas.indexOf(turma)].replaceWith(qt);
    const quadrosNovos = novas.map((p) => { provas.push(p); const el = quadroProva(p, false); $(".provas").append(el); return el; });
    mostrarExemplo();
    await guardar("turmas", turma, qt);
    for (const [k, p] of novas.entries()) await guardar("provas", p, quadrosNovos[k]);
    e.target.disabled = false;
  });

  for (const p of provas) $(".provas").append(quadroProva(p, false));
  for (const t of turmas) $(".turmas").append(quadroTurma(t, false));
  mostrarExemplo();

  return {
    turmas, provas,
    provaDoCodigo: (codigo) => provas.find((p) => p.codigo === codigo) ?? null,
    acharAluno(id) {
      for (const turma of turmas) {
        const aluno = turma.alunos.find((a) => a.id === id);
        if (aluno) return { ...aluno, turma };
      }
      return null;
    },
  };
}
