// Guarda as leituras no próprio aparelho (IndexedDB do navegador), para que
// recarregar ou fechar a página não apague nada. Nada sai do aparelho.
//
// Cada leitura guardada tem:
//   id          número dado pelo aparelho, em ordem de leitura
//   quando      data e hora da leitura (ISO)
//   leitor      versão do leitor que leu o cartão
//   origem      "Câmera" ou o nome da foto
//   ms          tempo da leitura
//   modelo      modelo do cartão (layout.modelo)
//   qr, versao, respostas, avisos   o que o leitor decidiu
//   bolinhas    medidas e posição de cada bolinha
//   revisao     decisões do professor sobre as dúvidas (ver src/revisao.js); falta até a primeira
//   pxmm, margem   escala e margem (mm) da imagem do cartão
//   cartao, nome   imagens JPEG: cartão endireitado, sem desenhos por cima, e recorte do nome

import { criarBanco, pedirPermanencia } from "./banco.js";

const LOJA = "leituras";
const banco = criarBanco("leitor-de-cartoes", [LOJA]);
const operar = (modo, fazer) => banco(LOJA, modo, fazer);

/** Todas as leituras guardadas, da mais antiga para a mais nova. */
export const carregarLeituras = () => operar("readonly", (l) => l.getAll());

/** Guarda uma leitura nova (nunca por cima de outra) e devolve o id. */
export async function guardarLeitura(leitura) {
  pedirPermanencia();
  return operar("readwrite", (l) => l.add(leitura));
}

/** Guarda só a revisão de uma leitura que já está no aparelho; o resto dela não muda. */
export async function guardarRevisao(id, revisao) {
  const leitura = await operar("readwrite", (l) => {
    const p = l.get(id);
    p.onsuccess = () => { if (p.result) l.put({ ...p.result, revisao }); };
    return p;
  });
  if (!leitura) throw new Error("esta leitura foi apagada do aparelho");
}

export const apagarLeitura = (id) => operar("readwrite", (l) => l.delete(id));
export const apagarTodas = () => operar("readwrite", (l) => l.clear());
