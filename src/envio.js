// O arquivo que leva as leituras do celular ao computador: um texto em JSON com o que o
// leitor decidiu e as imagens dos cartões, para as dúvidas serem revisadas na tela
// grande. Só regras, sem tela: funciona igual no navegador e no Node.
//
// As imagens (cartao e nome, JPEG) viajam em base64; web/enviar.js faz a conversão.

const FORMATO = "leituras-de-cartoes";

/** leituras já com as imagens em base64. O id fica de fora: é de cada aparelho. */
export const montarEnvio = (leituras) =>
  JSON.stringify({ formato: FORMATO, versao: 1, leituras: leituras.map(({ id, ...l }) => l) });

const texto = (x) => typeof x === "string";
const numero = (x) => typeof x === "number" && Number.isFinite(x);
const objeto = (x) => typeof x === "object" && x !== null && !Array.isArray(x);
const base64 = (x) => texto(x) && x.length > 0 && /^[A-Za-z0-9+/]+=*$/.test(x);

function valida(l) {
  return objeto(l) && texto(l.quando) && !Number.isNaN(Date.parse(l.quando)) && (l.qr === null || texto(l.qr))
    && texto(l.origem) && texto(l.versao) && numero(l.ms) && numero(l.pxmm) && numero(l.margem)
    && objeto(l.respostas) && Object.values(l.respostas).every(texto)
    && Array.isArray(l.avisos) && l.avisos.every((a) => objeto(a) && texto(a.motivo))
    && Array.isArray(l.bolinhas) && l.bolinhas.every((b) => objeto(b) && [b.u, b.v, b.du, b.dv].every(numero))
    && (l.revisao === undefined || (objeto(l.revisao) && Object.values(l.revisao).every((d) => objeto(d) && texto(d.valor))))
    && base64(l.cartao) && base64(l.nome);
}

/** Lê o arquivo. Devolve { leituras } ou { erro }: com uma leitura estragada, nada entra pela metade. */
export function lerEnvio(conteudo) {
  let d;
  try { d = JSON.parse(conteudo.replace(/^\uFEFF/, "")); } catch { d = null; }
  if (!objeto(d) || d.formato !== FORMATO || !Array.isArray(d.leituras)) {
    return { erro: "Este arquivo não é o das leituras, ou chegou incompleto. No celular, toque em \"Enviar ao computador\", na tela \"Ler cartões\", e baixe o arquivo de novo." };
  }
  if (d.versao !== 1) return { erro: "Este arquivo veio de uma versão mais nova da página. Recarregue esta página e abra de novo." };
  const ruins = d.leituras.filter((l) => !valida(l)).length;
  if (ruins) return { erro: `${ruins} de ${d.leituras.length} leituras deste arquivo estão estragadas. Nada foi guardado: envie de novo pelo celular.` };
  return { leituras: d.leituras };
}

/** A mesma leitura em dois aparelhos: o momento em que foi feita e o cartão. */
const chave = (l) => `${l.quando}|${l.qr ?? ""}`;

/**
 * Separa o que chegou: novas são as que este aparelho não tem; revisoes são as que ele
 * tem sem nenhuma decisão e que chegaram revisadas. Uma revisão feita aqui nunca é trocada.
 */
export function separarChegada(daqui, chegaram) {
  const tem = new Map(daqui.map((l) => [chave(l), l]));
  const novas = [], revisoes = [];
  for (const l of chegaram) {
    const minha = tem.get(chave(l));
    if (!minha) { novas.push(l); tem.set(chave(l), l); }
    else if (!minha.revisao && l.revisao) revisoes.push({ leitura: minha, revisao: l.revisao });
  }
  return { novas, revisoes };
}

/** A posição de uma leitura na lista em ordem de leitura: vale a última de cada cartão, venha de onde vier. */
export const posicaoPorHora = (leituras, l) => leituras.findLastIndex((x) => Date.parse(x.quando) <= Date.parse(l.quando)) + 1;
