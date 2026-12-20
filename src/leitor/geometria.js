// Contas de geometria do leitor: a "homografia" é a fórmula que leva um ponto
// do cartão (em milímetros) para o ponto correspondente na foto (em pixels),
// já levando em conta a inclinação e a perspectiva da foto.

/** Resolve o sistema A x = b (n x n) por eliminação de Gauss com pivô. */
function resolver(A, b) {
  const n = b.length;
  const M = A.map((linha, i) => [...linha, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(M[i][c]) > Math.abs(M[p][c])) p = i;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let i = c + 1; i < n; i++) {
      const f = M[i][c] / M[c][c];
      for (let j = c; j <= n; j++) M[i][j] -= f * M[c][j];
    }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = M[i][n];
    for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j];
    x[i] = s / M[i][i];
  }
  return x;
}

/**
 * Calcula a homografia a partir de pares { u, v } (mm) -> { x, y } (pixels).
 * Com 4 pares a fórmula passa exatamente pelos pontos; com mais, usa mínimos quadrados.
 * Devolve uma função (u, v) => [x, y], ou null se os pontos forem degenerados.
 */
export function homografia(pares) {
  // normalização para as contas ficarem estáveis
  const su = 100;
  let sx = 1;
  for (const p of pares) sx = Math.max(sx, Math.abs(p.x), Math.abs(p.y));
  const AtA = Array.from({ length: 8 }, () => new Array(8).fill(0));
  const Atb = new Array(8).fill(0);
  const somar = (linha, alvo) => {
    for (let i = 0; i < 8; i++) {
      Atb[i] += linha[i] * alvo;
      for (let j = 0; j < 8; j++) AtA[i][j] += linha[i] * linha[j];
    }
  };
  for (const p of pares) {
    const u = p.u / su;
    const v = p.v / su;
    const x = p.x / sx;
    const y = p.y / sx;
    somar([u, v, 1, 0, 0, 0, -u * x, -v * x], x);
    somar([0, 0, 0, u, v, 1, -u * y, -v * y], y);
  }
  const h = resolver(AtA, Atb);
  if (!h) return null;
  const f = (U, V) => {
    const u = U / su;
    const v = V / su;
    const w = h[6] * u + h[7] * v + 1;
    return [((h[0] * u + h[1] * v + h[2]) / w) * sx, ((h[3] * u + h[4] * v + h[5]) / w) * sx];
  };
  f.coeficientes = h;
  return f;
}
