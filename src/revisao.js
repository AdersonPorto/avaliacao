// Revisão das dúvidas: o professor confirma ou corrige as marcas que o leitor leu
// com aviso. O que o leitor leu nunca é apagado: a decisão fica ao lado, em
//   leitura.revisao = { "15": { valor: "B", quando: "2026-12-28T..." }, "versao": {...} }
// Só regras, sem tela: funciona igual no navegador e no Node.

/** Numa resposta decidida na revisão: há mais de uma marca (não vale ponto). */
export const VARIAS = "*";

/**
 * As dúvidas de uma leitura, na ordem do cartão: [{ questao, motivo, lido, decisao }].
 * São as marcas com aviso e o tipo de prova em branco ou duplo, que impede a nota.
 * "decisao" é null enquanto o professor não decide.
 */
export function duvidasDe(leitura) {
  const motivos = new Map(leitura.avisos.map((a) => [String(a.questao), a.motivo]));
  if (!motivos.has("versao") && leitura.versao?.length !== 1) motivos.set("versao", leitura.versao ? "mais de uma marca" : "em branco");
  const ordem = (q) => (q === "versao" ? 0 : Number(q));
  return [...motivos].sort(([a], [b]) => ordem(a) - ordem(b)).map(([questao, motivo]) => ({
    questao, motivo,
    lido: (questao === "versao" ? leitura.versao : leitura.respostas[questao]) ?? "",
    decisao: leitura.revisao?.[questao]?.valor ?? null,
  }));
}

/** As dúvidas que o professor ainda não decidiu. */
export const pendentesDe = (leitura) => duvidasDe(leitura).filter((d) => d.decisao === null);

/** O que vale para a nota: o que o leitor leu, com as decisões do professor por cima. */
export function valoresFinais(leitura) {
  const { versao: v, ...questoes } = leitura.revisao ?? {};
  const respostas = { ...leitura.respostas };
  for (const [q, d] of Object.entries(questoes)) respostas[q] = d.valor;
  return { versao: v ? v.valor : leitura.versao, respostas };
}

/** Só a última leitura de cada cartão vale. Sem QR Code não se sabe de quem é o cartão: fica de fora. */
export const leiturasQueValem = (leituras) => [...new Map(leituras.filter((l) => l.qr).map((l) => [l.qr, l])).values()];

/** Os três dígitos lidos numa questão do tipo B: "" se a coluna está vazia, VARIAS se tem mais de uma marca. */
export function colunasDe(resposta) {
  if (!resposta) return ["", "", ""];
  const colunas = resposta.includes("|") ? resposta.split("|") : [...resposta];
  return colunas.map((c) => (c === "_" ? "" : c.length > 1 ? VARIAS : c));
}

/** O contrário de colunasDe: ["1", "", "7"] → "1_7". Tudo vazio é uma questão em branco. */
export const juntarColunas = (colunas) => (colunas.every((c) => !c) ? "" : colunas.map((c) => c || "_").join(""));

/** Uma resposta como se fala: "B", "em branco", "A e B", "0?7 (dezena vazia)". */
export function porExtenso(resposta, numero = false) {
  if (!resposta) return "em branco";
  if (!numero) return resposta === VARIAS ? "mais de uma marca" : [...resposta].join(" e ");
  const colunas = colunasDe(resposta);
  const nomes = ["centena", "dezena", "unidade"];
  const obs = colunas.flatMap((c, i) => (c === "" ? [`${nomes[i]} vazia`] : c === VARIAS ? [`${nomes[i]} com mais de uma marca`] : []));
  return colunas.map((c) => (c === "" || c === VARIAS ? "?" : c)).join("") + (obs.length ? ` (${obs.join(", ")})` : "");
}
