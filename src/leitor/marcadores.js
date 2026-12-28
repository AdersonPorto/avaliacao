// Procura na foto os quadrados pretos de alinhamento do cartão.
//
// Ideia: reduzir a foto, achar as manchas escuras cercadas de claro e ficar só
// com as que têm forma de quadrado. Depois, testar combinações de manchas até
// achar seis que se encaixam no desenho do cartão (quatro cantos e dois meios).

import { homografia } from "./geometria.js";
import { normalizarLuz } from "./luz.js";

/** Converte a foto para tons de cinza, reduzida para no máximo `lado` pixels. */
export function cinzaReduzido(img, lado = 1000) {
  const escala = Math.min(1, lado / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * escala));
  const h = Math.max(1, Math.round(img.height * escala));
  const g = new Float32Array(w * h);
  const passo = 1 / escala;
  const d = img.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // média de alguns pixels da área original (evita serrilhado)
      let s = 0;
      let n = 0;
      const x0 = Math.floor(x * passo);
      const y0 = Math.floor(y * passo);
      const x1 = Math.min(img.width, Math.floor((x + 1) * passo));
      const y1 = Math.min(img.height, Math.floor((y + 1) * passo));
      const sal = Math.max(1, Math.floor((x1 - x0) / 3));
      for (let yy = y0; yy < Math.max(y1, y0 + 1); yy += sal) {
        for (let xx = x0; xx < Math.max(x1, x0 + 1); xx += sal) {
          const i = (yy * img.width + xx) * 4;
          s += (d[i] + d[i + 1]) / 2;
          n++;
        }
      }
      g[y * w + x] = s / n;
    }
  }
  return { g, w, h, escala };
}

/** Média local (janela quadrada de raio r) usando imagem integral. */
function mediaLocal(g, w, h, r) {
  const I = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let x = 0; x < w; x++) {
      s += g[y * w + x];
      I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + s;
    }
  }
  const m = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const ya = Math.max(0, y - r);
    const yb = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const xa = Math.max(0, x - r);
      const xb = Math.min(w, x + r + 1);
      const soma = I[yb * (w + 1) + xb] - I[ya * (w + 1) + xb] - I[yb * (w + 1) + xa] + I[ya * (w + 1) + xa];
      m[y * w + x] = soma / ((yb - ya) * (xb - xa));
    }
  }
  return m;
}

// Quanto a mancha precisa ser mais escura que o papel. Numa cópia muito clara os
// quadrados saem cinza, e só com os limites de "clara" eles aparecem.
const CONTRASTE = {
  normal: { escuro: 0.72, anel: 1.4 },
  clara: { escuro: 0.88, anel: 1.13 },
};

/** Lista as manchas escuras com forma de quadrado (candidatas a marcador). clara: procura também quadrados cinza. */
export function candidatosMarcador(red, { areaMin = 40, clara = false } = {}) {
  const limite = clara ? CONTRASTE.clara : CONTRASTE.normal;
  const { w, h } = red;
  const r = Math.max(8, Math.round(Math.max(w, h) / 25));
  // brilho relativo ao papel do lugar (tira sombras); escuro = bem abaixo do papel
  const g = normalizarLuz(red.g, w, h, r, 0);
  const escuro = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) escuro[i] = g[i] < limite.escuro ? 1 : 0;

  const visto = new Uint8Array(w * h);
  const pilha = new Int32Array(w * h);
  const pix = new Int32Array(w * h);
  const areaMax = (w * h) / 200;
  const candidatos = [];
  for (let inicio = 0; inicio < w * h; inicio++) {
    if (!escuro[inicio] || visto[inicio]) continue;
    // percorre a mancha inteira
    let topo = 0;
    let n = 0;
    pilha[topo++] = inicio;
    visto[inicio] = 1;
    let toca = false;
    while (topo) {
      const p = pilha[--topo];
      pix[n++] = p;
      const x = p % w;
      const y = (p - x) / w;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) toca = true;
      if (x > 0 && escuro[p - 1] && !visto[p - 1]) { visto[p - 1] = 1; pilha[topo++] = p - 1; }
      if (x < w - 1 && escuro[p + 1] && !visto[p + 1]) { visto[p + 1] = 1; pilha[topo++] = p + 1; }
      if (y > 0 && escuro[p - w] && !visto[p - w]) { visto[p - w] = 1; pilha[topo++] = p - w; }
      if (y < h - 1 && escuro[p + w] && !visto[p + w]) { visto[p + w] = 1; pilha[topo++] = p + w; }
    }
    if (toca || n < areaMin || n > areaMax) continue;
    let sx = 0, sy = 0, sg = 0;
    for (let k = 0; k < n; k++) {
      const x = pix[k] % w;
      const y = (pix[k] - x) / w;
      sx += x; sy += y; sg += g[pix[k]];
    }
    const cx = sx / n;
    const cy = sy / n;
    let xx = 0, yy = 0, xy = 0, dmax = 0;
    for (let k = 0; k < n; k++) {
      const x = (pix[k] % w) - cx;
      const y = Math.floor(pix[k] / w) - cy;
      xx += x * x; yy += y * y; xy += x * y;
      dmax = Math.max(dmax, x * x + y * y);
    }
    xx /= n; yy /= n; xy /= n;
    const t = (xx + yy) / 2;
    const dlt = Math.sqrt(((xx - yy) / 2) ** 2 + xy * xy);
    const l1 = t + dlt;
    const l2 = t - dlt;
    const alongamento = l2 / l1; // 1 = redondo ou quadrado
    const pontas = dmax / n; // quadrado ~0,5; disco ~0,32
    if (alongamento < 0.35 || pontas < 0.4 || pontas > 0.85) continue;
    // a mancha precisa estar sobre papel claro: anel em volta bem mais claro
    const lado = Math.sqrt(n);
    const r1 = 0.95 * lado;
    const r2 = 1.45 * lado;
    let sa = 0, na = 0, escAnel = 0;
    const xa = Math.max(0, Math.floor(cx - r2));
    const xb = Math.min(w - 1, Math.ceil(cx + r2));
    const ya = Math.max(0, Math.floor(cy - r2));
    const yb = Math.min(h - 1, Math.ceil(cy + r2));
    for (let y = ya; y <= yb; y++) {
      for (let x = xa; x <= xb; x++) {
        const d2 = (x - cx) ** 2 + (y - cy) ** 2;
        if (d2 < r1 * r1 || d2 > r2 * r2) continue;
        sa += g[y * w + x];
        na++;
        if (escuro[y * w + x]) escAnel++;
      }
    }
    if (!na) continue;
    const contraste = sa / na / (sg / n);
    if (contraste < limite.anel || escAnel / na > 0.2) continue;
    candidatos.push({ x: cx, y: cy, area: n, contraste, pontas, alongamento });
  }
  // maiores primeiro: os quadrados (6 mm) são bem maiores que as bolinhas pintadas (4,2 mm)
  candidatos.sort((a, b) => b.area * Math.min(b.contraste, 2.5) - a.area * Math.min(a.contraste, 2.5));
  return candidatos;
}

/**
 * Escolhe, entre os candidatos, os que formam o cartão.
 * Devolve { pares: [{nome,u,v,x,y}], H } nas coordenadas da imagem reduzida,
 * com duas hipóteses de orientação (0° e 180°), ou null.
 */
export function encaixarMarcadores(candidatos, layout) {
  const C = candidatos.slice(0, 22);
  const W = layout.largura;
  const Hh = layout.altura;
  const cantos = [
    { nome: "sup_esq", u: 0, v: 0 },
    { nome: "sup_dir", u: W, v: 0 },
    { nome: "inf_dir", u: W, v: Hh },
    { nome: "inf_esq", u: 0, v: Hh },
  ];
  const meios = [
    { nome: "meio_esq", u: 0, v: Hh / 2 },
    { nome: "meio_dir", u: W, v: Hh / 2 },
  ];
  let melhor = null;
  const n = C.length;
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++)
      for (let c = b + 1; c < n; c++)
        for (let d = c + 1; d < n; d++) {
          const q = [C[a], C[b], C[c], C[d]];
          // tamanhos parecidos
          const areas = q.map((p) => p.area);
          if (Math.max(...areas) > 4 * Math.min(...areas)) continue;
          const cx = (q[0].x + q[1].x + q[2].x + q[3].x) / 4;
          const cy = (q[0].y + q[1].y + q[2].y + q[3].y) / 4;
          q.sort((p1, p2) => Math.atan2(p1.y - cy, p1.x - cx) - Math.atan2(p2.y - cy, p2.x - cx));
          if (!convexo(q)) continue;
          for (let k = 0; k < 4; k++) {
            const pares = cantos.map((m, i) => ({ ...m, x: q[(i + k) % 4].x, y: q[(i + k) % 4].y, c: q[(i + k) % 4] }));
            const H = homografia(pares);
            if (!H) continue;
            const ladoMedio = Math.sqrt(areas.reduce((s, x) => s + x, 0) / 4);
            let achados = 0;
            let erro = 0;
            const extras = [];
            for (const m of meios) {
              const [px, py] = H(m.u, m.v);
              let perto = null;
              let dist = Infinity;
              for (const p of C) {
                if (q.includes(p)) continue;
                const dd = Math.hypot(p.x - px, p.y - py);
                if (dd < dist) { dist = dd; perto = p; }
              }
              if (perto && dist < 0.6 * ladoMedio) {
                achados++;
                erro += dist / ladoMedio;
                extras.push({ ...m, x: perto.x, y: perto.y, c: perto });
              }
            }
            if (!achados) continue;
            // conferência de tamanho: cada mancha deve ter a área que um quadrado
            // de 6 mm teria naquele ponto da foto (bolinha pintada é bem menor)
            const s = layout.tamanhoMarcador / 2;
            let tamanhoOk = true;
            for (const p of [...pares, ...extras]) {
              const c1 = H(p.u - s, p.v - s), c2 = H(p.u + s, p.v - s);
              const c3 = H(p.u + s, p.v + s), c4 = H(p.u - s, p.v + s);
              const esperada = Math.abs(
                (c1[0] * c2[1] - c2[0] * c1[1]) + (c2[0] * c3[1] - c3[0] * c2[1]) +
                (c3[0] * c4[1] - c4[0] * c3[1]) + (c4[0] * c1[1] - c1[0] * c4[1])) / 2;
              const razao = p.c.area / esperada;
              if (razao < 0.55 || razao > 1.6) { tamanhoOk = false; break; }
            }
            if (!tamanhoOk) continue;
            // nota: mais marcadores achados, menor erro e quadrados de tamanhos
            // parecidos é melhor. O tamanho evita trocar um quadrado por uma bolinha
            // pintada, que com o cartão "encolhido" às vezes também se encaixa.
            const todas = [...q, ...extras.map((p) => p.c)].map((p) => p.area);
            const espalho = Math.log(Math.max(...todas) / Math.min(...todas));
            const nota = achados * 10 - erro - 4 * espalho + Math.min(...q.map((p) => p.contraste)) * 0.01;
            if (!melhor || nota > melhor.nota) melhor = { nota, pares: [...pares, ...extras] };
          }
        }
  return melhor;
}

function convexo(q) {
  let sinal = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4];
    const z = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(z) < 1e-9) return false;
    if (!sinal) sinal = Math.sign(z);
    else if (Math.sign(z) !== sinal) return false;
  }
  return true;
}

/** Gira a correspondência em 180° (o cartão de cabeça para baixo tem os mesmos marcadores). */
export function girar180(pares, layout) {
  return pares.map((p) => ({ ...p, u: layout.largura - p.u, v: layout.altura - p.v }));
}

/**
 * Procura o cartão numa imagem pequena (um quadro da câmera ao vivo), sem ler as
 * bolinhas. Serve para saber, várias vezes por segundo, se o cartão inteiro está
 * à vista e parado. Devolve { pares, achados } em coordenadas da imagem dada
 * (achados = quantos dos seis quadrados apareceram), ou null.
 * clara: procura um cartão de impressão muito clara.
 */
export function acharCartao(img, layout, lado = 640, clara = false) {
  const red = cinzaReduzido(img, lado);
  // aceita manchas menores: com o cartão longe, os quadrados ficam pequenos no
  // quadro reduzido, e é justamente aí que é preciso dizer "mais perto"
  const encaixe = encaixarMarcadores(candidatosMarcador(red, { areaMin: 12, clara }), layout);
  if (!encaixe) return null;
  const pares = encaixe.pares.map((p) => ({ nome: p.nome, u: p.u, v: p.v, x: p.x / red.escala, y: p.y / red.escala }));
  return { pares, achados: pares.length };
}
