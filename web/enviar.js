// Leva as leituras do celular ao computador por um arquivo: o celular o entrega ao
// aplicativo que o professor escolher (Google Drive, e-mail...) e o computador o abre.
import { lerEnvio, montarEnvio } from "../src/envio.js";
import { compartilhar } from "./texto.js";

const paraBase64 = (blob) => new Promise((ok, falhou) => {
  const r = new FileReader();
  r.onload = () => ok(r.result.slice(r.result.indexOf(",") + 1));
  r.onerror = () => falhou(r.error);
  r.readAsDataURL(blob);
});
const paraBlob = (base64) => new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: "image/jpeg" });

/** Devolve "enviado", "cancelado" ou "baixado". */
export async function enviarLeituras(leituras) {
  const prontas = await Promise.all(leituras.map(async (l) => ({ ...l, cartao: await paraBase64(l.cartao), nome: await paraBase64(l.nome) })));
  const agora = new Date(), dois = (n) => String(n).padStart(2, "0");
  const nome = `leituras ${agora.getFullYear()}-${dois(agora.getMonth() + 1)}-${dois(agora.getDate())} ${dois(agora.getHours())}h${dois(agora.getMinutes())}.txt`;
  // .txt porque o navegador do celular não compartilha arquivos .json
  return compartilhar(nome, montarEnvio(prontas), "text/plain");
}

/** Lê o arquivo que veio do celular. Devolve { leituras }, com as imagens prontas para guardar, ou { erro }. */
export async function abrirEnvio(arquivo) {
  const r = lerEnvio(await arquivo.text());
  if (r.erro) return r;
  try { return { leituras: r.leituras.map((l) => ({ ...l, cartao: paraBlob(l.cartao), nome: paraBlob(l.nome) })) }; } catch { return { erro: "As imagens deste arquivo estão estragadas. Nada foi guardado: envie de novo pelo celular." }; }
}
