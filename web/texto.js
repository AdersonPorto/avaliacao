/** Deixa um texto seguro para entrar no HTML da página. */
export const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/** Número como se escreve aqui: 3,5 → "3,50". */
export const comVirgula = (n, casas = 2) => n.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });

/** "3,5" ou "3.5" → 3.5; texto que não é número positivo → null. */
export function lerNumero(texto) {
  const t = texto.trim().replace(",", ".");
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}
