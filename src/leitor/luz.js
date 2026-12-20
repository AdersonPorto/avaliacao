// Correção de luz: tira sombras e diferenças de iluminação de uma imagem em
// tons de cinza, deixando o papel com brilho 1 em toda parte.
//
// O brilho do papel em cada ponto é estimado com um "fechamento": o máximo numa
// vizinhança (apaga a tinta, que forma manchas menores que a vizinhança) seguido
// do mínimo na mesma vizinhança (põe a borda de uma sombra de volta no lugar,
// sem espalhar a luz para dentro dela). Depois, uma leve suavização.

/** Divide a imagem pelo brilho do papel estimado. r: raio da vizinhança, em pixels; rSuave 0 = sem suavizar. */
export function normalizarLuz(g, w, h, r, rSuave = Math.max(1, Math.round(r / 3))) {
  const papel = estimarPapel(g, w, h, r, rSuave);
  const n = new Float32Array(w * h);
  for (let k = 0; k < w * h; k++) n[k] = g[k] / Math.max(1, papel[k]);
  return n;
}

/** Brilho do papel em cada ponto (sem a tinta), pelo fechamento descrito acima. */
export function estimarPapel(g, w, h, r, rSuave = Math.max(1, Math.round(r / 3))) {
  let papel = filtrar(g, w, h, r, true);
  papel = filtrar(papel, w, h, r, false);
  if (rSuave > 0) papel = suavizar(papel, w, h, rSuave);
  return papel;
}

/** Máximo (maior=true) ou mínimo numa janela quadrada de raio r, em duas passadas. */
export function filtrar(g, w, h, r, maior) {
  const t = new Float32Array(w * h);
  const o = new Float32Array(w * h);
  const m = Math.max(w, h);
  const buf = { linha: new Float32Array(m), saida: new Float32Array(m), pad: new Float32Array(m + 2 * r), esq: new Float32Array(m + 2 * r), dir: new Float32Array(m + 2 * r) };
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) buf.linha[i] = g[j * w + i];
    janela(buf, w, r, maior);
    for (let i = 0; i < w; i++) t[j * w + i] = buf.saida[i];
  }
  for (let i = 0; i < w; i++) {
    for (let j = 0; j < h; j++) buf.linha[j] = t[j * w + i];
    janela(buf, h, r, maior);
    for (let j = 0; j < h; j++) o[j * w + i] = buf.saida[j];
  }
  return o;
}

/**
 * Máximo/mínimo numa janela deslizante de largura 2r+1, numa linha de n valores,
 * com poucas comparações por ponto (método de van Herk e Gil-Werman: blocos com
 * acumulados para a esquerda e para a direita).
 */
function janela({ linha: a, saida: out, pad, esq, dir }, n, r, maior) {
  const k = 2 * r + 1;
  const neutro = maior ? -Infinity : Infinity;
  const tam = n + 2 * r;
  for (let i = 0; i < tam; i++) {
    const j = i - r;
    pad[i] = j < 0 || j >= n ? neutro : a[j];
  }
  if (maior) {
    for (let i = 0; i < tam; i++) esq[i] = i % k === 0 || esq[i - 1] < pad[i] ? pad[i] : esq[i - 1];
    for (let i = tam - 1; i >= 0; i--) dir[i] = i === tam - 1 || (i + 1) % k === 0 || dir[i + 1] < pad[i] ? pad[i] : dir[i + 1];
    for (let i = 0; i < n; i++) out[i] = dir[i] > esq[i + k - 1] ? dir[i] : esq[i + k - 1];
  } else {
    for (let i = 0; i < tam; i++) esq[i] = i % k === 0 || esq[i - 1] > pad[i] ? pad[i] : esq[i - 1];
    for (let i = tam - 1; i >= 0; i--) dir[i] = i === tam - 1 || (i + 1) % k === 0 || dir[i + 1] > pad[i] ? pad[i] : dir[i + 1];
    for (let i = 0; i < n; i++) out[i] = dir[i] < esq[i + k - 1] ? dir[i] : esq[i + k - 1];
  }
}

/** Média numa janela quadrada de raio r (imagem integral). */
export function suavizar(g, w, h, r) {
  const I = new Float64Array((w + 1) * (h + 1));
  for (let j = 0; j < h; j++) {
    let s = 0;
    for (let i = 0; i < w; i++) {
      s += g[j * w + i];
      I[(j + 1) * (w + 1) + i + 1] = I[j * (w + 1) + i + 1] + s;
    }
  }
  const o = new Float32Array(w * h);
  for (let j = 0; j < h; j++) {
    const ja = Math.max(0, j - r), jb = Math.min(h, j + r + 1);
    for (let i = 0; i < w; i++) {
      const ia = Math.max(0, i - r), ib = Math.min(w, i + r + 1);
      o[j * w + i] = (I[jb * (w + 1) + ib] - I[ja * (w + 1) + ib] - I[jb * (w + 1) + ia] + I[ja * (w + 1) + ia]) / ((jb - ja) * (ib - ia));
    }
  }
  return o;
}
