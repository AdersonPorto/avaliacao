// Descrição das posições do cartão-resposta.
//
// Este arquivo é a "planta" do cartão. O gerador de PDF desenha a partir dela
// e o leitor do celular vai usar a MESMA planta para saber onde procurar cada
// bolinha. Assim os dois nunca discordam (regra do documento de requisitos).
//
// Todas as medidas estão em milímetros, contadas a partir do centro do
// quadrado preto do canto superior esquerdo do cartão.

export const VERSAO_LAYOUT = 1;

// Formato "2 cartões por folha A4": cada cartão ocupa meia folha (210 x 148,5 mm).
export const FORMATO_MEIO_A4 = {
  nome: "2 por folha A4",
  paginaLargura: 210,
  paginaAltura: 297,
  cartoesPorPagina: 2,
  // posição do quadrado superior esquerdo de cada cartão na página
  origens: [
    { x: 14, y: 10 },
    { x: 14, y: 10 + 148.5 },
  ],
  largura: 182, // distância horizontal entre os centros dos quadrados
  altura: 128, // distância vertical entre os centros dos quadrados
};

export const MEDIDAS = {
  marcador: 6, // lado dos quadrados pretos
  raioBolinha: 2.1,
  passoBolinha: 5.6, // distância entre centros de bolinhas vizinhas
  alturaLinha: 6.4, // distância entre linhas de questões
  larguraNumero: 8, // espaço para o número da questão
  folgaColunas: 4,
  topoGrade: 30, // onde começa a grade de questões
  baseGrade: 122, // limite inferior da grade
  passoNumerico: 5.4, // distância entre linhas 0–9 no bloco do tipo B
  qr: { u: 152, v: 2, tamanho: 20 },
  margemConteudo: { esquerda: 6, direita: 176 },
};

const POR_LINHA = 4; // tipos de prova em cada linha do campo

/**
 * Calcula a posição de tudo o que vai no cartão.
 *
 * modelo = {
 *   codigo: "T001",
 *   versoes: "ABCD", "ABCDEFGH"... de A a Z (ou "" para não ter campo de versão),
 *   versoesNoFim: true (opcional: o campo de versão fica depois dos blocos do tipo B),
 *   questoes: [ { n: 1, tipo: "letras", letras: "CE" }, { n: 29, tipo: "numero" }, ... ]
 * }
 *
 * Devolve um objeto com marcadores, bolinhas, textos e regiões, ou lança um
 * erro explicando por que as questões não cabem no cartão.
 */
export function calcularLayout(modelo, formato = FORMATO_MEIO_A4) {
  const M = MEDIDAS;
  const W = formato.largura;
  const H = formato.altura;

  const layout = {
    versaoLayout: VERSAO_LAYOUT,
    modelo: modelo.codigo,
    formato: formato.nome,
    largura: W,
    altura: H,
    // seis quadrados: quatro cantos e meio das laterais
    marcadores: [
      { nome: "sup_esq", u: 0, v: 0 },
      { nome: "sup_dir", u: W, v: 0 },
      { nome: "inf_esq", u: 0, v: H },
      { nome: "inf_dir", u: W, v: H },
      { nome: "meio_esq", u: 0, v: H / 2 },
      { nome: "meio_dir", u: W, v: H / 2 },
    ],
    tamanhoMarcador: M.marcador,
    raioBolinha: M.raioBolinha,
    qr: { ...M.qr },
    // região do cabeçalho que o celular recorta para mostrar o nome do aluno
    regiaoNome: { u: 6, v: 4, largura: 140, altura: 18 },
    linhas: [], // uma por questão, na ordem do cartão (letras ou etiqueta "Tipo B")
    bolinhas: [], // todas as bolinhas legíveis: { questao, valor, u, v, coluna? }
    blocosNumericos: [],
    versao: null,
    textos: [],
  };

  // 1) Questões em sequência, distribuídas em colunas
  const linhasPorColuna = Math.floor((M.baseGrade - M.topoGrade) / M.alturaLinha) + 1;
  const colunas = [];
  for (let i = 0; i < modelo.questoes.length; i += linhasPorColuna) {
    colunas.push(modelo.questoes.slice(i, i + linhasPorColuna));
  }

  let u = 8;
  let fimUltimaColuna = 0;
  let alturaUltimaColuna = 0;
  for (const coluna of colunas) {
    const maxLetras = Math.max(
      ...coluna.map((q) => (q.tipo === "letras" ? q.letras.length : 3)),
    );
    const largura = M.larguraNumero + maxLetras * M.passoBolinha + M.folgaColunas;
    coluna.forEach((q, i) => {
      const v = M.topoGrade + i * M.alturaLinha;
      const linha = { questao: q.n, tipo: q.tipo, u, v };
      layout.linhas.push(linha);
      if (q.tipo === "letras") {
        validarLetras(q);
        linha.letras = q.letras;
        [...q.letras].forEach((letra, k) => {
          layout.bolinhas.push({
            questao: q.n,
            valor: letra,
            u: u + M.larguraNumero + M.raioBolinha + k * M.passoBolinha,
            v,
          });
        });
      }
    });
    fimUltimaColuna = u + largura;
    alturaUltimaColuna = coluna.length;
    u += largura;
  }

  // 2) Campo de versão da prova ("Tipo de prova"), embaixo da última coluna
  // (nos cartões com versoesNoFim, ele vem depois dos blocos do tipo B: ver o passo 4)
  let uLivre = fimUltimaColuna;
  const campoVersao = (porLinha) => ({
    largura: Math.min(porLinha, modelo.versoes.length) * M.passoBolinha + 4,
    altura: 8 + (Math.ceil(modelo.versoes.length / porLinha) - 1) * M.alturaLinha,
  });
  const porVersao = (u, v, porLinha) => {
    layout.versao = { u, v, ...campoVersao(porLinha) };
    [...modelo.versoes].forEach((letra, k) => {
      layout.bolinhas.push({
        questao: "versao",
        valor: letra,
        u: u + 2 + M.raioBolinha + (k % porLinha) * M.passoBolinha,
        v: v + 4 + Math.floor(k / porLinha) * M.alturaLinha,
      });
    });
  };
  if (modelo.versoes && !modelo.versoesNoFim) {
    const vVersao = M.topoGrade + alturaUltimaColuna * M.alturaLinha + 6;
    const uVersao = colunas.length ? layout.linhas.at(-1).u : 8;
    // quatro por linha: mais tipos de prova só aumentam a altura do campo
    const { largura, altura } = campoVersao(POR_LINHA);
    if (vVersao + altura > M.baseGrade + 2) {
      // sem espaço embaixo: vai para a direita da grade
      porVersao(fimUltimaColuna, M.topoGrade, POR_LINHA);
      uLivre = fimUltimaColuna + largura + M.folgaColunas;
    } else {
      porVersao(uVersao, vVersao, POR_LINHA);
      uLivre = Math.max(fimUltimaColuna, uVersao + largura + M.folgaColunas);
    }
  }

  // 3) Blocos do tipo B (centena, dezena, unidade), à direita
  const numericas = modelo.questoes.filter((q) => q.tipo === "numero");
  const larguraBloco = 3 * M.passoBolinha + 4;
  let uBloco = Math.max(uLivre, 8);
  const vBloco = M.topoGrade - 3;
  for (const q of numericas) {
    const bloco = { questao: q.n, u: uBloco, v: vBloco, largura: larguraBloco };
    const vPrimeiroDigito = vBloco + 12;
    bloco.altura = 12 + 9 * M.passoNumerico + 5;
    ["C", "D", "U"].forEach((rotulo, coluna) => {
      for (let digito = 0; digito <= 9; digito++) {
        layout.bolinhas.push({
          questao: q.n,
          coluna: rotulo,
          valor: String(digito),
          u: uBloco + 2 + M.raioBolinha + coluna * M.passoBolinha,
          v: vPrimeiroDigito + digito * M.passoNumerico,
        });
      }
    });
    layout.blocosNumericos.push(bloco);
    uBloco += larguraBloco + 3;
  }

  // 4) "Tipo de prova" no final: embaixo dos blocos do tipo B (ou à direita da grade, se não houver)
  if (modelo.versoes && modelo.versoesNoFim) {
    const v = numericas.length ? vBloco + layout.blocosNumericos[0].altura + 4 : M.topoGrade;
    const porLinha = modelo.versoes.length > 4 * POR_LINHA ? 7 : POR_LINHA; // de 17 a 26 tipos, linhas maiores para caber na altura
    porVersao(uLivre, v, porLinha);
    uLivre += layout.versao.largura;
  }

  const direita = Math.max(uBloco - 3, uLivre);
  if (direita > M.margemConteudo.direita) {
    throw new Error(
      `As questões não cabem no cartão "${formato.nome}": ocupam ${direita.toFixed(0)} mm ` +
        `de largura e o limite é ${M.margemConteudo.direita} mm. Reduza o número de questões ` +
        `ou de blocos do tipo B.`,
    );
  }
  // os blocos numéricos não podem invadir a área do QR Code
  for (const b of layout.blocosNumericos) {
    if (b.u + b.largura > M.qr.u - 2 && b.v < M.qr.v + M.qr.tamanho + 2) {
      throw new Error(`O bloco do tipo B da questão ${b.questao} invade a área do QR Code.`);
    }
  }

  return layout;
}

function validarLetras(q) {
  if (!q.letras || q.letras.length < 2 || q.letras.length > 6) {
    throw new Error(`Questão ${q.n}: use de 2 a 6 letras de alternativas (ex.: CE, ABCD).`);
  }
  if (new Set(q.letras).size !== q.letras.length) {
    throw new Error(`Questão ${q.n}: há letras repetidas em "${q.letras}".`);
  }
}

/** Atalho para montar listas de questões: blocos(["CE", 10], ["ABCD", 14], ["numero", 2]) */
export function blocos(...grupos) {
  const questoes = [];
  let n = 1;
  for (const [tipo, quantidade] of grupos) {
    for (let i = 0; i < quantidade; i++) {
      questoes.push(
        tipo === "numero" ? { n: n++, tipo: "numero" } : { n: n++, tipo: "letras", letras: tipo },
      );
    }
  }
  return questoes;
}
