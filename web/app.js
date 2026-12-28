// Página do protótipo: lê as fotos escolhidas e compara com as respostas esperadas.
import { lerCartao, recortar, LIMITES } from "../src/leitor/ler-cartao.js";
import { abrirCamera } from "./camera.js";

// aparece no alto da página, para saber qual leitor está aberto: mude a cada publicação
const VERSAO = "28/12/2026, 2";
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
const totais = { fotos: 0, certas: 0, total: 0, semAviso: 0, comAviso: 0, falhas: 0 };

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
  mostrarLeitura(img, r, ms, arquivo.name);
}

// Câmera ao vivo. Com "?simular" no endereço, usa fotos escolhidas no lugar da câmera (testes no PC).
const simular = new URLSearchParams(location.search).has("simular");
const entradaSimulada = document.getElementById("fotos-simuladas");
document.getElementById("abrir-camera").addEventListener("click", () => {
  if (simular) entradaSimulada.click();
  else abrirCamera({ layout, decodificarQR, aoLer: aoLerDaCamera, lidos: lidosNaCamera });
});
entradaSimulada.addEventListener("change", () => {
  const arquivos = [...entradaSimulada.files];
  entradaSimulada.value = "";
  if (arquivos.length) abrirCamera({ layout, decodificarQR, aoLer: aoLerDaCamera, lidos: lidosNaCamera, simular: arquivos });
});
let numeroCamera = 0;
const lidosNaCamera = new Set(); // vale enquanto a página estiver aberta
function aoLerDaCamera(img, r, ms) {
  numeroCamera++;
  return mostrarLeitura(img, r, ms, `Câmera, ${numeroCamera}ª leitura`);
}

/** Mostra uma leitura na lista e devolve o selo ({ texto, classe }). */
function mostrarLeitura(img, r, ms, titulo) {
  totais.fotos++;
  const bloco = document.createElement("section");
  bloco.className = "leitura";
  caixa.prepend(bloco);

  if (!r.ok) {
    totais.falhas++;
    bloco.innerHTML = `<div class="topo"><h2>${esc(titulo)}</h2><span class="selo erro">Não lido</span></div>
      <p class="dados">${esc(r.erro)} Tente outra foto, com o cartão inteiro e os seis quadrados pretos aparecendo.</p>`;
    atualizarResumo();
    return { texto: "Não lido", classe: "erro" };
  }

  // compara com as respostas esperadas do cartão de teste (pelo ID do QR Code)
  const aluno = r.qr?.split("|")[2];
  const esp = esperadas.cartoes.find((c) => c.aluno === aluno);
  // o título é o número impresso no cartão; a ordem da leitura (ou o nome da foto) vai embaixo
  const nomeCartao = esp ? (esp.cartao > 100 ? `Cartão ${esp.cartao - 100}` : `Cartão ${esp.cartao} (lote 1)`) : aluno ? `Cartão do ID ${aluno}` : titulo;
  const comAviso = new Set(r.avisos.map((a) => String(a.questao)));
  const divergencias = [];
  if (esp) {
    const conferir = (rot, lido, certo) => {
      totais.total++;
      if (lido === certo) { totais.certas++; return; }
      const avisado = comAviso.has(rot);
      avisado ? totais.comAviso++ : totais.semAviso++;
      divergencias.push({ rot, lido, certo, avisado });
    };
    conferir("versao", r.versao, esp.versao);
    for (const [q, v] of Object.entries(esp.respostas)) conferir(q, r.respostas[q], v);
  }
  const semAviso = divergencias.filter((d) => !d.avisado).length;
  // sem o QR Code não dá para saber de quem é o cartão, e a imagem pode estar
  // mal encaixada: a leitura não é confiável
  const selo = !r.qr ? ["erro", "QR Code não lido: confira"] : !esp ? ["aviso", "Sem gabarito de teste"] : semAviso ? ["erro", `${semAviso} erro(s) sem aviso`]
    : divergencias.length ? ["aviso", "Divergência com aviso"] : r.avisos.length ? ["aviso", "Certo, com aviso"] : ["ok", "Tudo certo"];

  // recorte do nome (como na futura tela de nota) e cartão endireitado com as marcações
  const nome = recortar(img, r.H, layout.regiaoNome.u, layout.regiaoNome.v, layout.regiaoNome.largura, layout.regiaoNome.altura, 4);
  const cartao = desenharCartao(img, r);

  bloco.innerHTML = `
    <div class="topo"><h2>${esc(nomeCartao)}</h2><span class="selo ${selo[0]}">${selo[1]}</span></div>
    <canvas class="nome"></canvas>
    <p class="dados">${nomeCartao === titulo ? "" : `${esc(titulo)} · `}QR Code: <b>${esc(r.qr ?? "não lido")}</b> · Tipo de prova: <b>${esc(r.versao || "em branco")}</b> · ${ms} ms
      ${esp ? ` · ${esc(esp.cenario)}` : ""}</p>
    ${r.avisos.length ? `<p class="dados">Avisos de leitura incerta: ${r.avisos.map((a) => `<b>${esc(rotulo(a.questao))}</b> (${esc(a.motivo)})`).join(", ")}</p>` : ""}
    ${divergencias.length ? `<ul class="lista">${divergencias.map((d) => `<li class="${d.avisado ? "aviso" : "erro"}">${esc(rotulo(d.rot))}: leu "${esc(d.lido)}", o esperado era "${esc(d.certo)}"${d.avisado ? " (com aviso)" : " — sem aviso"}</li>`).join("")}</ul>` : ""}
    <details><summary>Ver as respostas lidas</summary>${tabela(r, esp)}</details>
    <div class="legenda">No cartão endireitado:<span style="background:#1f9d48"></span>marcada<span style="background:#e08a00"></span>marca fraca ou rasura<span style="background:#d93025"></span>diferente do esperado</div>`;
  const cvNome = bloco.querySelector("canvas.nome");
  cvNome.width = nome.width; cvNome.height = nome.height;
  cvNome.getContext("2d").putImageData(new ImageData(nome.data, nome.width, nome.height), 0, 0);
  cartao.className = "cartao";
  bloco.append(cartao);
  atualizarResumo();
  return { texto: selo[1], classe: selo[0] };
}

function desenharCartao(img, r) {
  const pxmm = 5;
  const m = 6; // margem em mm em volta dos quadrados
  const rec = recortar(img, r.H, -m, -m, layout.largura + 2 * m, layout.altura + 2 * m, pxmm);
  const cv = document.createElement("canvas");
  cv.width = rec.width; cv.height = rec.height;
  const ctx = cv.getContext("2d");
  ctx.putImageData(new ImageData(rec.data, rec.width, rec.height), 0, 0);
  const aluno = r.qr?.split("|")[2];
  const esp = esperadas.cartoes.find((c) => c.aluno === aluno);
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
  return cv;
}

function tabela(r, esp) {
  const linhas = [["Tipo de prova", r.versao, esp?.versao]];
  for (const l of layout.linhas) linhas.push([`Questão ${l.questao}`, r.respostas[l.questao], esp?.respostas[l.questao]]);
  return `<table><tr><th></th><th>Lido</th>${esp ? "<th>Esperado</th>" : ""}</tr>${linhas
    .map(([a, b, c]) => `<tr><td>${a}</td><td>${esc(b || "—")}</td>${esp ? `<td>${esc(c || "—")}</td>` : ""}</tr>`)
    .join("")}</table>`;
}

function atualizarResumo() {
  const t = totais;
  resumo.textContent = `${t.fotos} foto(s) · ${t.falhas} sem leitura · ${t.certas} de ${t.total} respostas iguais ao esperado · ` +
    `${t.comAviso} diferente(s) com aviso · ${t.semAviso} diferente(s) sem aviso`;
}

const rotulo = (q) => (q === "versao" ? "Tipo de prova" : /^\d+$/.test(String(q)) ? `Questão ${q}` : String(q));
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
