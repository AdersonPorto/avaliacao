// Leitor de cartões-resposta: recebe a foto e a planta do cartão (layout.js)
// e devolve o QR Code, o tipo de prova e as respostas marcadas, com avisos de
// leitura incerta.
//
// Funciona igual no navegador e no PC (Node): a foto entra como
// { data: RGBA, width, height } e o decodificador de QR Code é passado de fora.

import { homografia } from "./geometria.js";
import { cinzaReduzido, candidatosMarcador, encaixarMarcadores, girar180 } from "./marcadores.js";
import { normalizarLuz, estimarPapel, suavizar } from "./luz.js";
import { alinharBolinhas } from "./alinhar.js";

// Limites de decisão (ajustados com as fotos de teste de 19/12/2026).
// As notas são medidas em relação à bolinha vazia típica do mesmo cartão
// (a mediana de todas as bolinhas), para não depender da luz da foto.
export const LIMITES = {
  marcada: 0.16, // acima disso: bolinha claramente marcada
  duvida: 0.055, // entre "duvida" e "marcada": marca fraca ou em X, gera aviso
  perna: 0.5, // diagonal com traço fino em pelo menos essa fração do caminho: perna do X de rasura
  riscoNota: 0.3, // só se procura rasura em bolinha bem escura
  traco: 0.03, // parte da bolinha com tinta de caneta: abaixo disso, o destaque é só granulação da foto
  destaque: 0.03, // questão "em branco", mas uma bolinha bem mais escura que as outras: marca fraca demais (aviso)
};

// brilho dos quadrados pretos em relação ao papel
const TINTA_COMUM = 0.45; // numa impressão comum
const TINTA_CLARA = 0.6; // acima disso, é uma cópia muito clara

/** Lê uma foto. Devolve { ok, erro?, qr, versao, respostas, avisos, bolinhas, H }. */
export function lerCartao(img, layout, { decodificarQR, layoutDoQR, corrigirLuz = true } = {}) {
  const red = cinzaReduzido(img, 1000);
  let candidatos = candidatosMarcador(red);
  let encaixe = encaixarMarcadores(candidatos, layout);
  const clara = !encaixe;
  if (clara) {
    // cópia muito clara: os quadrados "pretos" saíram cinza
    candidatos = candidatosMarcador(red, { clara: true });
    encaixe = encaixarMarcadores(candidatos, layout);
  }
  if (!encaixe) {
    return { ok: false, erro: "Não encontrei os quadrados pretos do cartão.", candidatos };
  }
  // coordenadas da foto original
  const paraFoto = (pares) => pares.map((p) => ({ ...p, x: p.x / red.escala, y: p.y / red.escala }));
  let pares = paraFoto(encaixe.pares);
  let H = homografia(pares);

  // 0° ou 180°? A área do QR Code é a mais escura das duas possibilidades. Escuro é
  // o que passa do meio do caminho entre o papel e a tinta dos quadrados pretos, que
  // numa cópia clara é cinza.
  const contrastes = encaixe.pares.map((p) => p.c.contraste).sort((a, b) => a - b);
  const corteTinta = (1 + 1 / contrastes[Math.floor(contrastes.length / 2)]) / 2;
  const Hgirado = homografia(girar180(pares, layout));
  const q = layout.qr;
  const escQR = (T) => fracaoEscura(img, T, q.u, q.v, q.tamanho, q.tamanho, corteTinta);
  if (Hgirado && escQR(Hgirado) > escQR(H)) {
    pares = girar180(pares, layout);
    H = Hgirado;
  }

  // QR Code: recorta a região já endireitada e entrega ao decodificador
  let qr = null;
  if (decodificarQR) {
    // tenta alguns tamanhos e, se falhar, uma versão só em preto e branco
    // (ajuda quando a imagem está um pouco borrada ou com pouco contraste)
    tentativas: for (const pxmm of [10, 7, 14]) {
      const rec = recortar(img, H, q.u - 2, q.v - 2, q.tamanho + 4, q.tamanho + 4, pxmm);
      const versoes = [rec, pretoEBranco(rec, 0.5), luzCorrigida(rec, pxmm), pretoEBranco(rec, 0.65), pretoEBranco(rec, 0.35)];
      // a tinta da cópia clara sai em pontinhos: junta os pontos antes de separar tinta e papel
      if (clara) versoes.push(pretoEBranco(borrar(rec, Math.round(pxmm * 0.2)), 0.5));
      for (const versao of versoes) {
        const r = decodificarQR(versao.data, versao.width, versao.height);
        if (r) { qr = r; break tentativas; }
      }
    }
  }

  // o QR Code diz qual é o desenho do cartão (os quadrados pretos são iguais em todos)
  if (qr && layoutDoQR) layout = layoutDoQR(qr);

  // Bolinhas
  // brilho de cada ponto do cartão; com a correção de luz, o brilho é medido em
  // relação ao papel daquele lugar, e uma sombra (do celular, da mão) some
  const brilho = corrigirLuz ? reforcarImpressao(brilhoDoCartao(img, H, layout), layout) : (u, v) => pixel(img, H, u, v);
  // papel ondulado ou amassado: acha onde cada bolinha está de verdade
  const lugar = alinharBolinhas(brilho, layout);
  const medidas = layout.bolinhas.map((b, i) => {
    const { du, dv, incerta = false } = lugar[i];
    return { ...b, du, dv, incerta, ...medirBolinha(brilho, H, b.u + du, b.v + dv, layout.raioBolinha) };
  });
  const ordenadas = medidas.map((b) => b.nota).sort((a, b) => a - b);
  const base = ordenadas[Math.floor(ordenadas.length / 2)];
  for (const b of medidas) b.rel = b.nota - base;
  // numa foto escura e granulada, até a bolinha vazia tem pontos escuros: só conta
  // como traço de caneta o que passa bem do comum nas vazias deste cartão
  const granulacao = medidas.filter((b) => b.rel < LIMITES.destaque).map((b) => b.traco).sort((a, b) => a - b);
  const tracoMinimo = Math.max(LIMITES.traco, 1.3 * (granulacao[Math.floor(granulacao.length * 0.95)] ?? 0));
  for (const b of medidas) b.temTraco = b.traco >= tracoMinimo;
  const grupos = new Map();
  for (const b of medidas) {
    const chave = b.coluna ? `${b.questao}|${b.coluna}` : String(b.questao);
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave).push(b);
  }

  const avisos = [];
  const decidir = (lista, rotulo) => {
    const r = decidirGrupo(lista);
    if (r.aviso) avisos.push({ questao: rotulo, motivo: r.aviso });
    return r.valor;
  };

  const versao = grupos.has("versao") ? decidir(grupos.get("versao"), "versao") : null;
  const respostas = {};
  for (const linha of layout.linhas) {
    if (linha.tipo === "letras") {
      respostas[linha.questao] = decidir(grupos.get(String(linha.questao)), linha.questao);
    } else if (linha.tipo === "numero") {
      const avisosAntes = avisos.length;
      const dig = ["C", "D", "U"].map((col) => decidir(grupos.get(`${linha.questao}|${col}`), `${linha.questao} ${col}`));
      const valor = dig.map((d) => (d.length === 1 ? d : "_")).join("");
      if (dig.every((d) => d === "")) {
        respostas[linha.questao] = "";
      } else {
        respostas[linha.questao] = dig.some((d) => d.length > 1) ? dig.join("|") : valor;
        if (dig.some((d) => d === "")) avisos.push({ questao: linha.questao, motivo: "coluna numérica vazia" });
      }
      // junta avisos das colunas num só aviso da questão
      const novos = avisos.splice(avisosAntes);
      const motivos = [...new Set(novos.flatMap((a) => a.motivo.split(", ")))];
      if (motivos.length) avisos.push({ questao: linha.questao, motivo: motivos.join(", ") });
    }
  }

  return { ok: true, qr, versao, respostas, avisos, bolinhas: medidas, H, marcadores: pares };
}

/**
 * Decide a resposta de um grupo de bolinhas (uma questão, ou uma coluna do tipo B).
 * Marcação dupla devolve as letras juntas ("AB"); em branco devolve "".
 */
function decidirGrupo(lista) {
  const L = LIMITES;
  const marcadas = lista.filter((b) => b.rel >= L.marcada);
  const fracas = lista.filter((b) => b.rel >= L.duvida && b.rel < L.marcada);
  for (const b of marcadas) {
    const p = b.pernas.map((x) => x >= L.perna);
    const n = p.filter(Boolean).length;
    b.riscada = n >= 3 && b.lados <= 1;
    // um risco que atravessa a bolinha, mas sem a cara de um X: vale a marca, com aviso
    b.talvezRiscada = !b.riscada && ((p[0] && p[2]) || (p[1] && p[3]));
  }
  const riscadas = marcadas.filter((b) => b.riscada);
  const motivos = [];
  let escolhidas = marcadas;
  if (riscadas.length) {
    motivos.push("rasura");
    const limpas = marcadas.filter((b) => !riscadas.includes(b));
    escolhidas = limpas; // a bolinha riscada não vale; se sobrar só ela, fica em branco
  }
  if (lista.some((b) => b.incerta)) motivos.push("posição incerta");
  if (escolhidas.some((b) => b.talvezRiscada)) motivos.push("possível rasura");
  if (fracas.length) {
    motivos.push("marca fraca");
    if (!escolhidas.length && !riscadas.length) escolhidas = fracas.filter((b) => b.temTraco);
  }
  // Rede de segurança: nada passou dos limites, mas uma bolinha se destaca das
  // outras da mesma questão (X bem fino, foto escura ou borrada). Numa questão
  // realmente em branco as bolinhas ficam quase iguais (diferença até ~0,01).
  if (!marcadas.length && !fracas.length && lista.length > 1) {
    const ord = [...lista].sort((a, b) => b.rel - a.rel);
    if (ord[0].rel - ord[1].rel >= L.destaque) {
      motivos.push("marca fraca");
      // sem nenhum traço de caneta (foto escura e granulada), fica em branco, com o aviso
      escolhidas = ord[0].temTraco ? [ord[0]] : [];
    } else {
      // traço fino no escuro: quase não escurece a bolinha, mas deixa mais tinta que nas outras
      const t = [...lista].sort((a, b) => b.traco - a.traco);
      if (t[0].temTraco && t[0].traco >= 2 * L.traco && t[0].traco >= 2.5 * t[1].traco) {
        motivos.push("marca fraca");
        escolhidas = [t[0]];
      }
    }
  }
  return { valor: escolhidas.map((b) => b.valor).join(""), aviso: motivos.length ? motivos.join(", ") : null };
}

/** Mede o quanto uma bolinha está escurecida, comparando com o papel em volta. */
function medirBolinha(brilho, H, u0, v0, raio) {
  const dentro = [];
  const anel = [];
  const passo = 0.2;
  const rDentro = raio * 0.72;
  const rAnel1 = raio + 0.45;
  const rAnel2 = raio + 1.05;
  for (let du = -rAnel2; du <= rAnel2; du += passo) {
    for (let dv = -rAnel2; dv <= rAnel2; dv += passo) {
      const d = Math.hypot(du, dv);
      if (d <= rDentro) dentro.push(brilho(u0 + du, v0 + dv));
      else if (d >= rAnel1 && d <= rAnel2) anel.push(brilho(u0 + du, v0 + dv));
    }
  }
  anel.sort((a, b) => a - b);
  const papel = anel[Math.floor(anel.length * 0.75)] || 1;
  const media = dentro.reduce((s, x) => s + x, 0) / dentro.length;
  const nota = Math.max(0, 1 - media / papel);
  // parte da bolinha com tinta de caneta (a letra impressa é clara demais para contar)
  const traco = dentro.filter((x) => x < papel * 0.75).length / dentro.length;
  const escAnel = anel.filter((x) => x < papel * 0.6).length / anel.length;
  const { pernas, lados } = nota >= LIMITES.riscoNota ? procurarX(brilho, u0, v0, raio, papel * 0.7) : { pernas: [0, 0, 0, 0], lados: 0 };
  const [x, y] = H(u0, v0);
  return { nota, traco, anel: escAnel, pernas, lados, papel, x, y };
}

/**
 * Procura o X de rasura em volta de uma bolinha pintada. As pernas do X são
 * traços finos que se afastam da bolinha pelas quatro diagonais, com os lados
 * (direita, baixo, esquerda, cima) limpos. Pintura que passa da borda suja os
 * lados; o X da questão vizinha só alcança duas diagonais.
 * pernas: em cada diagonal, a fração do caminho com um traço fino; lados: quantos estão sujos.
 */
function procurarX(brilho, u0, v0, raio, corte) {
  // mm de tinta num arco à distância d do centro
  const tinta = (graus, meia, d) => {
    const c = (graus * Math.PI) / 180;
    let mm = 0;
    for (let a = c - meia; a <= c + meia; a += 0.1 / d) if (brilho(u0 + d * Math.cos(a), v0 + d * Math.sin(a)) < corte) mm += 0.1;
    return mm;
  };
  const fracao = (ate, teste) => {
    let sim = 0, n = 0;
    for (let d = raio + 0.5; d <= raio + ate; d += 0.2) { n++; if (teste(d)) sim++; }
    return sim / n;
  };
  const pernas = [45, 135, 225, 315].map((g) => fracao(1.71, (d) => { const t = tinta(g, 0.44, d); return t >= 0.15 && t <= 1.1; }));
  const lados = [0, 90, 180, 270].filter((g) => fracao(1.11, (d) => tinta(g, 0.3, d) >= 0.15) >= 0.5).length;
  return { pernas, lados };
}

/** Brilho (média de vermelho e verde, para a caneta azul ficar escura) no ponto do cartão (u, v). */
function pixel(img, H, u, v) {
  const [x, y] = H(u, v);
  const xi = Math.min(img.width - 1, Math.max(0, Math.round(x)));
  const yi = Math.min(img.height - 1, Math.max(0, Math.round(y)));
  const i = (yi * img.width + xi) * 4;
  return (img.data[i] + img.data[i + 1]) / 2;
}

/**
 * Cópia muito clara: a tinta toda desbotou por igual, e os seis quadrados pretos
 * mostram quanto. Escurece a imagem na mesma proporção, até os quadrados voltarem
 * ao preto de uma impressão comum. Assim os limites de decisão continuam valendo.
 */
function reforcarImpressao(brilho, layout) {
  const tintas = [];
  for (const u of [0, layout.largura]) {
    for (const v of [0, layout.altura / 2, layout.altura]) {
      for (let a = -1.5; a <= 1.5; a += 0.5) for (let b = -1.5; b <= 1.5; b += 0.5) tintas.push(brilho(u + a, v + b));
    }
  }
  const tinta = tintas.sort((a, b) => a - b)[Math.floor(tintas.length / 2)];
  if (tinta <= TINTA_CLARA || tinta >= 0.95) return brilho;
  const ganho = (1 - TINTA_COMUM) / (1 - tinta);
  return (u, v) => Math.max(0, 1 - (1 - brilho(u, v)) * ganho);
}

function fracaoEscura(img, H, u, v, lu, lv, corte) {
  const vals = [];
  for (let a = u; a <= u + lu; a += 0.5) for (let b = v; b <= v + lv; b += 0.5) vals.push(pixel(img, H, a, b));
  const claro = [...vals].sort((a, b) => a - b)[Math.floor(vals.length * 0.9)] || 1;
  return vals.filter((x) => x < claro * corte).length / vals.length;
}

/** Recorta uma região do cartão (em mm) já endireitada, como imagem RGBA. */
export function recortar(img, H, u, v, lu, lv, pxmm) {
  const width = Math.round(lu * pxmm);
  const height = Math.round(lv * pxmm);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      // interpolação bilinear: mistura os 4 pixels vizinhos (imagem mais suave
      // quando a foto tem pouca resolução, como um quadro de vídeo)
      const [x, y] = H(u + (i + 0.5) / pxmm, v + (j + 0.5) / pxmm);
      const xc = Math.min(img.width - 1.001, Math.max(0, x - 0.5));
      const yc = Math.min(img.height - 1.001, Math.max(0, y - 0.5));
      const x0 = Math.floor(xc), y0 = Math.floor(yc);
      const fx = xc - x0, fy = yc - y0;
      const a = (y0 * img.width + x0) * 4, b = a + 4, c = a + img.width * 4, d = c + 4;
      const o = (j * width + i) * 4;
      for (let k = 0; k < 3; k++) {
        data[o + k] = (img.data[a + k] * (1 - fx) + img.data[b + k] * fx) * (1 - fy) + (img.data[c + k] * (1 - fx) + img.data[d + k] * fx) * fy;
      }
      data[o + 3] = 255;
    }
  }
  return { data, width, height };
}

/** Cópia em tons de cinza, com cada ponto trocado pela média dos vizinhos até r pixels. */
function borrar(rec, r) {
  const n = rec.width * rec.height;
  const g = new Float32Array(n);
  for (let i = 0; i < n; i++) g[i] = (rec.data[4 * i] + rec.data[4 * i + 1] + rec.data[4 * i + 2]) / 3;
  const m = suavizar(g, rec.width, rec.height, r);
  const data = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    data[4 * i] = data[4 * i + 1] = data[4 * i + 2] = m[i];
    data[4 * i + 3] = 255;
  }
  return { data, width: rec.width, height: rec.height };
}

/** Cópia em preto e branco puro. O corte fica entre a tinta e o papel da própria imagem (fracao 0,5 = no meio). */
function pretoEBranco(rec, fracao) {
  const n = rec.width * rec.height;
  const g = new Float32Array(n);
  for (let i = 0; i < n; i++) g[i] = (rec.data[4 * i] + rec.data[4 * i + 1] + rec.data[4 * i + 2]) / 3;
  const ord = Float32Array.from(g).sort();
  const escuro = ord[Math.floor(n * 0.1)], claro = ord[Math.floor(n * 0.9)];
  const corte = escuro + (claro - escuro) * fracao;
  const data = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    const v = g[i] < corte ? 0 : 255;
    data[4 * i] = data[4 * i + 1] = data[4 * i + 2] = v;
    data[4 * i + 3] = 255;
  }
  return { data, width: rec.width, height: rec.height };
}

/**
 * Correção de luz. Endireita o cartão numa grade grossa (3 pontos por mm) e
 * estima o brilho do papel em cada lugar, sem a tinta (ver luz.js). O brilho de
 * um ponto passa a ser o da foto (com todo o detalhe) dividido pelo papel daquele
 * lugar: o papel fica com brilho 1 em toda parte, na luz ou na sombra.
 * Devolve uma função (u, v) em mm → brilho relativo ao papel.
 */
export function brilhoDoCartao(img, H, layout, pxmm = 3, margem = 4) {
  const w = Math.round((layout.largura + 2 * margem) * pxmm);
  const h = Math.round((layout.altura + 2 * margem) * pxmm);
  const g = new Float32Array(w * h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const [x, y] = H(-margem + (i + 0.5) / pxmm, -margem + (j + 0.5) / pxmm);
      g[j * w + i] = cinzaBilinear(img, x, y);
    }
  }
  const papel = estimarPapel(g, w, h, Math.round(3 * pxmm), Math.round(pxmm));
  return (u, v) => {
    const x = (u + margem) * pxmm - 0.5;
    const y = (v + margem) * pxmm - 0.5;
    const xi = Math.min(w - 2, Math.max(0, Math.floor(x)));
    const yi = Math.min(h - 2, Math.max(0, Math.floor(y)));
    const fx = Math.min(1, Math.max(0, x - xi)), fy = Math.min(1, Math.max(0, y - yi));
    const k = yi * w + xi;
    const p = (papel[k] * (1 - fx) + papel[k + 1] * fx) * (1 - fy) + (papel[k + w] * (1 - fx) + papel[k + w + 1] * fx) * fy;
    return pixel(img, H, u, v) / Math.max(1, p);
  };
}

/** Brilho (média de vermelho e verde) num ponto da foto, misturando os 4 pixels vizinhos. */
function cinzaBilinear(img, x, y) {
  const xc = Math.min(img.width - 1.001, Math.max(0, x - 0.5));
  const yc = Math.min(img.height - 1.001, Math.max(0, y - 0.5));
  const x0 = Math.floor(xc), y0 = Math.floor(yc);
  const fx = xc - x0, fy = yc - y0;
  const d = img.data, a = (y0 * img.width + x0) * 4, b = a + 4, c = a + img.width * 4, e = c + 4;
  const p = (i) => (d[i] + d[i + 1]) / 2;
  return (p(a) * (1 - fx) + p(b) * fx) * (1 - fy) + (p(c) * (1 - fx) + p(e) * fx) * fy;
}

/** Cópia do recorte do QR Code com a luz corrigida (para QR Code cortado por uma sombra), em preto e branco. */
function luzCorrigida(rec, pxmm) {
  const n = rec.width * rec.height;
  const g = new Float32Array(n);
  for (let i = 0; i < n; i++) g[i] = (rec.data[4 * i] + rec.data[4 * i + 1] + rec.data[4 * i + 2]) / 3;
  // vizinhança de 4 mm: maior que as manchas pretas do QR Code, menor que uma sombra
  const c = normalizarLuz(g, rec.width, rec.height, Math.round(4 * pxmm), 0);
  const data = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    const v = c[i] < 0.6 ? 0 : 255;
    data[4 * i] = data[4 * i + 1] = data[4 * i + 2] = v;
    data[4 * i + 3] = 255;
  }
  return { data, width: rec.width, height: rec.height };
}
