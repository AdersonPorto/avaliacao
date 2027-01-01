// Página do protótipo: lê as fotos escolhidas ou os cartões da câmera, compara com as
// respostas esperadas e guarda as leituras no aparelho.
import { lerCartao, recortar, LIMITES } from "../src/leitor/ler-cartao.js";
import { abrirCamera } from "./camera.js";
import { carregarLeituras, guardarLeitura, guardarRevisao, apagarLeitura, apagarTodas } from "./guardar.js";
import { abrirCadastro } from "./cadastro.js";
import { criarTelaGerar } from "./gerar.js";
import { abrirEnvio, enviarLeituras } from "./enviar.js";
import { criarTelaNotas } from "./notas.js";
import { criarTelaRelatorios } from "./relatorios.js";
import { criarTelaPlanilha } from "./planilha.js";
import { criarTelaRevisao } from "./revisao.js";
import { esc, comVirgula } from "./texto.js";
import { calcularNota } from "../src/nota.js";
import { duvidasDe, leiturasQueValem, pendentesDe, porExtenso, valoresFinais } from "../src/revisao.js";
import { posicaoPorHora, separarChegada } from "../src/envio.js";
import { separarQR } from "../src/qr.js";
import { CODIGOS, layoutT001, layoutDoQR, questoesDe } from "../src/modelos.js";
import { provaFicticia } from "../src/exemplo.js";

// aparece no alto da página, para saber qual leitor está aberto: mude a cada publicação
const VERSAO = "30/12/2026, 5";
document.getElementById("versao").textContent = VERSAO;

const layout = layoutT001(); // o cartão comum; o de cada leitura vem do QR Code (layoutDoQR)
const esperadas = await (await fetch("../testes/respostas_esperadas.json")).json();
const real = await (await fetch("../testes/preenchimento_real.json")).json();
for (const d of real.diferencas) esperadas.cartoes.find((c) => c.cartao === d.cartao).respostas[d.questao] = d.papel;
// lote 2 (cartões 2-01 a 2-30, IDs 90101 a 90130) e lote 3 (3-01 a 3-04, com os tipos de prova de A a H)
// e lote 4 (4-01 a 4-04, com o tipo de prova no final e, em dois deles, 40 questões)
for (const lote of ["lote2", "lote3", "lote4"]) {
  const mais = await fetch(`../testes/${lote}/respostas_esperadas.json`).then((r) => (r.ok ? r.json() : { cartoes: [] })).catch(() => ({ cartoes: [] }));
  esperadas.cartoes.push(...mais.cartoes);
}

const decodificarQR = (data, w, h) => window.jsQR(data, w, h)?.data ?? null;
const entrada = document.getElementById("fotos");
const caixa = document.getElementById("leituras");
const resumo = document.getElementById("resumo");
const btApagarTodas = document.getElementById("apagar-todas");
const alerta = document.getElementById("alerta");
const chegada = document.getElementById("chegada");
const btEnviar = document.getElementById("enviar-leituras");
const entradaCelular = document.getElementById("leituras-do-celular");

const leituras = []; // todas as que estão na tela, na ordem em que foram lidas
const lidos = new Set(); // QR Codes dessas leituras, para avisar cartão repetido
const quadros = new Map(); // leitura → quadro dela na tela
let cadastro = null; // turmas e provas (null se o navegador não deixou abrir)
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
  const r = lerCartao(img, layout, { decodificarQR, layoutDoQR });
  const ms = Math.round(performance.now() - t0);
  await registrarLeitura(img, r, ms, arquivo.name);
}

// Câmera ao vivo. Com "?simular" no endereço, usa fotos escolhidas no lugar da câmera (testes no PC).
const simular = new URLSearchParams(location.search).has("simular");
const entradaSimulada = document.getElementById("fotos-simuladas");
document.getElementById("abrir-camera").addEventListener("click", () => {
  if (simular) entradaSimulada.click();
  else abrirCamera({ layout, layoutDoQR, decodificarQR, aoLer: aoLerDaCamera, lidos, contarLeituras: () => leituras.length });
});
entradaSimulada.addEventListener("change", () => {
  const arquivos = [...entradaSimulada.files];
  entradaSimulada.value = "";
  if (arquivos.length) abrirCamera({ layout, layoutDoQR, decodificarQR, aoLer: aoLerDaCamera, lidos, contarLeituras: () => leituras.length, simular: arquivos });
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
    quando: new Date().toISOString(), leitor: VERSAO, origem, ms, modelo: layoutDoQR(r.qr).modelo,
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
  const { selo } = conferir(leitura);
  const n = notaDe(leitura);
  const duvidas = pendentesDe(leitura).length;
  if (!n) return selo;
  // na câmera, a nota vem primeiro; o resultado do teste continua junto
  const texto = n.nota === null ? `Sem nota: ${n.motivo}` : duvidas ? `Nota provisória ${comVirgula(n.nota)}, ${textoDuvidas(duvidas)}` : `Nota ${comVirgula(n.nota)}`;
  return { texto: `${texto} · ${selo.texto}`, classe: n.nota === null && selo.classe === "ok" ? "aviso" : selo.classe };
}

/** Nota pelo gabarito cadastrado, ou null se não há prova com o código do cartão. */
function notaDe(leitura) {
  const prova = cadastro?.provaDoCodigo(separarQR(leitura.qr)?.avaliacao);
  return prova ? { ...calcularNota(leitura, prova, questoesDe(prova.codigo)), prova } : null;
}

function incluir(leitura, aberta) {
  // uma leitura que chega do celular pode ser mais antiga que as daqui
  const i = posicaoPorHora(leituras, leitura);
  leituras.splice(i, 0, leitura);
  if (leitura.qr) lidos.add(leitura.qr);
  const bloco = criarBloco(leitura, aberta);
  quadros.set(leitura, bloco);
  atualizarQuadros(leitura.qr);
  const seguinte = quadros.get(leituras[i + 1]);
  if (seguinte) seguinte.after(bloco); // na tela, a mais nova fica em cima
  else caixa.prepend(bloco);
}

/** Uma leitura nova, apagada ou revisada muda o quadro das outras do mesmo cartão e a conta das dúvidas. */
function atualizarQuadros(qr) {
  for (const l of leituras) if (l.qr === qr) mostrarNota(l);
  contarDuvidas();
}

const textoDuvidas = (n) => `${n} ${n === 1 ? "dúvida" : "dúvidas"}`;

function contarDuvidas() {
  const n = leiturasQueValem(leituras).filter((l) => pendentesDe(l).length).length;
  document.getElementById("quantas-duvidas").textContent = n ? ` (${n})` : "";
}

/** Guarda decisões da revisão: { questao: valor }, em que null desfaz. */
async function decidirDuvidas(leitura, mudancas) {
  const revisao = { ...leitura.revisao };
  for (const [q, valor] of Object.entries(mudancas)) {
    if (valor === null) delete revisao[q];
    else revisao[q] = { valor, quando: new Date().toISOString() };
  }
  // a que não pôde ser guardada no aparelho é revisada só na tela, como o resto dela
  if (leitura.id !== undefined) await guardarRevisao(leitura.id, revisao);
  leitura.revisao = revisao;
  atualizarQuadros(leitura.qr);
}

function notaEmHtml(leitura) {
  const n = notaDe(leitura);
  if (!n) return "";
  const aluno = cadastro?.acharAluno(separarQR(leitura.qr)?.aluno);
  const quem = aluno ? `${esc(aluno.nome)} · ${esc(aluno.turma.nome)}` : "Aluno não cadastrado";
  return n.nota === null
    ? `<b>Sem nota</b>: ${esc(n.motivo)}<br><span class="dados">${quem}</span>`
    : `Nota${n.conferir.length ? " provisória" : ""} <b>${comVirgula(n.nota)}</b> de ${comVirgula(n.prova.valor)}<br><span class="dados">${quem} · ${n.acertos} de ${n.total} certas · ${pontos(n.pontos)} de ${pontos(n.maximo)} pontos</span>`;
}

/** Escreve (ou atualiza) a nota e a tabela de respostas no quadro de uma leitura. */
function mostrarNota(leitura) {
  const bloco = quadros.get(leitura);
  const n = notaDe(leitura);
  const p = bloco.querySelector(".nota");
  p.hidden = !n;
  p.innerHTML = notaEmHtml(leitura);
  // só a última leitura do cartão vale, e só ela é revisada
  const vale = !leitura.qr || leituras.findLast((l) => l.qr === leitura.qr) === leitura;
  bloco.querySelector(".substituida").hidden = vale;
  const duvidas = leitura.qr && vale ? pendentesDe(leitura).length : 0;
  const bt = bloco.querySelector(".revisar");
  bt.hidden = !duvidas;
  bt.textContent = `Revisar ${textoDuvidas(duvidas)}`;
  const selo = seloAgora(leitura);
  const elSelo = bloco.querySelector(".selo");
  elSelo.className = `selo ${selo.classe}`;
  elSelo.textContent = selo.texto;
  bloco.querySelector(".avisos").innerHTML = avisosEmHtml(leitura);
  bloco.querySelector(".respostas").innerHTML = tabela(leitura, conferir(leitura).esp, n?.questoes);
}
const pontos = (x) => x.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

/** Compara com as respostas esperadas do cartão de teste (pelo ID do QR Code). */
function conferir(r) {
  // só os cartões de teste têm resposta esperada; o mesmo aluno em outra prova não é um deles
  const qr = separarQR(r.qr);
  const esp = qr && esperadas.cartoes.find((c) => c.aluno === qr.aluno && separarQR(c.qr).avaliacao === qr.avaliacao);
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
  const [classe, texto] = !r.qr ? ["erro", "QR Code não lido: confira"] : !esp ? (r.avisos.length ? ["aviso", "Lido, com dúvidas"] : ["ok", "Lido"]) : semAviso ? ["erro", `${semAviso} erro(s) sem aviso`]
    : divergencias.length ? ["aviso", "Divergência com aviso"] : r.avisos.length ? ["aviso", "Certo, com aviso"] : ["ok", "Tudo certo"];
  return { esp, divergencias, total, semAviso, selo: { texto, classe } };
}

/** O selo do teste, trocado por "Revisado" quando todas as dúvidas foram decididas. Um erro sem aviso continua à vista. */
function seloAgora(leitura) {
  const { selo } = conferir(leitura);
  const revisado = duvidasDe(leitura).length > 0 && !pendentesDe(leitura).length;
  return revisado && selo.classe !== "erro" ? { texto: "Revisado", classe: "ok" } : selo;
}

/** Os avisos que ainda esperam o professor e um resumo dos que ele já decidiu. */
function avisosEmHtml(leitura) {
  const duvidas = duvidasDe(leitura);
  const faltam = duvidas.filter((d) => d.decisao === null);
  const corrigidas = duvidas.filter((d) => d.decisao !== null && d.decisao !== d.lido);
  const confirmadas = duvidas.length - faltam.length - corrigidas.length;
  const partes = [];
  if (faltam.length) partes.push(`Avisos de leitura incerta: ${faltam.map((d) => `<b>${esc(rotulo(d.questao))}</b> (${esc(d.motivo)})`).join(", ")}`);
  if (confirmadas) partes.push(`Você confirmou ${confirmadas} ${confirmadas === 1 ? "marca" : "marcas"} com aviso.`);
  if (corrigidas.length) partes.push(`Você corrigiu: ${corrigidas.map((d) => `<b>${esc(rotulo(d.questao))}</b>`).join(", ")}.`);
  return partes.join("<br>");
}

/** O título é o número impresso no cartão; a origem e a hora da leitura vão embaixo. */
function tituloDe(r, esp = conferir(r).esp) {
  const aluno = separarQR(r.qr)?.aluno;
  if (!esp) return aluno ? `Cartão do ID ${aluno}` : r.origem;
  return esp.cartao > 200 ? `Cartão ${numeroImpresso(esp)}` : esp.cartao > 100 ? `Cartão ${esp.cartao - 100}` : `Cartão ${esp.cartao} (lote 1)`;
}

/** Monta o quadro de uma leitura. As recuperadas do aparelho vêm com o cartão fechado, para a página abrir rápido. */
function criarBloco(r, aberta) {
  const { esp, divergencias } = conferir(r);
  const nomeCartao = tituloDe(r, esp);
  const quando = new Date(r.quando).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const bloco = document.createElement("section");
  bloco.className = "leitura";
  bloco.innerHTML = `
    <div class="topo"><h2>${esc(nomeCartao)}</h2><span class="selo"></span></div>
    ${r.id === undefined ? `<p class="dados erro">Não guardada no aparelho</p>` : ""}
    <p class="nota" hidden></p>
    <p class="dados substituida" hidden>Este cartão foi lido de novo depois: vale a leitura mais nova.</p>
    <button class="botao pequeno revisar" type="button" hidden></button>
    <img class="nome" alt="Nome escrito no cartão">
    <p class="dados">${nomeCartao === r.origem ? "" : `${esc(r.origem)} · `}${esc(quando)} · QR Code: <b>${esc(r.qr ?? "não lido")}</b> · Tipo de prova: <b>${esc(r.versao || "em branco")}</b> · ${r.ms} ms
      ${esp ? ` · ${esc(esp.cenario)}` : ""}</p>
    <p class="dados avisos"></p>
    ${divergencias.length ? `<ul class="lista">${divergencias.map((d) => `<li class="${d.avisado ? "aviso" : "erro"}">${esc(rotulo(d.rot))}: leu "${esc(d.lido)}", o esperado era "${esc(d.certo)}"${d.avisado ? " (com aviso)" : " — sem aviso"}</li>`).join("")}</ul>` : ""}
    <details><summary>Ver as respostas lidas</summary><div class="respostas rolar"></div></details>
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

  bloco.querySelector(".revisar").addEventListener("click", () => revisar(r));

  bloco.querySelector(".apagar").addEventListener("click", async () => {
    if (!confirm(`Apagar a leitura "${nomeCartao}" (${quando}) deste aparelho?`)) return;
    try {
      if (r.id !== undefined) await apagarLeitura(r.id);
    } catch (e) { return avisarFalha(`Não consegui apagar: ${e.message}`); }
    leituras.splice(leituras.indexOf(r), 1);
    quadros.delete(r);
    if (!leituras.some((l) => l.qr === r.qr)) lidos.delete(r.qr); // pode ser lido de novo
    bloco.remove();
    atualizarQuadros(r.qr);
    atualizarResumo();
  });
  return bloco;
}

btApagarTodas.addEventListener("click", async () => {
  if (!confirm(`Apagar as ${leituras.length} leituras deste aparelho? Não dá para desfazer.`)) return;
  try { await apagarTodas(); } catch (e) { return avisarFalha(`Não consegui apagar: ${e.message}`); }
  leituras.length = 0;
  quadros.clear();
  lidos.clear();
  falhas = 0;
  caixa.replaceChildren();
  alerta.hidden = chegada.hidden = true;
  contarDuvidas();
  atualizarResumo();
});

// ---------- Do celular ao computador ----------
btEnviar.addEventListener("click", async () => {
  btEnviar.disabled = true;
  try {
    const n = leituras.length;
    const r = await enviarLeituras(leituras);
    if (r !== "cancelado") avisarChegada(`${n} leitura(s) ${r === "enviado" ? "entregues ao aplicativo que você escolheu" : "salvas em um arquivo, nos downloads deste aparelho"}. No computador, abra o arquivo em "Abrir leituras do celular". Só apague daqui depois de ver as leituras lá.`);
  } catch (e) { avisarFalha(`Não consegui preparar o envio (${e.message || e.name}). As leituras continuam neste aparelho.`); } finally { btEnviar.disabled = false; }
});

entradaCelular.addEventListener("change", async () => {
  const [arquivo] = entradaCelular.files;
  if (!arquivo) return;
  alerta.hidden = chegada.hidden = true;
  entradaCelular.disabled = true;
  try {
    const { leituras: chegaram, erro } = await abrirEnvio(arquivo);
    if (erro) return avisarFalha(erro);
    const { novas, revisoes } = separarChegada(leituras, chegaram);
    let guardadas = 0;
    try {
      for (const l of novas) {
        l.id = await guardarLeitura(l);
        incluir(l, false);
        guardadas++;
      }
      for (const { leitura, revisao } of revisoes) {
        if (leitura.id !== undefined) await guardarRevisao(leitura.id, revisao);
        leitura.revisao = revisao;
        atualizarQuadros(leitura.qr);
      }
    } catch (e) {
      return avisarFalha(`Só ${guardadas} de ${novas.length} leituras novas foram guardadas (${e.message || e.name}). Abra o mesmo arquivo de novo: o que já entrou não se repete.`);
    } finally { atualizarResumo(); }
    const repetidas = chegaram.length - novas.length;
    const semProva = [...new Set(novas.map((l) => separarQR(l.qr)?.avaliacao).filter((c) => c && !cadastro?.provaDoCodigo(c)))];
    avisarChegada([
      `${novas.length} leitura(s) nova(s) do celular.`, repetidas ? `${repetidas} já estava(m) aqui.` : "",
      revisoes.length ? `${revisoes.length} revisão(ões) feita(s) no celular foram aproveitadas.` : "",
      semProva.length ? `Sem nota por enquanto: a prova de código ${semProva.join(", ")} não está neste aparelho. Abra o arquivo no computador em que ela foi criada.` : "",
    ].filter(Boolean).join(" "));
  } catch (e) { avisarFalha(`Não consegui abrir o arquivo (${e.message || e.name}).`); } finally {
    entradaCelular.value = "";
    entradaCelular.disabled = false;
  }
});

function avisarChegada(texto) {
  chegada.textContent = texto;
  chegada.hidden = false;
}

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

function tabela(r, esp, corrigidas) {
  const final = valoresFinais(r);
  const lido = (q, valor, numero) => {
    const vale = q === "versao" ? final.versao : final.respostas[q];
    return vale === valor ? valor : `${porExtenso(vale, numero)} (leu ${porExtenso(valor, numero)})`;
  };
  const linhas = [["Tipo de prova", lido("versao", r.versao), esp?.versao]];
  for (const l of layoutDoQR(r.qr).linhas) linhas.push([`Questão ${l.questao}`, lido(l.questao, r.respostas[l.questao], l.tipo === "numero"), esp?.respostas[l.questao], corrigidas?.[l.questao]]);
  return `<table><tr><th></th><th>Lido</th>${esp ? "<th>Roteiro</th>" : ""}${corrigidas ? "<th>Gabarito</th><th>Pontos</th>" : ""}</tr>${linhas
    .map(([a, b, c, q]) => `<tr><td>${a}</td><td>${esc(b || "—")}</td>${esp ? `<td>${esc(c || "—")}</td>` : ""}${corrigidas ? (q ? `<td>${esc(q.gabarito)}</td><td class="${q.certo ? "certo" : ""}">${pontos(q.pontos)}</td>` : "<td></td><td></td>") : ""}</tr>`)
    .join("")}</table>`;
}

function atualizarResumo() {
  const n = leituras.length;
  btApagarTodas.hidden = btEnviar.hidden = !n;
  if (!n && !falhas) { resumo.textContent = "Nenhuma leitura guardada neste aparelho."; return; }
  let total = 0, comAviso = 0, semAviso = 0;
  for (const l of leituras) {
    const c = conferir(l);
    total += c.total;
    semAviso += c.semAviso;
    comAviso += c.divergencias.length - c.semAviso;
  }
  resumo.textContent = `${n} leitura(s) de ${lidos.size} cartão(ões)${falhas ? ` · ${falhas} foto(s) sem leitura` : ""}`;
  // a comparação só existe para os cartões de teste
  if (total) resumo.textContent += ` · ${total - comAviso - semAviso} de ${total} respostas iguais ao esperado · ${comAviso} diferente(s) com aviso · ${semAviso} diferente(s) sem aviso`;
}

const rotulo = (q) => (q === "versao" ? "Tipo de prova" : /^\d+$/.test(String(q)) ? `Questão ${q}` : String(q));

// ---------- Telas: Ler cartões, Dúvidas, Turmas e provas, Gerar cartões, Notas, Relatórios ----------
const abas = [...document.querySelectorAll("nav [data-tela]")];
let mostrarGerar = () => {}, mostrarNotas = () => {}, mostrarRelatorios = () => {}, telaPlanilha = null;
function abrirTela(tela) {
  // a tela da planilha não tem botão próprio: abre pela de notas
  for (const a of abas) a.setAttribute("aria-pressed", a.dataset.tela === (tela === "tela-planilha" ? "tela-notas" : tela));
  for (const s of document.querySelectorAll("main > section")) s.hidden = s.id !== tela;
  if (tela === "tela-planilha") telaPlanilha?.mostrar();
  else telaPlanilha?.sair();
  if (tela === "tela-gerar") mostrarGerar();
  if (tela === "tela-notas") mostrarNotas();
  if (tela === "tela-relatorios") mostrarRelatorios();
  if (tela === "tela-revisao") telaRevisao.mostrar();
}
for (const aba of abas) aba.addEventListener("click", () => abrirTela(aba.dataset.tela));

const telaRevisao = criarTelaRevisao({
  caixa: document.getElementById("tela-revisao"), leituras, layoutDe: (l) => layoutDoQR(l.qr),
  titulo: (l) => tituloDe(l), rotulo, notaEmHtml, decidir: decidirDuvidas,
});
/** Abre a tela de dúvidas já no cartão desta leitura. */
function revisar(leitura) {
  abrirTela("tela-revisao");
  telaRevisao.abrir(leitura);
}

/** O número que está impresso no cartão de teste: "05" no lote 1, "2-05" e "3-05" nos outros. */
function numeroImpresso(c) {
  const lote = Math.floor(c.cartao / 100) + 1, n = String(c.cartao % 100).padStart(2, "0");
  return lote > 1 ? `${lote}-${n}` : n;
}

/** Turma com os alunos dos cartões de teste e prova com gabarito inventado, de A a H. */
const criarExemplo = () => ({
  turma: { nome: "7º Z (fictícia)", alunos: esperadas.cartoes.map((c) => ({ id: c.aluno, nome: `Aluno Teste ${numeroImpresso(c)}` })) },
  provas: CODIGOS.map((c) => provaFicticia(questoesDe(c), c)),
});

try {
  cadastro = await abrirCadastro({
    caixa: document.getElementById("tela-cadastro"), criarExemplo,
    aoMudar: () => { for (const l of leituras) mostrarNota(l); },
  });
  const escolha = { prova: null, turma: null }; // a mesma em todas as telas, enquanto a página está aberta
  mostrarGerar = criarTelaGerar({ caixa: document.getElementById("tela-gerar"), cadastro, escolha, irParaCadastro: () => abrirTela("tela-cadastro") });
  mostrarNotas = criarTelaNotas({ caixa: document.getElementById("tela-notas"), cadastro, leituras, revisar, escolha, irParaPlanilha: () => { abrirTela("tela-planilha"); scrollTo(0, 0); } });
  mostrarRelatorios = criarTelaRelatorios({ caixa: document.getElementById("tela-relatorios"), cadastro, leituras, escolha, irParaNotas: () => abrirTela("tela-notas") });
  telaPlanilha = criarTelaPlanilha({ caixa: document.getElementById("tela-planilha"), cadastro, leituras, escolha, irParaNotas: () => abrirTela("tela-notas") });
} catch (e) {
  for (const id of ["tela-cadastro", "tela-gerar", "tela-notas", "tela-relatorios", "tela-planilha"]) document.getElementById(id).textContent = `Este navegador não deixou abrir o cadastro (${e.message || e.name}).`;
}

// leituras de antes: voltam para a tela ao abrir a página
try {
  for (const l of await carregarLeituras()) incluir(l, false);
} catch (e) {
  avisarFalha(`Este navegador não deixou abrir as leituras guardadas (${e.message || e.name}). O que for lido agora pode se perder ao recarregar.`);
}

// se a página fechou no meio de um lançamento na planilha, volta ao mesmo ponto
if (telaPlanilha?.retomar()) {
  abrirTela("tela-planilha");
  telaPlanilha.irAoPonto();
}
atualizarResumo();
document.getElementById("abrir-camera").disabled = entrada.disabled = entradaCelular.disabled = false;
