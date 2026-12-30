/** Deixa um texto seguro para entrar no HTML da página. */
export const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/** Número como se escreve aqui: 3,5 → "3,50". */
export const comVirgula = (n, casas = 2) => n.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });

/** "3,5" ou "3.5" → 3.5; texto que não é número positivo → null. */
export function lerNumero(texto) {
  const t = texto.trim().replace(",", ".");
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}

/**
 * Os campos "Prova" e "Turma". "escolha" = { prova, turma } é corrigida se algo foi
 * apagado e mudada pelo toque; aoMudar redesenha a tela. Sem prova ou turma, devolve null.
 */
export function criarEscolha({ provas, turmas }, escolha, aoMudar) {
  if (!provas.length || !turmas.length) return null;
  if (!provas.includes(escolha.prova)) escolha.prova = provas[0];
  if (!turmas.includes(escolha.turma)) escolha.turma = turmas[0];
  const el = document.createElement("div");
  el.className = "campos";
  for (const [rotulo, chave, lista] of [["Prova", "prova", provas], ["Turma", "turma", turmas]]) {
    const campo = document.createElement("label");
    campo.innerHTML = `${rotulo}<select>${lista.map((x, i) => `<option value="${i}"${x === escolha[chave] ? " selected" : ""}>${esc(x.nome || "sem nome")}</option>`).join("")}</select>`;
    campo.firstElementChild.addEventListener("change", (e) => { escolha[chave] = lista[e.target.value]; aoMudar(); });
    el.append(campo);
  }
  return el;
}

/** Nome de arquivo sem acentos nem símbolos: com eles, o navegador pode trocar o nome por "download". */
const nomeSimples = (nome) => nome.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w.-]+/g, "_");

/**
 * Abre a lista de aplicativos do celular para o professor escolher por onde mandar o arquivo.
 * Onde isso não existe, baixa. Devolve "enviado", "cancelado" ou "baixado".
 */
export async function compartilhar(nome, texto, tipo = "text/csv") {
  const arquivo = new File([texto], nomeSimples(nome), { type: tipo });
  if (navigator.canShare?.({ files: [arquivo] })) {
    try { await navigator.share({ files: [arquivo] }); return "enviado"; } catch (e) { if (e.name === "AbortError") return "cancelado"; }
  }
  baixar(nome, texto, tipo);
  return "baixado";
}

/** Baixa um texto (ou o conteúdo de um PDF) como arquivo. Ele é feito no próprio aparelho: nada é enviado. */
export function baixar(nome, texto, tipo = "text/csv") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([texto], { type: typeof texto === "string" ? `${tipo};charset=utf-8` : tipo }));
  a.download = nomeSimples(nome);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
