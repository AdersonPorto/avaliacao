// Câmera ao vivo com captura automática.
//
// Várias vezes por segundo, um quadro pequeno do vídeo é examinado só para achar
// os seis quadrados pretos (rápido). Quando o cartão inteiro está à vista, perto o
// bastante e parado por alguns quadros, o quadro em tamanho cheio é lido de
// verdade. A leitura só vale se o QR Code também for lido: isso garante que a
// imagem estava nítida e que o cartão foi encaixado no lugar certo.
// Se a leitura pelo vídeo falhar duas vezes seguidas, tira uma foto de verdade
// (mais nítida que um quadro de vídeo), quando o aparelho permite.
// Depois de ler, espera o cartão sair da frente antes de procurar o próximo.

import { acharCartao } from "../src/leitor/marcadores.js";
import { lerCartao, recortar } from "../src/leitor/ler-cartao.js";

const LADO_RAPIDO = 640; // tamanho do quadro usado para achar os quadrados
const LADO_LONGE = 960; // de vez em quando, sem cartão à vista, tenta maior (cartão longe)
const QUADROS_FIRMES = 3; // quadros seguidos quase sem movimento antes de ler
const MOVIMENTO_MAX = 0.012; // quanto pode mexer entre quadros (fração da diagonal)
const PXMM_MIN = 4.5; // detalhe mínimo (pixels do vídeo por mm do cartão) para o QR Code ser lido
const TAM_MIN = 0.42; // o cartão deve ocupar ao menos esta fração da largura da imagem...
const TAM_SOBE = 0.08; // ...e a exigência sobe a cada leitura que falha (o vídeo pode ter menos
const TAM_MAX = 0.85; //    detalhe do que a resolução promete), até este limite
const INTERVALO_MS = 90; // pausa mínima entre um exame e outro

/**
 * Abre a câmera em tela cheia.
 * aoLer(img, r, ms) é chamado a cada cartão novo, guarda a leitura e devolve (promessa) { texto, classe } para o aviso.
 * lidos: QR Codes já lidos (para avisar cartão repetido, mesmo depois de fechar e abrir). Quem preenche é o aoLer.
 * contarLeituras: quantas leituras há, contando as releituras do mesmo cartão (botão "Repetir").
 * simular: lista de arquivos de imagem para fingir uma câmera (testes no PC).
 */
export async function abrirCamera({ layout, layoutDoQR, decodificarQR, aoLer, lidos, contarLeituras, simular = null }) {
  const tela = document.createElement("div");
  tela.className = "camera";
  tela.innerHTML = `
    <video playsinline muted></video>
    <canvas class="sobre"></canvas>
    <div class="barra cima">
      <button class="fechar" type="button">Fechar</button>
      <span class="contagem"></span>
      <span class="botoes">
        <button class="voz" type="button"></button>
        <button class="repetidos" type="button"></button>
        <button class="lanterna" type="button" hidden>Lanterna</button>
      </span>
    </div>
    <div class="barra baixo">
      <p class="dica">Abrindo a câmera…</p>
      <p class="diag"></p>
      <div class="ultimo" hidden><canvas></canvas><span></span></div>
    </div>
    <div class="flash"></div>`;
  document.body.append(tela);
  document.body.classList.add("com-camera");

  const video = tela.querySelector("video");
  const sobre = tela.querySelector("canvas.sobre");
  const dica = tela.querySelector(".dica");
  const contagem = tela.querySelector(".contagem");
  const ultimo = tela.querySelector(".ultimo");
  const flash = tela.querySelector(".flash");
  const btLanterna = tela.querySelector(".lanterna");
  const diag = tela.querySelector(".diag");

  let aberto = true;
  let stream = null;
  let paraSimulacao = null;
  let travaTela = null;
  const som = criarSom();
  const voz = criarVoz(); // precisa ser criada já no toque em "Abrir câmera"
  const btVoz = tela.querySelector(".voz");
  const mostrarVoz = () => { btVoz.textContent = voz.ligada ? "Voz: sim" : "Voz: não"; btVoz.classList.toggle("ligada", voz.ligada); };
  mostrarVoz();
  btVoz.addEventListener("click", () => { voz.alternar(); mostrarVoz(); });
  // PROVISÓRIO (fase de testes): deixa ler o mesmo cartão mais de uma vez,
  // por exemplo o original e a cópia, que têm o mesmo QR Code.
  let repetidos = localStorage.getItem("leitor.repetidos") === "sim";
  const btRep = tela.querySelector(".repetidos");
  const mostrarRep = () => { btRep.textContent = repetidos ? "Repetir: sim" : "Repetir: não"; btRep.classList.toggle("ligada", repetidos); };
  mostrarRep();
  btRep.addEventListener("click", () => {
    repetidos = !repetidos;
    localStorage.setItem("leitor.repetidos", repetidos ? "sim" : "nao");
    mostrarRep();
  });
  const atualizarContagem = () => {
    const n = lidos.size;
    const total = contarLeituras();
    contagem.textContent = total > n ? `${total} leituras` : `${n} ${n === 1 ? "cartão lido" : "cartões lidos"}`;
  };
  atualizarContagem();

  const fechar = () => {
    aberto = false;
    voz.calar();
    stream?.getTracks().forEach((t) => t.stop());
    paraSimulacao?.();
    travaTela?.release?.().catch(() => {});
    tela.remove();
    document.body.classList.remove("com-camera");
  };
  tela.querySelector(".fechar").addEventListener("click", fechar);

  try {
    if (simular) {
      ({ stream, parar: paraSimulacao } = await cameraDeMentira(simular));
    } else {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Este navegador não libera a câmera para esta página. Use o endereço que começa com https.");
      }
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 2560 }, height: { ideal: 1440 } },
      });
    }
    video.srcObject = stream;
    await video.play();
  } catch (e) {
    dica.textContent = e.name === "NotAllowedError"
      ? "A câmera foi bloqueada. Libere o acesso à câmera nas permissões do navegador e tente de novo."
      : `Não consegui abrir a câmera: ${e.message}`;
    return;
  }

  // foco contínuo e lanterna, quando o aparelho permite
  const trilha = stream.getVideoTracks()[0];
  const recursos = trilha.getCapabilities?.() ?? {};
  if (recursos.focusMode?.includes("continuous")) trilha.applyConstraints({ advanced: [{ focusMode: "continuous" }] }).catch(() => {});
  if (recursos.torch) {
    let ligada = false;
    btLanterna.hidden = false;
    btLanterna.addEventListener("click", async () => {
      ligada = !ligada;
      await trilha.applyConstraints({ advanced: [{ torch: ligada }] }).catch(() => {});
      btLanterna.classList.toggle("ligada", ligada);
    });
  }
  travaTela = await navigator.wakeLock?.request("screen").catch(() => null);
  // foto de verdade (ImageCapture), para quando o quadro de vídeo não basta
  const camFoto = !simular && "ImageCapture" in window ? new ImageCapture(trilha) : null;
  const tirarFoto = async () => {
    let blob;
    try { blob = await camFoto.takePhoto({ fillLightMode: "off" }); } catch { blob = await camFoto.takePhoto(); }
    return createImageBitmap(blob);
  };

  const pequeno = document.createElement("canvas");
  const ctxP = pequeno.getContext("2d", { willReadFrequently: true });
  const grande = document.createElement("canvas");
  const ctxG = grande.getContext("2d", { willReadFrequently: true });

  let estado = "procurando"; // procurando → (lê) → trocar → procurando
  let anterior = null;
  let firmes = 0;
  let perdidos = 0;
  let semSeis = 0; // exames seguidos sem os seis quadrados
  let posLida = null;
  let falhasSeguidas = 0;
  let quadro = 0;
  let semCartao = false;
  let usarLonge = false;
  let faltouQuadrado = false; // cartão à vista, mas sem os seis quadrados no quadro pequeno
  let precisaMaior = false; // os seis só apareceram no quadro maior: fica nele até trocar de cartão
  let buscaClara = false; // procura um cartão de cópia muito clara, com os quadrados cinza
  let perdidoDesde = null;
  const cont = { falhas: 0, fotos: 0 };

  while (aberto) {
    await proximoQuadro(video);
    if (!aberto) break;
    const t0 = performance.now();
    const vw = video.videoWidth, vh = video.videoHeight;
    if (!vw || !vh) continue;

    // quadro pequeno, só para achar os quadrados pretos. Se o cartão não aparece,
    // a cada 3 exames tenta um quadro maior: o cartão pode estar longe demais
    // para o quadro pequeno, e aí a orientação certa é "mais perto". Faz o mesmo
    // quando falta um quadrado: no quadro pequeno, um deles pode perder a forma
    quadro++;
    const lado = usarLonge || precisaMaior || ((semCartao || faltouQuadrado) && quadro % 3 === 0) ? LADO_LONGE : LADO_RAPIDO;
    const esc = Math.min(1, lado / Math.max(vw, vh));
    pequeno.width = Math.round(vw * esc);
    pequeno.height = Math.round(vh * esc);
    ctxP.drawImage(video, 0, 0, pequeno.width, pequeno.height);
    const achado = acharCartao(ctxP.getImageData(0, 0, pequeno.width, pequeno.height), layout, lado, buscaClara);
    // enquanto os seis quadrados não aparecem, alterna entre impressão comum e clara
    if (achado?.achados === 6) semSeis = 0;
    else if (++semSeis % 4 === 0) buscaClara = !buscaClara;
    semCartao = !achado;
    if (lado === LADO_LONGE) precisaMaior = achado?.achados === 6 && (precisaMaior || faltouQuadrado);
    faltouQuadrado = !!achado && achado.achados < 6;
    usarLonge = lado === LADO_LONGE && !!achado; // achou longe: continua no quadro maior
    const cantos = achado?.pares.map((p) => ({ nome: p.nome, x: p.x / esc, y: p.y / esc })) ?? null;
    const completo = cantos && achado.achados === 6;
    if (completo) perdidoDesde = null;
    // tamanho do cartão na imagem (fração do lado maior) e quanto é preciso
    const ladoMaior = Math.max(vw, vh);
    const tam = cantos ? (detalhe(cantos, layout) * layout.largura) / ladoMaior : 0;
    const tamBase = Math.min(0.6, Math.max(TAM_MIN, (PXMM_MIN * layout.largura) / ladoMaior));
    const tamMin = Math.min(TAM_MAX, tamBase + TAM_SOBE * falhasSeguidas);
    if (usarLonge && tam >= tamMin * 1.2) usarLonge = false; // já está perto: volta ao quadro pequeno
    diag.textContent = `vídeo ${vw}×${vh} · cartão ${Math.round(tam * 100)}% da imagem (mín. ${Math.round(tamMin * 100)}%) · ` +
      `falhas ${cont.falhas} · fotos ${cont.fotos}${camFoto ? "" : " · sem foto"}`;

    if (estado === "trocar") {
      // espera o cartão lido sair da frente (ou mudar bastante de lugar)
      const saiu = !completo || deslocamento(cantos, posLida, vw, vh) > 0.15;
      perdidos = saiu ? perdidos + 1 : 0;
      if (perdidos >= 2) { estado = "procurando"; firmes = 0; anterior = null; }
      desenhar(sobre, video, cantos, "lido");
      if (estado === "trocar") dica.textContent = "Lido! Tire este cartão e mostre o próximo.";
      voz.orientar(null);
      await esperar(INTERVALO_MS - (performance.now() - t0));
      continue;
    }

    if (!completo) {
      firmes = 0; anterior = null;
      // só esquece as falhas se o cartão sumiu por um tempo (trocou de cartão),
      // não numa piscada enquanto a pessoa aproxima o celular
      perdidoDesde ??= performance.now();
      if (performance.now() - perdidoDesde > 1500) falhasSeguidas = 0;
      dica.textContent = "Mostre o cartão inteiro, com os 6 quadrados pretos aparecendo.";
      voz.orientar(cantos ? "inteiro" : null); // só fala se parte do cartão está à vista
      desenhar(sobre, video, cantos, "parcial");
    } else if (tam < tamMin) {
      firmes = 0; anterior = cantos;
      dica.textContent = "Aproxime o celular do cartão.";
      voz.orientar("perto");
      desenhar(sobre, video, cantos, "longe");
    } else {
      firmes = anterior && deslocamento(cantos, anterior, vw, vh) < MOVIMENTO_MAX ? firmes + 1 : 0;
      anterior = cantos;
      desenhar(sobre, video, cantos, "firme");
      dica.textContent = "Segure firme…";
      voz.orientar("firme");
      if (firmes >= QUADROS_FIRMES) {
        dica.textContent = "Lendo…";
        await esperar(0); // deixa a tela mostrar "Lendo…"
        // depois de duas falhas com o vídeo, tenta uma foto de verdade
        let fonte = video, fw = vw, fh = vh;
        if (falhasSeguidas >= 2 && camFoto) {
          dica.textContent = "Tirando uma foto…";
          try { fonte = await tirarFoto(); fw = fonte.width; fh = fonte.height; cont.fotos++; } catch { fonte = video; }
        }
        // imagem em tamanho cheio para a leitura de verdade
        const escG = Math.min(1, 2400 / Math.max(fw, fh));
        grande.width = Math.round(fw * escG);
        grande.height = Math.round(fh * escG);
        ctxG.drawImage(fonte, 0, 0, grande.width, grande.height);
        const img = ctxG.getImageData(0, 0, grande.width, grande.height);
        const tL = performance.now();
        const r = lerCartao(img, layout, { decodificarQR, layoutDoQR });
        const ms = Math.round(performance.now() - tL);
        if (!r.ok || !r.qr) {
          // sem QR Code a leitura não é confiável (imagem tremida ou cartão mal encaixado);
          // tenta de novo no próximo quadro parado, sem esperar tudo outra vez
          cont.falhas++;
          falhasSeguidas++;
          firmes = QUADROS_FIRMES - 1;
          dica.textContent = "Quase… segure o celular parado.";
        } else if (lidos.has(r.qr) && !repetidos) {
          falhasSeguidas = 0;
          estado = "trocar"; posLida = cantos; perdidos = 0;
          voz.calar(); som.aviso(); navigator.vibrate?.([60, 80, 60]);
          voz.falar("Cartão já lido");
          mostrarUltimo(ultimo, img, r, layout, { texto: "Este cartão já foi lido", classe: "aviso" });
        } else {
          falhasSeguidas = 0;
          estado = "trocar"; posLida = cantos; perdidos = 0;
          voz.calar(); som.ok(); navigator.vibrate?.(80);
          flash.classList.remove("piscar"); void flash.offsetWidth; flash.classList.add("piscar");
          const selo = await aoLer(img, r, ms);
          if (selo.naoGuardada) { som.aviso(); voz.falar("Atenção: leitura não guardada"); }
          atualizarContagem();
          mostrarUltimo(ultimo, img, r, layout, selo);
        }
      }
    }
    await esperar(INTERVALO_MS - (performance.now() - t0));
  }
}

/** Mostra, embaixo da câmera, o recorte do nome do último cartão lido. */
function mostrarUltimo(caixa, img, r, layout, selo) {
  const rn = layout.regiaoNome;
  const nome = recortar(img, r.H, rn.u, rn.v, rn.largura, rn.altura * 0.75, 3);
  const cv = caixa.querySelector("canvas");
  cv.width = nome.width; cv.height = nome.height;
  cv.getContext("2d").putImageData(new ImageData(nome.data, nome.width, nome.height), 0, 0);
  const span = caixa.querySelector("span");
  span.textContent = selo.texto;
  span.className = `selo ${selo.classe}`;
  caixa.hidden = false;
}

/** Desenha os quadrados achados por cima do vídeo. */
function desenhar(cv, video, cantos, situacao) {
  const W = cv.clientWidth, H = cv.clientHeight;
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const ctx = cv.getContext("2d");
  ctx.clearRect(0, 0, W, H);
  if (!cantos) return;
  // o vídeo aparece inteiro e centralizado (object-fit: contain)
  const e = Math.min(W / video.videoWidth, H / video.videoHeight);
  const ox = (W - video.videoWidth * e) / 2, oy = (H - video.videoHeight * e) / 2;
  const cor = { lido: "#1f9d48", firme: "#2f8bff", longe: "#e08a00", parcial: "#e08a00" }[situacao];
  const ordem = ["sup_esq", "sup_dir", "inf_dir", "inf_esq"];
  const q = ordem.map((n) => cantos.find((c) => c.nome === n)).filter(Boolean);
  ctx.lineWidth = 4;
  ctx.strokeStyle = cor;
  if (q.length === 4) {
    ctx.beginPath();
    q.forEach((c, i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, ox + c.x * e, oy + c.y * e));
    ctx.closePath();
    ctx.stroke();
  }
  ctx.fillStyle = cor;
  for (const c of cantos) {
    ctx.beginPath();
    ctx.arc(ox + c.x * e, oy + c.y * e, 9, 0, 2 * Math.PI);
    ctx.fill();
  }
}

/** Detalhe da imagem: quantos pixels do vídeo cabem em 1 mm do cartão (pelos lados de cima e de baixo). */
function detalhe(cantos, layout) {
  const p = (n) => cantos.find((c) => c.nome === n);
  const lados = [["sup_esq", "sup_dir"], ["inf_esq", "inf_dir"]].map(([a, b]) => Math.hypot(p(a).x - p(b).x, p(a).y - p(b).y));
  return Math.min(...lados) / layout.largura;
}

/** Quanto o cartão se mexeu entre dois quadros (maior deslocamento de um quadrado, em fração da diagonal). */
function deslocamento(a, b, vw, vh) {
  if (!a || !b) return Infinity;
  const diag = Math.hypot(vw, vh);
  let m = 0;
  for (const p of a) {
    const q = b.find((x) => x.nome === p.nome);
    if (!q) return Infinity;
    m = Math.max(m, Math.hypot(p.x - q.x, p.y - q.y) / diag);
  }
  return m;
}

function proximoQuadro(video) {
  return new Promise((ok) => (video.requestVideoFrameCallback ? video.requestVideoFrameCallback(() => ok()) : requestAnimationFrame(() => ok())));
}
const esperar = (ms) => new Promise((ok) => setTimeout(ok, Math.max(0, ms)));

/**
 * Orientações faladas, para quem está segurando o celular sem ver a tela.
 * Cada orientação só é falada depois que a situação dura um pouco (para não
 * falar à toa enquanto a mão se acomoda) e não se repete antes de alguns segundos.
 * A escolha "Voz: sim/não" fica guardada no aparelho.
 */
function criarVoz() {
  const fala = window.speechSynthesis;
  const frases = { inteiro: "Mostre o cartão inteiro", perto: "Mais perto", firme: "Segure firme" };
  let ligada = fala ? localStorage.getItem("leitor.voz") !== "nao" : false;
  let atual = null, desde = 0, ultima = null, quando = 0;
  let vozPt = null;
  const escolherVoz = () => {
    const vozes = fala?.getVoices() ?? [];
    vozPt = vozes.find((v) => v.lang === "pt-BR") || vozes.find((v) => v.lang?.startsWith("pt")) || null;
  };
  if (fala) {
    escolherVoz();
    fala.addEventListener?.("voiceschanged", escolherVoz);
    // alguns celulares só liberam a fala depois de um toque: uma fala vazia "destrava"
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    fala.speak(u);
  }
  const falar = (texto) => {
    if (!ligada || !fala) return;
    fala.cancel();
    const u = new SpeechSynthesisUtterance(texto);
    u.lang = "pt-BR";
    if (vozPt) u.voice = vozPt;
    u.rate = 1.1;
    fala.speak(u);
  };
  return {
    get ligada() { return ligada; },
    alternar() {
      ligada = fala ? !ligada : false;
      localStorage.setItem("leitor.voz", ligada ? "sim" : "nao");
      if (!ligada) fala?.cancel();
    },
    falar,
    calar() { fala?.cancel(); atual = null; },
    orientar(chave) {
      const agora = performance.now();
      if (chave !== atual) { atual = chave; desde = agora; return; }
      if (!chave || agora - desde < 800) return;
      if (chave === ultima && agora - quando < 5000) return;
      ultima = chave; quando = agora;
      falar(frases[chave]);
    },
  };
}

/** Bipes curtos: um agudo para cartão lido, dois graves para cartão repetido. */
function criarSom() {
  let ctx = null;
  try { ctx = new AudioContext(); } catch { /* sem som */ }
  const bipe = (freq, inicio, dur) => {
    if (!ctx) return;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, ctx.currentTime + inicio);
    g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + inicio + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + inicio + dur);
    o.connect(g).connect(ctx.destination);
    o.start(ctx.currentTime + inicio);
    o.stop(ctx.currentTime + inicio + dur + 0.02);
  };
  return { ok: () => bipe(1320, 0, 0.12), aviso: () => { bipe(440, 0, 0.1); bipe(440, 0.16, 0.1); } };
}

/**
 * Câmera de mentira para testar no PC: mostra cada foto escolhida por alguns
 * segundos, com um pequeno tremor no começo e uma tela vazia entre uma e outra
 * (como quem troca o cartão).
 */
async function cameraDeMentira(arquivos) {
  const fotos = [];
  for (const a of arquivos) fotos.push(await createImageBitmap(a));
  const cv = document.createElement("canvas");
  cv.width = 1280; cv.height = 960;
  const ctx = cv.getContext("2d");
  const inicio = performance.now();
  const ciclo = 3200, vazio = 700;
  let ligado = true;
  const pintar = () => {
    if (!ligado) return;
    const t = performance.now() - inicio;
    const i = Math.floor(t / ciclo) % fotos.length;
    const dentro = t % ciclo;
    ctx.fillStyle = "#555";
    ctx.fillRect(0, 0, cv.width, cv.height);
    if (dentro > vazio) {
      const f = fotos[i];
      const e = Math.min(cv.width / f.width, cv.height / f.height);
      const tremor = dentro < vazio + 600 ? 12 * Math.sin(dentro / 40) : 0;
      ctx.drawImage(f, (cv.width - f.width * e) / 2 + tremor, (cv.height - f.height * e) / 2, f.width * e, f.height * e);
    }
    requestAnimationFrame(pintar);
  };
  pintar();
  return { stream: cv.captureStream(30), parar: () => { ligado = false; } };
}
