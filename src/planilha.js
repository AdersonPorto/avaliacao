// Lançamento das notas na planilha da escola, por copiar e colar: lê as linhas copiadas
// da planilha, liga cada uma ao aluno certo e prepara só as células que faltam.
// Só contas, sem tela: funciona igual no navegador e no Node.

/** Nome sem acento, em maiúsculas e com um espaço só, para comparar. */
export const normalizar = (s) => String(s ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();

/** "3,84" ou "3.84" → 3.84; o que não é só número → null. */
export function numeroDaCelula(s) {
  const t = String(s ?? "").trim().replace(",", ".");
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}

/** Letra da coluna na planilha: 0 → A, 26 → AA. */
export const letraDaColuna = (i) => (i >= 26 ? letraDaColuna(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));

/** Texto copiado de uma planilha (ou CSV, com ";") → linhas de células. Células com quebra de linha vêm entre aspas. */
export function separarCelulas(texto, sep = "\t") {
  const linhas = [[]];
  const re = new RegExp(`(?:"((?:[^"]|"")*)"(?=${sep}|\\r?\\n|$)|([^${sep}\\r\\n]*))(${sep}|\\r?\\n|$)`, "gy");
  for (let m; re.lastIndex <= texto.length && (m = re.exec(texto)); ) {
    linhas.at(-1).push((m[1] !== undefined ? m[1].replaceAll('""', '"') : m[2]).trim());
    if (m[3] === "") break;
    if (m[3] !== sep) linhas.push([]);
  }
  while (linhas.length && linhas.at(-1).every((c) => !c)) linhas.pop();
  return linhas;
}

/**
 * Lê a lista de notas que a tela "Notas" baixa (tabelaDeNotas, em relatorio.js), para lançar em outro
 * aparelho. Devolve { erro } ou { prova, turma, situacoes }, com o que conferirPlanilha usa de cada aluno.
 */
export function lerListaDeNotas(texto) {
  const [titulos = [], ...linhas] = separarCelulas(texto.replace(/^\uFEFF/, ""), ";");
  const col = Object.fromEntries(["ID", "Aluno", "Turma", "Prova", "Nota", "Vale", "Situação", "Chamada"].map((t) => [t, titulos.indexOf(t)]));
  if (Object.entries(col).some(([t, i]) => i < 0 && t !== "Chamada")) return { erro: `Este arquivo não é a lista de notas do leitor. No celular, use "Enviar ao computador", na tela "Notas".` };
  if (!linhas.length) return { erro: "A lista de notas está vazia." };
  const vistos = new Set(), situacoes = [];
  for (const [i, l] of linhas.entries()) {
    const ver = (t) => (l[col[t]] ?? "").replace(/^'(?=[=+\-@])/, ""); // o apóstrofo que protege de fórmulas
    const id = ver("ID"), nota = numeroDaCelula(ver("Nota")), situacao = ver("Situação");
    if (!id || !ver("Aluno") || vistos.has(id) || (ver("Nota") && (nota === null || nota > numeroDaCelula(ver("Vale")))) || ver("Turma") !== (linhas[0][col.Turma] ?? "") || ver("Prova") !== (linhas[0][col.Prova] ?? ""))
      return { erro: `A lista de notas foi alterada ou está incompleta (linha ${i + 2}). Envie de novo pelo celular.` };
    vistos.add(id);
    const final = nota !== null;
    situacoes.push({
      aluno: { id, nome: ver("Aluno"), ...(ver("Chamada") && { chamada: ver("Chamada") }) },
      lida: final || situacao !== "sem cartão lido", final, provisoria: false, r: { nota }, obs: situacao === "nota final" ? [] : [situacao],
    });
  }
  return { prova: linhas[0][col.Prova], turma: linhas[0][col.Turma], situacoes };
}

const ehNumeroDeLinha = (l) => l.length > 0 && /^\d+$/.test(l[0]) && l.slice(1).every((c) => !c);

/**
 * O aplicativo Google Planilhas do celular põe, antes de cada linha copiada, outra só com o número
 * dela na planilha (a primeira pode vir sem). Tira essas linhas e guarda os números:
 * { linhas, numeros }, em que numeros[i] é a linha da planilha onde está linhas[i].
 * Sem elas, vale a contagem desde a célula A1. Se elas não se encaixam, devolve null: não adivinha.
 */
function separarNumeros(todas) {
  const inicio = todas.length && ehNumeroDeLinha(todas[0]) ? 0 : 1;
  const marcas = todas.filter((_, i) => i >= inicio && (i - inicio) % 2 === 0);
  const numeros = marcas.map((l) => Number(l[0]));
  const encaixam = marcas.length > 0 && marcas.every(ehNumeroDeLinha) && numeros.every((n, i) => n > (i ? numeros[i - 1] : inicio))
    && (marcas.length > 1 || marcas[0].length === 1);
  if (!encaixam) {
    if (todas.filter((l) => l.length === 1 && ehNumeroDeLinha(l)).length > 1) return null;
    return { linhas: todas, numeros: todas.map((_, i) => i + 1) };
  }
  if (inicio === 1) numeros.unshift(numeros[0] - 1);
  const linhas = todas.filter((_, i) => i < inicio || (i - inicio) % 2 === 1);
  while (linhas.at(-1)?.every((c) => !c)) linhas.pop();
  return { linhas, numeros: numeros.slice(0, linhas.length) };
}

const NOMES_ALUNO = ["ALUNO", "ALUNOS", "ALUNO(A)", "NOME", "NOME DO ALUNO", "ESTUDANTE", "ESTUDANTES"];
const NOMES_CHAMADA = ["N", "NO", "N.", "N.O", "NO.", "NUMERO", "CHAMADA", "NO CHAMADA"];

/**
 * Entende o que foi colado. Devolve { erro } ou { linhas, numeros, cabecalho, aluno, chamada, colunas, sugerida }:
 *   numeros           a linha da planilha em que está cada uma
 *   cabecalho         a posição da linha dos títulos
 *   aluno, chamada    as colunas do nome e do número da chamada (chamada pode ser null)
 *   colunas           [{ indice, nome }]: as que podem receber a nota
 *   sugerida          o índice da coluna MULTI, ou null se não há exatamente uma
 */
export function lerPlanilha(texto) {
  const separadas = separarNumeros(separarCelulas(texto));
  if (!separadas) return { erro: "Não entendi os números de linha que vieram junto com a cópia. Copie de novo, da célula A1 até a última linha dos alunos." };
  const { linhas, numeros } = separadas;
  const cabecalho = linhas.findIndex((l) => l.some((c) => NOMES_ALUNO.includes(normalizar(c))));
  if (cabecalho < 0) return { erro: `Não achei a coluna "ALUNO". Copie desde a célula A1, com a linha dos títulos.` };
  const titulos = linhas[cabecalho].map(normalizar);
  const colunasCom = (nomes) => titulos.flatMap((t, i) => (nomes.includes(t) ? [i] : []));
  const alunos = colunasCom(NOMES_ALUNO), chamadas = colunasCom(NOMES_CHAMADA);
  if (alunos.length > 1) return { erro: "Há mais de uma coluna de alunos. Copie uma turma de cada vez." };
  if (chamadas.length > 1) return { erro: "Há mais de uma coluna com o número da chamada. Copie uma turma de cada vez." };
  if (linhas.length === cabecalho + 1) return { erro: "Só veio a linha dos títulos. Copie também as linhas dos alunos." };
  const [aluno] = alunos, chamada = chamadas[0] ?? null;
  const colunas = titulos.flatMap((t, i) => (t && i !== aluno && i !== chamada ? [{ indice: i, nome: linhas[cabecalho][i] }] : []));
  if (!colunas.length) return { erro: "Não achei uma coluna para a nota. Copie também a coluna MULTI, mesmo vazia." };
  const multi = colunas.filter((c) => normalizar(c.nome) === "MULTI");
  return { linhas, numeros, cabecalho, aluno, chamada, colunas, sugerida: multi.length === 1 ? multi[0].indice : null };
}

const mesmaChamada = (a, b) => normalizar(a).replace(/^0+(?=.)/, "") === normalizar(b).replace(/^0+(?=.)/, "");

/** Liga uma linha a um aluno: { s } ou { bloqueio } ou {} se o aluno não é da turma. */
function acharPar(linha, linhas, situacoes) {
  const alunos = situacoes.filter((s) => normalizar(s.aluno.nome) === linha.chave);
  if (!alunos.length) return {};
  const iguais = linhas.filter((l) => l.chave === linha.chave);
  if (alunos.length === 1 && iguais.length === 1) {
    const [s] = alunos;
    if (s.aluno.chamada && linha.chamada && !mesmaChamada(s.aluno.chamada, linha.chamada))
      return { bloqueio: `a chamada é ${linha.chamada} na planilha e ${s.aluno.chamada} no cadastro` };
    return { s };
  }
  // homônimos: só o número da chamada decide, e ele precisa apontar um único par
  const porChamada = alunos.filter((s) => s.aluno.chamada && linha.chamada && mesmaChamada(s.aluno.chamada, linha.chamada));
  const linhasIguais = iguais.filter((l) => l.chamada && linha.chamada && mesmaChamada(l.chamada, linha.chamada));
  if (porChamada.length === 1 && linhasIguais.length === 1) return { s: porChamada[0] };
  return { bloqueio: "nome repetido, e o número da chamada não resolve" };
}

/**
 * Confere linha por linha, sem depender da ordem. "situacoes" vem de situacaoDaTurma;
 * "substituir" tem as linhas em que o professor aceitou trocar o que já estava escrito.
 * Devolve { itens, semLinha }:
 *   itens      [{ linha, nome, chamada, atual, s, nota, estado, motivo }], em que "linha" é a posição no texto colado
 *   semLinha   as situações dos alunos da turma que não estão na planilha
 * Quem não tem nota final não recebe nada: a célula fica como está, nem zero nem traço.
 * estado: "lancar", "substituir", "existe" (já há outra coisa escrita), "igual" (já está lá),
 *         "sem-nota", "bloqueada" ou "fora" (não é aluno desta turma).
 */
export function conferirPlanilha(planilha, coluna, situacoes, substituir = new Set()) {
  const { linhas, cabecalho, aluno, chamada } = planilha;
  const comNome = linhas.map((l, i) => ({
    linha: i, nome: l[aluno] ?? "", chave: normalizar(l[aluno]), chamada: chamada === null ? "" : l[chamada] ?? "", atual: l[coluna] ?? "",
  })).filter((l) => l.linha > cabecalho && l.chave);
  const achados = new Set();
  const itens = comNome.map((l) => {
    const { s, bloqueio } = acharPar(l, comNome, situacoes);
    const item = { linha: l.linha, nome: l.nome, chamada: l.chamada, atual: l.atual, s: s ?? null, nota: s?.final ? s.r.nota : null, motivo: "" };
    if (s) achados.add(s);
    if (bloqueio) {
      for (const x of situacoes) if (normalizar(x.aluno.nome) === l.chave) achados.add(x);
      return { ...item, estado: "bloqueada", motivo: bloqueio };
    }
    if (!s) return { ...item, estado: "fora", motivo: "não está nesta turma" };
    if (!s.lida) return { ...item, estado: "sem-nota", motivo: "sem cartão lido" };
    if (!s.final) return { ...item, estado: "sem-nota", motivo: s.provisoria ? "nota provisória: falta revisar as dúvidas" : s.obs.join("; ") };
    const motivo = s.obs.join("; ");
    if (!l.atual) return { ...item, estado: "lancar", motivo };
    if (numeroDaCelula(l.atual) === item.nota) return { ...item, estado: "igual", motivo };
    // o traço quer dizer "não fez": com um cartão lido, é o professor quem decide
    const naoFez = /^[-–—]$/.test(l.atual) ? "marcado como não fez" : "";
    return { ...item, estado: substituir.has(l.linha) ? "substituir" : "existe", motivo: [naoFez, motivo].filter(Boolean).join("; ") };
  });
  return { itens, semLinha: situacoes.filter((s) => !achados.has(s)) };
}

export const vaiGravar = (item) => item.estado === "lancar" || item.estado === "substituir";

/** A nota como texto da célula, com duas casas. */
export const textoDaNota = (n, separador = ",") => n.toFixed(2).replace(".", separador);

/**
 * Os pedaços da coluna para colar, de cima para baixo: [{ inicio, celulas, itens }].
 * Um pedaço só passa por cima de células vazias (colar vazio sobre vazio não muda nada).
 * Onde já há algo escrito que não vai ser trocado, ele termina: aquela célula não é tocada.
 * Também termina onde faltam linhas na cópia (escondidas por um filtro, por exemplo).
 */
export function pedacosParaColar(planilha, coluna, itens, separador = ",") {
  const gravar = new Map(itens.filter(vaiGravar).map((x) => [x.linha, x]));
  const pedacos = [];
  let atual = null, vazias = 0;
  for (let i = planilha.cabecalho + 1; i < planilha.linhas.length; i++) {
    const item = gravar.get(i);
    if (planilha.numeros[i] !== planilha.numeros[i - 1] + 1) { atual = null; vazias = 0; }
    if (item) {
      if (!atual) pedacos.push(atual = { inicio: i, celulas: [], itens: [] });
      while (vazias) { atual.celulas.push(""); vazias--; }
      atual.celulas.push(textoDaNota(item.nota, separador));
      atual.itens.push(item);
    } else if (planilha.linhas[i][coluna]) { atual = null; vazias = 0; }
    else if (atual) vazias++;
  }
  return pedacos;
}

/**
 * Compara a planilha copiada antes com a copiada depois de colar. Devolve { erro } ou
 *   { certas, erradas: [{ item, veio, dica }], mudaram: [{ celula, antes, depois }] }
 * "mudaram" são as outras células; fórmulas que usam a nota mudam mesmo, e quem decide é o professor.
 */
export function conferirDepois(antes, depois, coluna, itens, separador = ",") {
  if (depois.erro) return { erro: depois.erro };
  const nomes = (p) => p.linhas.slice(p.cabecalho).map((l) => `${p.chamada === null ? "" : normalizar(l[p.chamada])}|${normalizar(l[p.aluno])}`);
  const a = nomes(antes), d = nomes(depois);
  if (antes.cabecalho !== depois.cabecalho || a.length !== d.length || a.some((x, i) => x !== d[i]))
    return { erro: "Os alunos ou a ordem das linhas não são os mesmos da primeira cópia. Confira na planilha se cada nota ficou na linha certa." };
  let certas = 0;
  const erradas = [], mudaram = [];
  const gravados = new Map(itens.filter(vaiGravar).map((x) => [x.linha, x]));
  for (const [i, item] of gravados) {
    const veio = depois.linhas[i][coluna] ?? "";
    const n = numeroDaCelula(veio);
    const casas = (veio.split(/[.,]/)[1] ?? "").length;
    if (n === item.nota) certas++;
    else if (n !== null && casas < 2 && Math.abs(n - item.nota) <= 0.5 / 10 ** casas + 1e-9)
      erradas.push({ item, veio, dica: "a planilha mostra a nota arredondada ou cortada; aumente as casas decimais para conferir" });
    else erradas.push({ item, veio, dica: n !== null && Math.abs(n - item.nota * 100) < 1e-6 ? `a planilha não entendeu ${separador === "," ? "a vírgula" : "o ponto"}: desfaça, troque o separador e cole de novo` : "" });
  }
  const largura = Math.max(...antes.linhas.map((l) => l.length), ...depois.linhas.map((l) => l.length));
  for (let i = 0; i < Math.max(antes.linhas.length, depois.linhas.length); i++)
    for (let c = 0; c < largura; c++) {
      if (c === coluna && gravados.has(i)) continue;
      const x = antes.linhas[i]?.[c] ?? "", y = depois.linhas[i]?.[c] ?? "";
      if (x !== y) mudaram.push({ celula: `${letraDaColuna(c)}${antes.numeros[i] ?? i + 1}`, antes: x, depois: y });
    }
  return { certas, erradas, mudaram };
}
