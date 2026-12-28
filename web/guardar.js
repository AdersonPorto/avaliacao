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

const BANCO = "leitor-de-cartoes";
const LOJA = "leituras";
let abertura = null;

function abrir() {
  abertura ??= new Promise((ok, falhou) => {
    const p = indexedDB.open(BANCO, 1);
    p.onupgradeneeded = () => p.result.createObjectStore(LOJA, { keyPath: "id", autoIncrement: true });
    p.onsuccess = () => {
      const db = p.result;
      // se o navegador fechar o banco (ou outra aba precisar mudá-lo), abre de novo no próximo uso
      db.onclose = () => { abertura = null; };
      db.onversionchange = () => { db.close(); abertura = null; };
      ok(db);
    };
    p.onerror = () => falhou(p.error);
  });
  abertura.catch(() => { abertura = null; });
  return abertura;
}

/** Faz uma operação e só termina quando o aparelho confirma que gravou. */
async function operar(modo, fazer) {
  const db = await abrir();
  return new Promise((ok, falhou) => {
    const t = db.transaction(LOJA, modo);
    const pedido = fazer(t.objectStore(LOJA));
    t.oncomplete = () => ok(pedido.result);
    t.onerror = t.onabort = () => falhou(t.error ?? new Error("gravação interrompida"));
  });
}

/** Todas as leituras guardadas, da mais antiga para a mais nova. */
export const carregarLeituras = () => operar("readonly", (l) => l.getAll());

/** Guarda uma leitura nova (nunca por cima de outra) e devolve o id. */
export async function guardarLeitura(leitura) {
  // pede ao navegador para não apagar os dados quando faltar espaço no aparelho
  navigator.storage?.persist?.().catch(() => {});
  return operar("readwrite", (l) => l.add(leitura));
}

export const apagarLeitura = (id) => operar("readwrite", (l) => l.delete(id));
export const apagarTodas = () => operar("readwrite", (l) => l.clear());
