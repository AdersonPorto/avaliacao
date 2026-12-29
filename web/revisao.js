// Tela "Dúvidas": mostra, um cartão por vez, as marcas lidas com aviso, com o pedaço
// da imagem de cada uma, para o professor confirmar ou corrigir. Cada decisão é
// guardada na hora, e o que o leitor leu continua guardado ao lado.
import { VARIAS, colunasDe, duvidasDe, juntarColunas, leiturasQueValem, pendentesDe, porExtenso } from "../src/revisao.js";
import { esc } from "./texto.js";

const MARGEM_RECORTE = 3.6; // mm em volta das bolinhas da questão

/**
 * leituras: a lista viva da página. layoutDe(leitura): a planta do cartão.
 * titulo(leitura), rotulo(questao), notaEmHtml(leitura): textos da página.
 * decidir(leitura, mudancas): guarda { questao: valor } (null desfaz) e devolve uma promessa.
 * Devolve { mostrar, abrir(leitura) }.
 */
export function criarTelaRevisao({ caixa, leituras, layoutDe, titulo, rotulo, notaEmHtml, decidir }) {
  let atual = null; // leitura aberta
  let desenho = 0; // cada desenho da tela tem um número: um recorte atrasado não cai na tela seguinte

  function mostrar() {
    const vez = ++desenho;
    const valem = leiturasQueValem(leituras).filter((l) => duvidasDe(l).length);
    const pendentes = valem.filter((l) => pendentesDe(l).length);
    const revisados = valem.filter((l) => !pendentesDe(l).length);
    const semQR = leituras.filter((l) => !l.qr).length;
    const avisoSemQR = semQR ? `<p class="dados">${semQR} leitura(s) sem QR Code não aparecem aqui, porque não dá para saber de quem é o cartão. Leia esses cartões de novo.</p>` : "";
    if (!valem.includes(atual)) atual = pendentes[0] ?? null;

    caixa.innerHTML = `<p class="resumo-revisao">${resumo()}</p>${avisoSemQR}<div class="cartao-atual"></div>
      ${revisados.length ? `<details class="revisados"><summary>Cartões já revisados (${revisados.length})</summary><div class="botoes-linha"></div></details>` : ""}`;
    for (const l of revisados) caixa.querySelector(".revisados div").append(botao(titulo(l), "botao secundario pequeno", () => abrir(l)));
    if (atual) montarCartao(caixa.querySelector(".cartao-atual"), atual, pendentes, vez);
  }

  function resumo() {
    const valem = leiturasQueValem(leituras).filter((l) => duvidasDe(l).length);
    const cartoes = valem.filter((l) => pendentesDe(l).length).length;
    const marcas = valem.reduce((s, l) => s + pendentesDe(l).length, 0);
    if (!marcas) return valem.length ? "Todas as dúvidas foram revisadas." : "Nenhum cartão lido tem dúvidas.";
    return `<b>${marcas}</b> ${marcas === 1 ? "marca" : "marcas"} para revisar em <b>${cartoes}</b> ${cartoes === 1 ? "cartão" : "cartões"}. Até lá, a nota ${cartoes === 1 ? "desse cartão" : "desses cartões"} é provisória.`;
  }

  function abrir(leitura) {
    atual = leitura;
    mostrar();
    caixa.querySelector(".cartao-atual").scrollIntoView({ block: "start" });
  }

  function montarCartao(el, leitura, pendentes, vez) {
    const i = pendentes.indexOf(leitura);
    el.className = "leitura cartao-atual";
    el.innerHTML = `
      <div class="topo"><h2>${esc(titulo(leitura))}</h2><span class="dados posicao">${i >= 0 ? `cartão ${i + 1} de ${pendentes.length} com dúvidas` : "revisado"}</span></div>
      <p class="nota"></p>
      <img class="nome" alt="Nome escrito no cartão">
      <p class="dados erro falha" role="alert" hidden></p>
      <div class="duvidas"></div>
      <div class="botoes-linha todas"></div>
      <details><summary>Ver o cartão inteiro</summary><canvas class="cartao"></canvas></details>
      <div class="botoes-linha seguir"></div>`;
    const img = el.querySelector("img.nome");
    img.onload = img.onerror = () => URL.revokeObjectURL(img.src);
    img.src = URL.createObjectURL(leitura.nome);

    const falha = el.querySelector(".falha");
    const lista = el.querySelector(".duvidas");
    const quadros = new Map();
    let gravando = false;
    async function gravar(mudancas) {
      if (gravando) return; // dois toques seguidos: vale o primeiro
      gravando = true;
      falha.hidden = true;
      try { await decidir(leitura, mudancas); } catch (e) {
        falha.textContent = `Não consegui guardar a decisão (${e.message || e.name}). A dúvida continua pendente.`;
        falha.hidden = false;
        falha.scrollIntoView({ block: "center" });
      } finally { gravando = false; }
      if (vez === desenho) atualizar();
    }

    for (const d of duvidasDe(leitura)) {
      const q = document.createElement("section");
      q.className = "duvida";
      q.innerHTML = `<h3>${esc(rotulo(d.questao))} <span class="dados">${esc(d.motivo)}</span></h3><canvas role="img" aria-label="${esc(rotulo(d.questao))} no cartão"></canvas><div class="decisao"></div>`;
      quadros.set(d.questao, q);
      lista.append(q);
    }

    /** Atualiza só as escolhas, sem redesenhar os recortes nem tirar a tela do lugar. */
    function atualizar() {
      const duvidas = duvidasDe(leitura);
      const faltam = duvidas.filter((d) => d.decisao === null);
      caixa.querySelector(".resumo-revisao").innerHTML = resumo();
      el.querySelector(".nota").innerHTML = notaEmHtml(leitura);
      for (const d of duvidas) montarDecisao(quadros.get(d.questao), d, leitura, gravar);

      // muitas marcas certas no mesmo cartão (um aluno que marca com X, por exemplo)
      const todas = el.querySelector(".todas");
      todas.replaceChildren();
      const confirmaveis = faltam.filter(podeConfirmar);
      if (confirmaveis.length > 2) {
        todas.append(botao(`Confirmar as ${confirmaveis.length} que faltam como lidas`, "botao secundario", () => {
          if (confirm(`Confirmar ${confirmaveis.length} marcas como o leitor leu?`)) gravar(Object.fromEntries(confirmaveis.map((d) => [d.questao, d.lido])));
        }));
      }

      const seguir = el.querySelector(".seguir");
      seguir.replaceChildren();
      const agora = leiturasQueValem(leituras).filter((l) => pendentesDe(l).length);
      const outros = agora.filter((l) => l !== leitura);
      // o seguinte na fila; depois do último, volta ao primeiro
      const proximo = outros.find((l) => leituras.indexOf(l) > leituras.indexOf(leitura)) ?? outros[0];
      if (proximo) seguir.append(botao(faltam.length ? "Pular este cartão" : "Próximo cartão com dúvidas", faltam.length ? "botao secundario" : "botao", () => abrir(proximo)));
      if (!faltam.length) {
        el.querySelector(".posicao").textContent = "revisado";
        if (!proximo) seguir.append(botao("Concluir", "botao", () => { atual = null; mostrar(); caixa.scrollIntoView({ block: "start" }); }));
      } else el.querySelector(".posicao").textContent = `cartão ${agora.indexOf(leitura) + 1} de ${agora.length} com dúvidas`;
    }
    atualizar();

    const inteiro = el.querySelector("canvas.cartao");
    createImageBitmap(leitura.cartao).then((bmp) => {
      if (vez !== desenho) return bmp.close();
      for (const [questao, q] of quadros) recortarQuestao(q.querySelector("canvas"), bmp, leitura, questao, layoutDe(leitura));
      inteiro.width = bmp.width; inteiro.height = bmp.height;
      inteiro.getContext("2d").drawImage(bmp, 0, 0);
      bmp.close();
    }).catch(() => {
      falha.textContent = "Não consegui abrir a imagem deste cartão. Confira as marcas no papel.";
      falha.hidden = false;
    });
  }

  function montarDecisao(quadro, d, leitura, gravar) {
    const el = quadro.querySelector(".decisao");
    const linha = layoutDe(leitura).linhas.find((l) => String(l.questao) === d.questao);
    const numero = linha?.tipo === "numero";
    quadro.classList.toggle("decidida", d.decisao !== null);
    if (d.decisao !== null) {
      const mudou = d.decisao !== d.lido;
      el.innerHTML = `<p><b class="certo">${mudou ? "Corrigida para" : "Confirmada:"} ${esc(porExtenso(d.decisao, numero))}</b>${mudou ? ` <span class="dados">o leitor leu ${esc(porExtenso(d.lido, numero))}</span>` : ""}</p>`;
      el.append(botao("Mudar", "botao secundario pequeno", () => gravar({ [d.questao]: null })));
      return;
    }
    el.innerHTML = `<p>O leitor leu: <b>${esc(porExtenso(d.lido, numero))}</b></p><div class="botoes-linha"></div>`;
    const botoes = el.querySelector(".botoes-linha");
    const decidirComo = (valor) => gravar({ [d.questao]: valor });
    if (podeConfirmar(d)) botoes.append(botao(`Confirmar ${porExtenso(d.lido, numero)}`, "botao", () => decidirComo(d.lido)));

    if (numero) return el.append(corrigirNumero(d, decidirComo));
    const letras = d.questao === "versao" ? leitura.bolinhas.filter((b) => b.questao === "versao").map((b) => b.valor) : [...linha.letras];
    const p = document.createElement("p");
    p.className = "dados";
    p.textContent = podeConfirmar(d) ? "Ou corrija para:" : "Escolha o tipo de prova do aluno:";
    const opcoes = document.createElement("div");
    opcoes.className = "botoes-linha opcoes";
    for (const letra of letras) if (letra !== d.lido) opcoes.append(botao(letra, "letra", () => decidirComo(letra)));
    if (d.questao !== "versao") {
      if (d.lido) opcoes.append(botao("Em branco", "botao secundario pequeno", () => decidirComo("")));
      if (d.lido.length < 2) opcoes.append(botao("Mais de uma", "botao secundario pequeno", () => decidirComo(VARIAS)));
    }
    el.append(p, opcoes);
  }

  /** Tipo B: uma escolha para cada coluna, começando pelo que o leitor leu. */
  function corrigirNumero(d, decidirComo) {
    const lidas = colunasDe(d.lido);
    const el = document.createElement("div");
    el.innerHTML = `<p class="dados">Ou corrija as colunas:</p><div class="botoes-linha colunas">${["Centena", "Dezena", "Unidade"].map((nome, i) => `<label>${nome}<select>
      ${[["", "vazia"], ...[..."0123456789"].map((n) => [n, n]), [VARIAS, "mais de uma"]].map(([v, t]) => `<option value="${v}"${v === lidas[i] ? " selected" : ""}>${t}</option>`).join("")}</select></label>`).join("")}</div>`;
    const selects = [...el.querySelectorAll("select")];
    const valor = () => juntarColunas(selects.map((s) => s.value));
    const corrigir = botao("", "botao secundario", () => decidirComo(valor()));
    const mostrarBotao = () => {
      corrigir.hidden = selects.every((s, i) => s.value === lidas[i]);
      corrigir.textContent = `Corrigir para ${porExtenso(valor(), true)}`;
    };
    for (const s of selects) s.addEventListener("change", mostrarBotao);
    mostrarBotao();
    el.append(corrigir);
    return el;
  }

  return { mostrar, abrir };
}

/** Sem um tipo de prova certo não há nota: em branco ou duplo, o professor precisa escolher. */
const podeConfirmar = (d) => d.questao !== "versao" || d.lido.length === 1;

function botao(texto, classe, aoTocar) {
  const b = document.createElement("button");
  b.type = "button"; b.className = classe; b.textContent = texto;
  b.addEventListener("click", aoTocar);
  return b;
}

/** Desenha o pedaço do cartão com uma questão, no lugar em que o leitor achou as bolinhas. */
function recortarQuestao(cv, bmp, leitura, questao, layout) {
  const { pxmm, margem } = leitura;
  const bs = leitura.bolinhas.filter((b) => String(b.questao) === questao);
  const us = bs.map((b) => b.u + b.du), vs = bs.map((b) => b.v + b.dv);
  const linha = layout.linhas.find((l) => String(l.questao) === questao);
  const esquerda = linha?.tipo === "letras" ? 9.5 : MARGEM_RECORTE + 1; // o número da questão fica à esquerda
  const cima = linha?.tipo === "letras" ? MARGEM_RECORTE : linha ? 13 : 8; // título do bloco
  const x = Math.max(0, (Math.min(...us) - esquerda + margem) * pxmm), y = Math.max(0, (Math.min(...vs) - cima + margem) * pxmm);
  const w = Math.min(bmp.width - x, (Math.max(...us) + MARGEM_RECORTE + 1 + margem) * pxmm - x);
  const h = Math.min(bmp.height - y, (Math.max(...vs) + MARGEM_RECORTE + margem) * pxmm - y);
  const escala = 2;
  cv.width = Math.round(w * escala); cv.height = Math.round(h * escala);
  const ctx = cv.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp, x, y, w, h, 0, 0, cv.width, cv.height);
}
