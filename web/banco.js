// Acesso simples ao banco de dados do navegador (IndexedDB). Nada sai do aparelho.

/** Abre um banco com as lojas dadas e devolve operar(loja, modo, fazer). */
export function criarBanco(nome, lojas) {
  let abertura = null;
  function abrir() {
    abertura ??= new Promise((ok, falhou) => {
      const p = indexedDB.open(nome, 1);
      p.onupgradeneeded = () => { for (const l of lojas) p.result.createObjectStore(l, { keyPath: "id", autoIncrement: true }); };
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
  return async function operar(loja, modo, fazer) {
    const db = await abrir();
    return new Promise((ok, falhou) => {
      const t = db.transaction(loja, modo);
      const pedido = fazer(t.objectStore(loja));
      t.oncomplete = () => ok(pedido.result);
      t.onerror = t.onabort = () => falhou(t.error ?? new Error("gravação interrompida"));
    });
  };
}

/** Pede ao navegador para não apagar os dados quando faltar espaço no aparelho. */
export const pedirPermanencia = () => { navigator.storage?.persist?.().catch(() => {}); };
