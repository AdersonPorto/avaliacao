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

export const apagarLeitura = (id) => operar("readwrite", (l) => l.delete(id));
export const apagarTodas = () => operar("readwrite", (l) => l.clear());
