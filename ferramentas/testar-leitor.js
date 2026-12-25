// Roda o leitor em todas as fotos de testes/fotos e compara com as respostas esperadas.
// Uso: node ferramentas/testar-leitor.js [--notas] [--desenho pasta]
import fs from "node:fs";
import path from "node:path";
import jpeg from "jpeg-js";
import jsQR from "jsqr";
import { lerCartao } from "../src/leitor/ler-cartao.js";

const raiz = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "..");
const layout = JSON.parse(fs.readFileSync(path.join(raiz, "testes/layout_T001.json"), "utf8"));
const esperadas = JSON.parse(fs.readFileSync(path.join(raiz, "testes/respostas_esperadas.json"), "utf8"));
const real = JSON.parse(fs.readFileSync(path.join(raiz, "testes/preenchimento_real.json"), "utf8"));
for (const d of real.diferencas) esperadas.cartoes.find((c) => c.cartao === d.cartao).respostas[d.questao] = d.papel;

const args = process.argv.slice(2);
const mostrarNotas = args.includes("--notas");
const girar = args.includes("--girar"); // testa a foto de cabeça para baixo
const pastaDesenho = args.includes("--desenho") ? args[args.indexOf("--desenho") + 1] : null;
const filtro = args.find((a) => !a.startsWith("--") && a !== pastaDesenho);

const pasta = path.join(raiz, "testes/fotos");
const fotos = fs.readdirSync(pasta).filter((f) => /\.jpe?g$/i.test(f) && (!filtro || f.includes(filtro))).sort();
const decodificarQR = (data, w, h) => jsQR(data, w, h)?.data ?? null;

let totalQ = 0, certas = 0, erradasComAviso = 0, erradasSemAviso = 0, cartoesComAviso = 0, falhas = 0;
const notas = [];
for (const f of fotos) {
  const n = Number(f.match(/cartao(\d+)/)[1]);
  const esp = esperadas.cartoes.find((c) => c.cartao === n);
  const raw = jpeg.decode(fs.readFileSync(path.join(pasta, f)), { useTArray: true, maxMemoryUsageInMB: 2048 });
  if (girar) {
    const px = new Uint32Array(raw.data.buffer, raw.data.byteOffset, raw.width * raw.height);
    px.reverse();
  }
  const t0 = Date.now();
  const r = lerCartao(raw, layout, { decodificarQR });
  const ms = Date.now() - t0;
  if (!r.ok) { falhas++; console.log(`${f.padEnd(34)} FALHOU: ${r.erro}`); continue; }
  const problemas = [];
  const comAviso = new Set(r.avisos.map((a) => String(a.questao)));
  const conferir = (rotulo, lido, esperado) => {
    totalQ++;
    if (lido === esperado) { certas++; return; }
    if (comAviso.has(rotulo)) { erradasComAviso++; problemas.push(`${rotulo}: leu "${lido}", era "${esperado}" (com aviso)`); }
    else { erradasSemAviso++; problemas.push(`${rotulo}: leu "${lido}", era "${esperado}" *** SEM AVISO ***`); }
  };
  conferir("qr", r.qr ?? "(não leu)", esp.qr);
  conferir("versao", r.versao, esp.versao);
  for (const [q, v] of Object.entries(esp.respostas)) conferir(q, r.respostas[q], v);
  if (r.avisos.length) cartoesComAviso++;
  const av = r.avisos.map((a) => `${a.questao} (${a.motivo})`).join("; ");
  console.log(`${f.padEnd(34)} ${problemas.length ? "DIVERGE" : "ok     "} ${ms} ms${av ? "  avisos: " + av : ""}`);
  for (const p of problemas) console.log("    " + p);
  if (mostrarNotas) {
    for (const b of r.bolinhas) {
      const q = String(b.questao);
      let e = q === "versao" ? esp.versao : esp.respostas[q];
      let marcada;
      if (b.coluna) marcada = (e || "")[["C", "D", "U"].indexOf(b.coluna)] === b.valor;
      else marcada = (e || "").includes(b.valor);
      notas.push({ f, q, c: b.coluna || "", v: b.valor, nota: b.nota, anel: b.anel, risco: Math.min(...b.pernas), marcada });
    }
  }
  if (pastaDesenho) desenhar(raw, r, path.join(pastaDesenho, f));
}
console.log(`\nQuestões conferidas: ${totalQ}. Certas: ${certas}. Erradas com aviso: ${erradasComAviso}. ERRADAS SEM AVISO: ${erradasSemAviso}.`);
console.log(`Fotos: ${fotos.length}. Sem leitura: ${falhas}. Com algum aviso: ${cartoesComAviso}.`);
if (mostrarNotas) {
  const med = {};
  for (const f of new Set(notas.map((x) => x.f))) {
    const v = notas.filter((x) => x.f === f).map((x) => x.nota).sort((a, b) => a - b);
    med[f] = v[Math.floor(v.length / 2)];
  }
  const rel = (x) => x.nota - med[x.f];
  const mr = notas.filter((x) => x.marcada).map(rel).sort((a, b) => a - b);
  const vr = notas.filter((x) => !x.marcada).map(rel).sort((a, b) => a - b);
  console.log(`Relativo à mediana do cartão: marcadas a partir de ${mr.slice(0, 6).map((x) => x.toFixed(2)).join(" ")}; vazias até ${vr.slice(-6).map((x) => x.toFixed(2)).join(" ")}`);
  console.log("Mediana por foto: " + Object.entries(med).map(([f, m]) => `${f.replace(/\.jpg$/, "")} ${m.toFixed(3)}`).join(", "));
  const an = notas.filter((x) => x.marcada || x.nota > 0.3).sort((a, b) => b.risco - a.risco).slice(0, 10);
  console.log("Mais cara de X (perna mais fraca): " + an.map((x) => `${x.f} q${x.q}${x.c} ${x.v} ${x.marcada ? "" : "(riscada) "}${x.risco.toFixed(2)}`).join("; "));
  const m = notas.filter((x) => x.marcada).map((x) => x.nota).sort((a, b) => a - b);
  const v = notas.filter((x) => !x.marcada).map((x) => x.nota).sort((a, b) => a - b);
  console.log(`Marcadas: menor nota ${m.slice(0, 8).map((x) => x.toFixed(2)).join(" ")}`);
  console.log(`Vazias:   maior nota ${v.slice(-8).map((x) => x.toFixed(2)).join(" ")}`);
  const piores = [...notas.filter((x) => x.marcada).sort((a, b) => a.nota - b.nota).slice(0, 10), ...notas.filter((x) => !x.marcada).sort((a, b) => b.nota - a.nota).slice(0, 10)];
  for (const x of piores) console.log(`  ${x.marcada ? "marcada" : "vazia  "} ${x.f} q${x.q}${x.c} ${x.v}: nota ${x.nota.toFixed(2)} anel ${x.anel.toFixed(2)}`);
}

function desenhar(raw, r, saida) {
  const d = Buffer.from(raw.data);
  const ponto = (x, y, cor, rad) => {
    for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
      if (Math.abs(dx * dx + dy * dy - rad * rad) > rad * 2) continue;
      const xi = Math.round(x + dx), yi = Math.round(y + dy);
      if (xi < 0 || yi < 0 || xi >= raw.width || yi >= raw.height) continue;
      const i = (yi * raw.width + xi) * 4;
      d[i] = cor[0]; d[i + 1] = cor[1]; d[i + 2] = cor[2];
    }
  };
  for (const m of r.marcadores) ponto(m.x, m.y, [255, 0, 0], 20);
  for (const b of r.bolinhas) ponto(b.x, b.y, b.rel >= 0.16 ? [0, 200, 0] : b.rel >= 0.055 ? [255, 160, 0] : [255, 0, 255], 9);
  fs.mkdirSync(path.dirname(saida), { recursive: true });
  fs.writeFileSync(saida, jpeg.encode({ data: d, width: raw.width, height: raw.height }, 80).data);
}
