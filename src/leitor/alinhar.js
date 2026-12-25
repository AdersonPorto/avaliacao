// Alinhamento das bolinhas: acha onde cada bolinha impressa está de verdade.
//
// A homografia supõe o papel plano. Num cartão ondulado, dobrado ou amassado, as
// bolinhas saem do lugar previsto (até uns 5 mm, quase uma questão inteira), e o
// leitor mediria a bolinha errada. Aqui os círculos impressos servem de guia:
//   1. cada bloco de questões é procurado inteiro (posição, escala e inclinação);
//      com o bloco todo, não dá para confundir uma linha com a vizinha;
//      e os blocos são escolhidos em conjunto, porque o papel não dá saltos;
//   2. depois cada bolinha é ajustada de leve, junto com as que estão perto dela;
//   3. blocos pequenos (tipo de prova) partem do deslocamento dos vizinhos.

const PASSO = 0.3; // mm entre os pontos do mapa de círculos
const ALCANCE = 7; // mm: maior deslocamento procurado
const PESO_DESVIO = 0.004; // por mm: entre dois encaixes parecidos, vale o mais perto do previsto
const PESO_SALTO = 0.02; // por mm de salto entre blocos vizinhos
const FOLGA = 0.012; // se outro encaixe chega a menos disso do melhor, a posição é incerta

const CIRCULO = 0.04; // nota mínima de um círculo impresso no mapa (bem encaixado: 0,07 ou mais; fora: perto de 0)

/** Bem encaixado: quase todas as bolinhas estão sobre um círculo impresso. */
const sobreCirculos = (bloco, lugar, mapa) => {
  const notas = bloco.map((b) => { const m = lugar(b); return mapa(b.u + m.du, b.v + m.dv); }).sort((a, b) => a - b);
  return notas[Math.floor(notas.length * 0.1)] >= CIRCULO;
};

/**
 * brilho(u, v): brilho relativo ao papel. Devolve, na ordem de layout.bolinhas,
 * { du, dv, incerta }: deslocamento em mm e se há dúvida sobre a posição do bloco.
 */
export function alinharBolinhas(brilho, layout) {
  const raio = layout.raioBolinha;
  const mapa = mapaDeCirculos(brilho, layout, raio);
  const res = layout.bolinhas.map(() => null);
  const blocos = separarBlocos(layout);

  const grandes = blocos.filter((b) => b.length >= 8);
  const encaixes = combinarBlocos(grandes, grandes.map((b) => encaixesPossiveis(b, layout, mapa)));
  for (const [k, bloco] of grandes.entries()) {
    const { mover, incerta } = encaixes[k];
    for (const b of bloco) res[b.i] = mover(b);
    ajustarDePerto(bloco, res, mapa);
    const duvida = incerta || !sobreCirculos(bloco, (b) => res[b.i], mapa);
    for (const b of bloco) res[b.i].incerta = duvida;
  }
  const prontas = layout.bolinhas.map((b, i) => ({ ...b, i })).filter((b) => res[b.i]);
  for (const bloco of blocos.filter((b) => b.length < 8)) {
    const c = centro(bloco);
    const base = deslocamentoPerto(c, prontas, res);
    const m = melhorDeslocamento(bloco, () => base, mapa, 2.2);
    const lugar = { du: base.du + m.du, dv: base.dv + m.dv };
    const incerta = !sobreCirculos(bloco, () => lugar, mapa);
    for (const b of bloco) res[b.i] = { ...lugar, incerta };
  }
  conferirVizinhos(blocos, res);
  return res;
}

/**
 * O papel se deforma aos poucos: bolinhas próximas têm deslocamentos parecidos.
 * Um salto entre elas indica bolinha confundida com a vizinha: posição incerta.
 */
function conferirVizinhos(blocos, res) {
  const salto = (a, b) => tamanhoDoSalto(a, res[a.i], b, res[b.i]) > 0;
  blocos.forEach((bloco, k) => {
    for (const a of bloco)
      for (const b of bloco)
        if (a.i < b.i && Math.hypot(a.u - b.u, a.v - b.v) < 7 && salto(a, b)) res[a.i].incerta = res[b.i].incerta = true;
    for (const outro of blocos.slice(k + 1)) {
      const par = maisProximas(bloco, outro);
      if (par && salto(par.a, par.b)) for (const b of [...bloco, ...outro]) res[b.i].incerta = true;
    }
  });
}

/** Quantos mm a diferença de deslocamento entre duas bolinhas passa do que o papel permite. */
function tamanhoDoSalto(a, da, b, db) {
  const d = Math.hypot(a.u - b.u, a.v - b.v);
  return Math.max(0, Math.hypot(da.du - db.du, da.dv - db.dv) - 1.2 - 0.07 * d);
}

/** As duas bolinhas mais próximas entre dois blocos vizinhos (null se os blocos estão longe). */
function maisProximas(bloco, outro) {
  let par = null;
  for (const a of bloco)
    for (const b of outro) {
      const d = Math.hypot(a.u - b.u, a.v - b.v);
      if (d < 35 && (!par || d < par.d)) par = { a, b, d };
    }
  return par;
}

/**
 * Escolhe um encaixe para cada bloco, todos juntos: soma as notas e desconta os
 * saltos entre blocos vizinhos. Um bloco encaixado uma linha fora do lugar pode
 * até ter boa nota sozinho, mas não combina com os vizinhos.
 */
function combinarBlocos(blocos, opcoes) {
  const pares = [];
  blocos.forEach((x, i) => blocos.forEach((y, j) => {
    const par = i < j && maisProximas(x, y);
    if (par) pares.push({ i, j, ...par });
  }));
  const todas = [];
  const montar = (escolha, soma) => {
    const k = escolha.length;
    if (k === blocos.length) { todas.push({ escolha, n: soma }); return; }
    for (const o of opcoes[k]) {
      let n = soma + o.n;
      for (const p of pares) if (p.j === k) n -= PESO_SALTO * tamanhoDoSalto(p.a, escolha[p.i].mover(p.a), p.b, o.mover(p.b));
      montar([...escolha, o], n);
    }
  };
  montar([], 0);
  const melhor = todas.reduce((a, b) => (b.n > a.n ? b : a));
  return melhor.escolha.map((o, k) => {
    const outro = Math.max(...todas.filter((t) => t.escolha[k] !== o).map((t) => t.n));
    return { mover: o.mover, incerta: melhor.n - outro < FOLGA };
  });
}

/** Blocos: as questões de letras de uma mesma coluna, cada quadro do tipo B e o tipo de prova. */
function separarBlocos(layout) {
  const colunaDa = new Map(layout.linhas.map((l) => [String(l.questao), l]));
  const blocos = new Map();
  layout.bolinhas.forEach((b, i) => {
    const linha = colunaDa.get(String(b.questao));
    const chave = b.coluna || !linha ? `q${b.questao}` : `col${linha.u}`;
    if (!blocos.has(chave)) blocos.set(chave, []);
    blocos.get(chave).push({ ...b, i });
  });
  return [...blocos.values()];
}

function centro(bloco) {
  const n = bloco.length;
  return { u: bloco.reduce((s, b) => s + b.u, 0) / n, v: bloco.reduce((s, b) => s + b.v, 0) / n };
}

/**
 * Quanto cada ponto do cartão parece o centro de um círculo do tamanho da
 * bolinha: escuro na circunferência e claro logo por fora. Vale para a bolinha
 * vazia e para a pintada. O mapa é calculado aos poucos, só onde é consultado.
 */
function mapaDeCirculos(brilho, layout, raio) {
  const margem = 12;
  const w = Math.ceil((layout.largura + 2 * margem) / PASSO);
  const h = Math.ceil((layout.altura + 2 * margem) / PASSO);
  const tom = new Float32Array(w * h).fill(-1);
  const nota = new Float32Array(w * h).fill(NaN);
  const ler = (i, j) => {
    if (i < 0 || j < 0 || i >= w || j >= h) return 1;
    const k = j * w + i;
    if (tom[k] < 0) tom[k] = Math.min(1.1, brilho(i * PASSO - margem, j * PASSO - margem));
    return tom[k];
  };
  const volta = (r) => {
    const pontos = new Map();
    for (let a = 0; a < 48; a++) {
      const i = Math.round((r * Math.cos((a * Math.PI) / 24)) / PASSO);
      const j = Math.round((r * Math.sin((a * Math.PI) / 24)) / PASSO);
      pontos.set(`${i},${j}`, [i, j]);
    }
    return [...pontos.values()];
  };
  const linha = volta(raio), fora = volta(raio + 0.65);
  return (u, v) => {
    const i = Math.round((u + margem) / PASSO), j = Math.round((v + margem) / PASSO);
    if (i < 0 || j < 0 || i >= w || j >= h) return 0;
    const k = j * w + i;
    if (Number.isNaN(nota[k])) {
      let a = 0, b = 0;
      for (const [x, y] of linha) a += ler(i + x, j + y);
      for (const [x, y] of fora) b += ler(i + x, j + y);
      // o teto evita que uma mancha de tinta valha mais que vários círculos
      nota[k] = Math.max(-0.1, Math.min(0.25, b / fora.length - a / linha.length));
    }
    return nota[k];
  };
}

/**
 * Lugares vizinhos ao bloco onde NÃO há bolinha. Se aparecer um círculo ali, o
 * bloco foi encaixado uma linha ou uma coluna fora do lugar.
 */
function vazios(bloco, layout, [pu, pv]) {
  const lugares = new Map();
  for (const b of bloco)
    for (const [i, j] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const u = b.u + i * pu, v = b.v + j * pv;
      if (!Number.isFinite(u) || !Number.isFinite(v)) continue;
      if (layout.bolinhas.some((x) => Math.hypot(x.u - u, x.v - v) < 4.5)) continue;
      // a etiqueta preta "Tipo B" também parece um círculo
      if (layout.linhas.some((l) => l.tipo === "numero" && Math.abs(l.v - v) < 4.5 && u > l.u - 4 && u < l.u + 18)) continue;
      lugares.set(`${u.toFixed(1)},${v.toFixed(1)}`, { u, v });
    }
  return [...lugares.values()];
}

/** Distância entre bolinhas vizinhas do bloco, na horizontal e na vertical. */
function passosDoBloco(bloco) {
  const menorPasso = (eixo) => {
    const xs = [...new Set(bloco.map((b) => b[eixo]))].sort((a, b) => a - b);
    return xs.slice(1).reduce((m, x, k) => (x - xs[k] > 1 ? Math.min(m, x - xs[k]) : m), Infinity);
  };
  return [menorPasso("u"), menorPasso("v")];
}

/**
 * Encaixes possíveis do bloco inteiro (deslocamento, escala na vertical e na
 * horizontal, e inclinações), do melhor para o pior: { mover, n }.
 */
function encaixesPossiveis(bloco, layout, mapa) {
  const passo = passosDoBloco(bloco);
  const semCirculo = vazios(bloco, layout, passo);
  const c = centro(bloco);
  // p = [du, dv, escala v, inclinação de u, inclinação de v, escala u]
  const mover = (p, b) => {
    const x = b.u - c.u, y = b.v - c.v;
    return { du: p[0] + p[3] * y + p[5] * x, dv: p[1] + p[2] * y + p[4] * x };
  };
  const nota = (p) => {
    let s = 0;
    for (const b of bloco) {
      const m = mover(p, b);
      s += mapa(b.u + m.du, b.v + m.dv);
    }
    for (const b of semCirculo) {
      const m = mover(p, b);
      s -= Math.max(0, mapa(b.u + m.du, b.v + m.dv));
    }
    // na dúvida, fica o menor deslocamento
    return s / bloco.length - PESO_DESVIO * Math.hypot(p[0], p[1]) - 0.02 * (Math.abs(p[2]) + Math.abs(p[3]) + Math.abs(p[4]) + Math.abs(p[5]));
  };
  // melhora um encaixe aos poucos, mexendo em um valor de cada vez
  const subir = (inicio) => {
    const p = [...inicio];
    let n = nota(p);
    for (const f of [1, 0.5, 0.25]) {
      const passos = [0.6 * f, 0.6 * f, 0.02 * f, 0.02 * f, 0.03 * f, 0.03 * f];
      for (let volta = 0, mudou = true; mudou && volta < 20; volta++) {
        mudou = false;
        for (let k = 0; k < 6; k++)
          for (const s of [-1, 1]) {
            p[k] += s * passos[k];
            const t = nota(p);
            if (t > n + 1e-6) { n = t; mudou = true; } else p[k] -= s * passos[k];
          }
      }
    }
    return { p, n };
  };
  const longe = (a, b) => Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]) > 2.5;
  const escolher = (achados) => {
    const maior = () => achados.reduce((a, b) => (b.n > a.n ? b : a));
    // o engano possível é ficar uma linha ou uma coluna fora: experimenta de propósito
    const { p } = maior();
    for (const [i, j] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const du = i ? i * passo[0] : 0, dv = j ? j * passo[1] : 0;
      if (Number.isFinite(du) && Number.isFinite(dv)) achados.push(subir([p[0] + du, p[1] + dv, ...p.slice(2)]));
    }
    const melhor = maior();
    return { melhor, achados, folga: melhor.n - Math.max(...achados.filter((a) => longe(a, melhor)).map((a) => a.n)) };
  };
  // guarda só encaixes bem diferentes entre si
  const separar = (achados) => {
    const lista = [];
    for (const a of [...achados].sort((x, y) => y.n - x.n)) if (lista.length < 6 && lista.every((x) => longe(a, x))) lista.push(a);
    return lista.map(({ p, n }) => ({ n, mover: (b) => mover(p, b) }));
  };
  // papel quase plano (o comum): começa do lugar previsto e confere as linhas vizinhas
  const plano = escolher([subir([0, 0, 0, 0, 0, 0])]);
  if (plano.folga > 1.5 * FOLGA && sobreCirculos(bloco, (b) => mover(plano.melhor.p, b), mapa)) return separar(plano.achados);
  // papel deformado: procura em toda a volta
  const inicios = [];
  for (let du = -ALCANCE; du <= ALCANCE; du += 0.7)
    for (let dv = -ALCANCE; dv <= ALCANCE; dv += 0.7)
      for (let ev = -0.12; ev <= 0.121; ev += 0.02) {
        const p = [du, dv, ev, 0, 0, 0];
        inicios.push({ p, n: nota(p) });
      }
  inicios.sort((a, b) => b.n - a.n);
  return separar(escolher([...plano.achados, ...inicios.slice(0, 8).map((x) => subir(x.p))]).achados);
}

/** Pequeno deslocamento (até "alcance" mm) que melhor encaixa as bolinhas dadas, a partir de base(b). */
function melhorDeslocamento(lista, base, mapa, alcance, peso = () => 1) {
  let melhor = { du: 0, dv: 0, n: -Infinity };
  for (let du = -alcance; du <= alcance + 1e-9; du += PASSO)
    for (let dv = -alcance; dv <= alcance + 1e-9; dv += PASSO) {
      let s = 0, t = 0;
      for (const b of lista) {
        const m = base(b), w = peso(b);
        s += w * mapa(b.u + m.du + du, b.v + m.dv + dv);
        t += w;
      }
      const n = s / t - 0.002 * Math.hypot(du, dv);
      if (n > melhor.n) melhor = { du, dv, n };
    }
  return melhor;
}

/** Acerta cada bolinha olhando também as vizinhas (o papel se deforma aos poucos). */
function ajustarDePerto(bloco, res, mapa) {
  for (const { alcance, vizinhanca } of [{ alcance: 1.2, vizinhanca: 9 }, { alcance: 0.6, vizinhanca: 6 }]) {
    const novos = bloco.map((b) => {
      const perto = bloco.filter((x) => Math.hypot(x.u - b.u, x.v - b.v) <= 1.5 * vizinhanca);
      const m = melhorDeslocamento(perto, (x) => res[x.i], mapa, alcance, (x) => Math.exp(-((x.u - b.u) ** 2 + (x.v - b.v) ** 2) / vizinhanca ** 2));
      return { du: res[b.i].du + m.du, dv: res[b.i].dv + m.dv };
    });
    bloco.forEach((b, k) => { res[b.i] = novos[k]; });
  }
}

/** Deslocamento esperado num ponto, pela média das bolinhas já alinhadas (as mais próximas valem mais). */
function deslocamentoPerto(c, prontas, res) {
  let s = 0, du = 0, dv = 0;
  for (const b of prontas) {
    const w = 1 / (1 + (b.u - c.u) ** 2 + (b.v - c.v) ** 2) ** 2;
    s += w; du += w * res[b.i].du; dv += w * res[b.i].dv;
  }
  return s ? { du: du / s, dv: dv / s } : { du: 0, dv: 0 };
}
