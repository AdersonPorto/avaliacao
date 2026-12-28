// Página do protótipo: lê as fotos escolhidas ou os cartões da câmera, compara com as
// respostas esperadas e guarda as leituras no aparelho.
import { lerCartao, recortar, LIMITES } from "../src/leitor/ler-cartao.js";
import { abrirCamera } from "./camera.js";
import { carregarLeituras, guardarLeitura, apagarLeitura, apagarTodas } from "./guardar.js";

// aparece no alto da página, para saber qual leitor está aberto: mude a cada publicação
const VERSAO = "28/12/2026, 4";
document.getElementById("versao").textContent = VERSAO;

const layout = await (await fetch("../testes/layout_T001.json")).json();
const esperadas = await (await fetch("../testes/respostas_esperadas.json")).json();
const real = await (await fetch("../testes/preenchimento_real.json")).json();
for (const d of real.diferencas) esperadas.cartoes.find((c) => c.cartao === d.cartao).respostas[d.questao] = d.papel;
// lote 2 (cartões 2-01 a 2-30, IDs 90101 a 90130)
const lote2 = await fetch("../testes/lote2/respostas_esperadas.json").then((r) => (r.ok ? r.json() : { cartoes: [] })).catch(() => ({ cartoes: [] }));
esperadas.cartoes.push(...lote2.cartoes);

const decodificarQR = (data, w, h) => window.jsQR(data, w, h)?.data ?? null;
const entrada = document.getElementById("fotos");
const caixa = document.getElementById("leituras");
const resumo = document.getElementById("resumo");
const btApagarTodas = document.getElementById("apagar-todas");
const alerta = document.getElementById("alerta");

const leituras = []; // todas as que estão na tela, da mais antiga para a mais nova
const lidos = new Set(); // QR Codes dessas leituras, para avisar cartão repetido
let falhas = 0; // fotos sem leitura desde que a página abriu (não são guardadas)

entrada.addEventListener("change", async () => {
  for (const arquivo of entrada.files) {
    await lerArquivo(arquivo);
    await new Promise((r) => setTimeout(r, 0)); // deixa a tela atualizar entre uma foto e outra
  }
  entrada.value = "";
});

async function lerArquivo(arquivo) {
  // reduz fotos muito grandes (celulares de 12 MP ou mais) para ganhar velocidade
  const bmp = await createImageBitmap(arquivo);
  const escala = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
  const cv = document.createElement("canvas");
  cv.width = Math.round(bmp.width * escala);
  cv.height = Math.round(bmp.height * escala);
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0, cv.width, cv.height);
  const img = ctx.getImageData(0, 0, cv.width, cv.height);

  const t0 = performance.now();
  const r = lerCartao(img, layout, { decodificarQR });
  const ms = Math.round(performance.now() - t0);
  await registrarLeitura(img, r, ms, arquivo.name);
}

// Câmera ao vivo. Com "?simular" no endereço, usa fotos escolhidas no lugar da câmera (testes no PC).
const simular = new URLSearchParams(location.search).has("simular");
const entradaSimulada = document.getElementById("fotos-simuladas");
document.getElementById("abrir-camera").addEventListener("click", () => {
  if (simular) entradaSimulada.click();
  else abrirCamera({ layout, decodificarQR, aoLer: aoLerDaCamera, lidos, contarLeituras: () => leituras.length });
});
entradaSimulada.addEventListener("change", () => {
  const arquivos = [...entradaSimulada.files];
  entradaSimulada.value = "";
  if (arquivos.length) abrirCamera({ layout, decodificarQR, aoLer: aoLerDaCamera, lidos, contarLeituras: () => leituras.length, simular: arquivos });
});
const aoLerDaCamera = (img, r, ms) => registrarLeitura(img, r, ms, "Câmera");

const PXMM = 5; // detalhe da imagem guardada do cartão (pixels por mm)
const MARGEM = 6; // margem em mm em volta dos quadrados

/** Mostra uma leitura nova, guarda no aparelho e devolve o selo ({ texto, classe }). */
async function registrarLeitura(img, r, ms, origem) {
  if (!r.ok) {
    falhas++;
    const bloco = document.createElement("section");
    bloco.className = "leitura";
    bloco.innerHTML = `<div class="topo"><h2>${esc(origem)}</h2><span class="selo erro">Não lido</span></div>
      <p class="dados">${esc(r.erro)} Tente outra foto, com o cartão inteiro e os seis quadrados pretos aparecendo.</p>`;
    caixa.prepend(bloco);
    atualizarResumo();
    return { texto: "Não lido", classe: "erro" };
  }

  // cartão endireitado e recorte do nome (como na futura tela de nota)
  const m = MARGEM, rn = layout.regiaoNome;
  const leitura = {
    quando: new Date().toISOString(), leitor: VERSAO, origem, ms, modelo: layout.modelo,
    qr: r.qr, versao: r.versao, respostas: r.respostas, avisos: r.avisos, bolinhas: r.bolinhas,
    pxmm: PXMM, margem: m,
    cartao: await paraJpeg(recortar(img, r.H, -m, -m, layout.largura + 2 * m, layout.altura + 2 * m, PXMM)),
    nome: await paraJpeg(recortar(img, r.H, rn.u, rn.v, rn.largura, rn.altura, 4)),
  };
  let falhou = null;
  try { leitura.id = await guardarLeitura(leitura); } catch (e) { falhou = e; }
  incluir(leitura, true);
  atualizarResumo();
  if (falhou) {
    avisarFalha(`Não consegui guardar a leitura neste aparelho (${falhou.message || falhou.name}). As marcadas como "não guardada" somem se a página for recarregada.`);
    return { texto: "Lido, mas não guardado no aparelho", classe: "erro", naoGuardada: true };
  }
  return conferir(leitura).selo;
}

function incluir(leitura, aberta) {
  leituras.push(leitura);
  if (leitura.qr) lidos.add(leitura.qr);
  caixa.prepend(criarBloco(leitura, aberta));
}

/** Compara com as respostas esperadas do cartão de teste (pelo ID do QR Code). */
function conferir(r) {
  const esp = esperadas.cartoes.find((c) => c.aluno === r.qr?.split("|")[2]);
  const comAviso = new Set(r.avisos.map((a) => String(a.questao)));
  const divergencias = [];
  let total = 0;
  if (esp) {
    for (const [rot, certo] of [["versao", esp.versao], ...Object.entries(esp.respostas)]) {
      total++;
      const lido = rot === "versao" ? r.versao : r.respostas[rot];
      if (lido !== certo) divergencias.push({ rot, lido, certo, avisado: comAviso.has(rot) });
    }
  }
  const semAviso = divergencias.filter((d) => !d.avisado).length;
  // sem o QR Code não dá para saber de quem é o cartão, e a imagem pode estar
  // mal encaixada: a leitura não é confiável
  const [classe, texto] = !r.qr ? ["erro", "QR Code não lido: confira"] : !esp ? ["aviso", "Sem gabarito de teste"] : semAviso ? ["erro", `${semAviso} erro(s) sem aviso`]
    : divergencias.length ? ["aviso", "Divergência com aviso"] : r.avisos.length ? ["aviso", "Certo, com aviso"] : ["ok", "Tudo certo"];
  return { esp, divergencias, total, semAviso, selo: { texto, classe } };
}

/** Monta o quadro de uma leitura. As recuperadas do aparelho vêm com o cartão fechado, para a página abrir rápido. */
function criarBloco(r, aberta) {
  const { esp, divergencias, selo } = conferir(r);
  const aluno = r.qr?.split("|")[2];
  // o título é o número impresso no cartão; a origem e a hora da leitura vão embaixo
  const nomeCartao = esp ? (esp.cartao > 100 ? `Cartão ${esp.cartao - 100}` : `Cartão ${esp.cartao} (lote 1)`) : aluno ? `Cartão do ID ${aluno}` : r.origem;
  const quando = new Date(r.quando).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const bloco = document.createElement("section");
  bloco.className = "leitura";
  bloco.innerHTML = `
    <div class="topo"><h2>${esc(nomeCartao)}</h2><span class="selo ${selo.classe}">${selo.texto}</span></div>
    ${r.id === undefined ? `<p class="dados erro">Não guardada no aparelho</p>` : ""}
    <img class="nome" alt="Nome escrito no cartão">
    <p class="dados">${nomeCartao === r.origem ? "" : `${esc(r.origem)} · `}${esc(quando)} · QR Code: <b>${esc(r.qr ?? "não lido")}</b> · Tipo de prova: <b>${esc(r.versao || "em branco")}</b> · ${r.ms} ms
      ${esp ? ` · ${esc(esp.cenario)}` : ""}</p>
    ${r.avisos.length ? `<p class="dados">Avisos de leitura incerta: ${r.avisos.map((a) => `<b>${esc(rotulo(a.questao))}</b> (${esc(a.motivo)})`).join(", ")}</p>` : ""}
    ${divergencias.length ? `<ul class="lista">${divergencias.map((d) => `<li class="${d.avisado ? "aviso" : "erro"}">${esc(rotulo(d.rot))}: leu "${esc(d.lido)}", o esperado era "${esc(d.certo)}"${d.avisado ? " (com aviso)" : " — sem aviso"}</li>`).join("")}</ul>` : ""}
    <details><summary>Ver as respostas lidas</summary>${tabela(r, esp)}</details>
    <details class="ver-cartao"><summary>Ver o cartão</summary>
      <div class="legenda">No cartão endireitado:<span style="background:#1f9d48"></span>marcada<span style="background:#e08a00"></span>marca fraca ou rasura<span style="background:#d93025"></span>diferente do esperado</div>
      <canvas class="cartao"></canvas></details>
    <button class="apagar" type="button">Apagar esta leitura</button>`;

  const imgNome = bloco.querySelector("img.nome");
  imgNome.onload = imgNome.onerror = () => URL.revokeObjectURL(imgNome.src);
  imgNome.src = URL.createObjectURL(r.nome);

  const ver = bloco.querySelector(".ver-cartao");
  const cv = ver.querySelector("canvas");
  ver.addEventListener("toggle", () => {
    if (ver.open) desenharCartao(cv, r, esp).catch(() => cv.replaceWith("Não consegui abrir a imagem deste cartão."));
    else cv.width = cv.height = 0; // fechado, não ocupa memória
  });
  ver.open = aberta;

  bloco.querySelector(".apagar").addEventListener("click", async () => {
    if (!confirm(`Apagar a leitura "${nomeCartao}" (${quando}) deste aparelho?`)) return;
    try {
      if (r.id !== undefined) await apagarLeitura(r.id);
    } catch (e) { return avisarFalha(`Não consegui apagar: ${e.message}`); }
    leituras.splice(leituras.indexOf(r), 1);
    if (!leituras.some((l) => l.qr === r.qr)) lidos.delete(r.qr); // pode ser lido de novo
    bloco.remove();
    atualizarResumo();
  });
  return bloco;
}

btApagarTodas.addEventListener("click", async () => {
  if (!confirm(`Apagar as ${leituras.length} leituras deste aparelho? Não dá para desfazer.`)) return;
  try { await apagarTodas(); } catch (e) { return avisarFalha(`Não consegui apagar: ${e.message}`); }
  leituras.length = 0;
  lidos.clear();
  falhas = 0;
  caixa.replaceChildren();
  alerta.hidden = true;
  atualizarResumo();
});

function avisarFalha(texto) {
  alerta.textContent = texto;
  alerta.hidden = false;
}

function paraJpeg(rec) {
  const cv = document.createElement("canvas");
  cv.width = rec.width; cv.height = rec.height;
  cv.getContext("2d").putImageData(new ImageData(rec.data, rec.width, rec.height), 0, 0);
  return new Promise((ok) => cv.toBlob(ok, "image/jpeg", 0.85));
}

/** Desenha o cartão endireitado com as marcações por cima. */
async function desenharCartao(cv, r, esp) {
  const { pxmm, margem: m } = r;
  const bmp = await createImageBitmap(r.cartao);
  cv.width = bmp.width; cv.height = bmp.height;
  const ctx = cv.getContext("2d");
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  for (const b of r.bolinhas) {
    let deveria = null;
    if (esp) {
      const e = b.questao === "versao" ? esp.versao : esp.respostas[b.questao];
      deveria = b.coluna ? (e || "")[["C", "D", "U"].indexOf(b.coluna)] === b.valor : (e || "").includes(b.valor);
    }
    const forte = b.rel >= LIMITES.marcada;
    const fraca = b.rel >= LIMITES.duvida && !forte;
    const riscada = forte && (b.riscada || b.talvezRiscada);
    // o que o leitor decidiu para esta bolinha
    const resp = b.questao === "versao" ? r.versao : r.respostas[b.questao] || "";
    const lida = b.coluna
      ? (resp.includes("|") ? resp.split("|")[["C", "D", "U"].indexOf(b.coluna)] : resp[["C", "D", "U"].indexOf(b.coluna)] || "").includes(b.valor)
      : resp.includes(b.valor);
    let cor = null;
    if (esp && lida !== deveria) cor = "#d93025";
    else if (fraca || riscada) cor = "#e08a00";
    else if (forte) cor = "#1f9d48";
    if (!cor) continue;
    ctx.beginPath();
    ctx.arc((b.u + b.du + m) * pxmm, (b.v + b.dv + m) * pxmm, (layout.raioBolinha + 0.7) * pxmm, 0, 2 * Math.PI);
    ctx.lineWidth = 3;
    ctx.strokeStyle = cor;
    ctx.stroke();
  }
}

function tabela(r, esp) {
  const linhas = [["Tipo de prova", r.versao, esp?.versao]];
  for (const l of layout.linhas) linhas.push([`Questão ${l.questao}`, r.respostas[l.questao], esp?.respostas[l.questao]]);
  return `<table><tr><th></th><th>Lido</th>${esp ? "<th>Esperado</th>" : ""}</tr>${linhas
    .map(([a, b, c]) => `<tr><td>${a}</td><td>${esc(b || "—")}</td>${esp ? `<td>${esc(c || "—")}</td>` : ""}</tr>`)
    .join("")}</table>`;
}

function atualizarResumo() {
  const n = leituras.length;
  btApagarTodas.hidden = !n;
  if (!n && !falhas) { resumo.textContent = "Nenhuma leitura guardada neste aparelho."; return; }
  let total = 0, comAviso = 0, semAviso = 0;
  for (const l of leituras) {
    const c = conferir(l);
    total += c.total;
    semAviso += c.semAviso;
    comAviso += c.divergencias.length - c.semAviso;
  }
  resumo.textContent = `${n} leitura(s) de ${lidos.size} cartão(ões)${falhas ? ` · ${falhas} foto(s) sem leitura` : ""} · ` +
    `${total - comAviso - semAviso} de ${total} respostas iguais ao esperado · ` +
    `${comAviso} diferente(s) com aviso · ${semAviso} diferente(s) sem aviso`;
}

const rotulo = (q) => (q === "versao" ? "Tipo de prova" : /^\d+$/.test(String(q)) ? `Questão ${q}` : String(q));
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// leituras de antes: voltam para a tela ao abrir a página
try {
  for (const l of await carregarLeituras()) incluir(l, false);
} catch (e) {
  avisarFalha(`Este navegador não deixou abrir as leituras guardadas (${e.message || e.name}). O que for lido agora pode se perder ao recarregar.`);
}
atualizarResumo();
document.getElementById("abrir-camera").disabled = entrada.disabled = false;
