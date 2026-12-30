// A lista de alunos de uma turma: o professor cola os nomes e o programa cria o ID de
// cada um, que vai no QR Code do cartão. Só regras, sem tela.
//   aluno = { id: "K7RWT", nome: "Aluno Teste", chamada: "5" (opcional) }
import { normalizar } from "./planilha.js";

// Sem vogais (para não formar palavras) nem 0 e 1 (parecidos com O e I). A primeira é
// sempre letra: assim um ID novo nunca é igual aos dos cartões de teste, só com números.
const INICIAIS = "BCDFGHJKLMNPQRSTVWXYZ";
const SIMBOLOS = INICIAIS + "23456789";
const TAMANHO = 5; // o que cabe no QR Code testado, junto com o código da prova

const sortear = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;

/** Um ID que ninguém usa. É sorteado, e não contado, para dois computadores não criarem os mesmos. */
export function novoId(usados, sorteio = sortear) {
  for (;;) {
    let id = INICIAIS[sorteio(INICIAIS.length)];
    while (id.length < TAMANHO) id += SIMBOLOS[sorteio(SIMBOLOS.length)];
    if (!usados.has(id)) return id;
  }
}

/** Deixa a chamada como número curto ("05" → "5"). Vazia vira "". Null se não é um número de até 3 algarismos. */
export function lerChamada(texto) {
  const t = texto.trim();
  return !t ? "" : /^\d{1,3}$/.test(t) ? String(Number(t)) : null;
}

/**
 * Lê os nomes colados, um aluno por linha. O número da chamada pode vir antes ou depois
 * do nome, separado por tabulação (como sai de uma planilha), ponto e vírgula ou, antes
 * do nome, espaço. Outras colunas são deixadas de lado. Devolve { alunos, erros }.
 */
export function lerNomes(texto) {
  const alunos = [], erros = [];
  texto.split(/\r?\n/).forEach((linha, i) => {
    if (!linha.trim()) return;
    const campos = linha.trim().replace(/^(\d+)\s+(?=\p{L})/u, "$1\t").split(/[;\t]/).map((c) => c.trim());
    if (campos.some((c) => /^(alunos?|nomes?|nome do aluno|estudantes?)$/i.test(c))) return; // títulos da planilha
    const n = campos.findIndex((c) => /\p{L}/u.test(c));
    if (n < 0) return erros.push(`linha ${i + 1}: falta o nome`);
    const comprido = campos.find((c) => /^\d{4,}$/.test(c));
    if (comprido) return erros.push(`linha ${i + 1}: ${comprido} não é número de chamada, que tem até 3 algarismos. Não use a matrícula`);
    const chamada = lerChamada((/^\d+$/.test(campos[n - 1] ?? "") ? campos[n - 1] : /^\d+$/.test(campos[n + 1] ?? "") ? campos[n + 1] : ""));
    alunos.push({ nome: campos[n].replace(/\s+/g, " "), ...(chamada && { chamada }) });
  });
  return { alunos, erros };
}

/**
 * Junta os nomes colados à turma. Quem já está nela continua com o mesmo ID, que pode
 * estar em cartões impressos; só ganha a chamada, se não tinha. "usados" são os IDs de
 * todas as turmas. Devolve { alunos, novos, jaEstavam, homonimos } ou { erros }.
 */
export function juntarAlunos(daTurma, colados, usados, sorteio) {
  const erros = [], alunos = daTurma.map((a) => ({ ...a })), ids = new Set(usados);
  const livres = new Set(alunos), pares = new Map(), homonimos = [];
  const mesmo = (a, b) => normalizar(a.nome) === normalizar(b.nome);
  // primeiro os pares certos (nome e chamada); depois, só o nome, quando um dos dois não tem chamada
  for (const serve of [(a, c) => (a.chamada ?? "") === (c.chamada ?? ""), (a, c) => !a.chamada || !c.chamada]) {
    for (const c of colados) {
      if (pares.has(c)) continue;
      const a = [...livres].find((x) => mesmo(x, c) && serve(x, c));
      if (a) { pares.set(c, a); livres.delete(a); }
    }
  }
  let novos = 0;
  for (const [i, c] of colados.entries()) {
    if (colados.some((x, k) => k < i && mesmo(x, c) && (!x.chamada || !c.chamada || x.chamada === c.chamada))) {
      erros.push(`${c.nome} aparece mais de uma vez: se são alunos diferentes, escreva o número da chamada de cada um`);
      continue;
    }
    const a = pares.get(c);
    if (a) { if (c.chamada) a.chamada = c.chamada; continue; }
    if (alunos.some((x) => mesmo(x, c))) homonimos.push(c.nome);
    const id = novoId(ids, sorteio);
    ids.add(id);
    alunos.push({ id, ...c });
    novos++;
  }
  const repetida = chamadaRepetida(alunos);
  if (repetida) erros.push(`a chamada ${repetida} ficaria com mais de um aluno`);
  return erros.length ? { erros } : { alunos, novos, jaEstavam: colados.length - novos, homonimos };
}

/** O primeiro número de chamada que está em mais de um aluno, ou null. */
export function chamadaRepetida(alunos) {
  const vistas = new Set();
  for (const { chamada } of alunos) {
    if (!chamada) continue;
    if (vistas.has(Number(chamada))) return chamada;
    vistas.add(Number(chamada));
  }
  return null;
}
