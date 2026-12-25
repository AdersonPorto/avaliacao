// Confere o leitor nas fotos do lote 2 (cartaoNN.jpg, cartaoNN_original.jpg, cartaoNN_copia.jpg).
// As fotos ficam fora do Git. Uso:
//   node ferramentas/testar-lote2.js pasta-das-fotos [--lado 1280] [--detalhe] [números dos cartões]
// --lado reduz a foto ao tamanho de um quadro de vídeo; --detalhe mostra os avisos.
import fs from "node:fs";
import path from "node:path";
import jpeg from "jpeg-js";
import jsQR from "jsqr";
import { lerCartao } from "../src/leitor/ler-cartao.js";

const raiz = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "..");
const ler = (f) => JSON.parse(fs.readFileSync(path.join(raiz, f), "utf8"));
const layout = ler("testes/layout_T001.json");
const esperadas = ler("testes/lote2/respostas_esperadas.json");

const args = process.argv.slice(2);
const pasta = args.shift();
const detalhe = args.includes("--detalhe");
const lado = args.includes("--lado") ? Number(args.splice(args.indexOf("--lado"), 2)[1]) : 0;
const so = args.filter((a) => /^\d+$/.test(a)).map(Number);

const t = { fotos: 0, total: 0, certas: 0, comAviso: 0, semAviso: 0, falhas: 0, semQR: 0 };
for (const f of fs.readdirSync(pasta).filter((f) => /^cartao\d+.*\.jpe?g$/i.test(f)).sort()) {
  const n = Number(f.match(/\d+/)[0]);
  if (so.length && !so.includes(n)) continue;
  const esp = esperadas.cartoes.find((c) => c.cartao === 100 + n);
  let img = jpeg.decode(fs.readFileSync(path.join(pasta, f)), { useTArray: true, maxMemoryUsageInMB: 2048 });
  if (lado) img = reduzir(img, lado);
  const t0 = performance.now();
  const r = lerCartao(img, layout, { decodificarQR: (d, w, h) => jsQR(d, w, h)?.data ?? null });
  const ms = Math.round(performance.now() - t0);
  t.fotos++;
  if (!r.ok) { t.falhas++; console.log(`${f}: FALHOU, ${r.erro}`); continue; }
  if (r.qr !== esp.qr) t.semQR++;
  const comAviso = new Map(r.avisos.map((a) => [String(a.questao), a.motivo]));
  const problemas = [];
  let certas = 0;
  for (const [q, v] of [["versao", esp.versao], ...Object.entries(esp.respostas)]) {
    const lido = q === "versao" ? r.versao : r.respostas[q];
    t.total++;
    if (lido === v) { certas++; continue; }
    comAviso.has(q) ? t.comAviso++ : t.semAviso++;
    problemas.push(`${q}: leu "${lido}", era "${v}" ${comAviso.has(q) ? `(aviso: ${comAviso.get(q)})` : "*** SEM AVISO ***"}`);
  }
  t.certas += certas;
  const desvio = Math.max(...r.bolinhas.map((b) => Math.hypot(b.du ?? 0, b.dv ?? 0)));
  console.log(`${f.padEnd(24)} ${esp.cenario.padEnd(32)} ${certas}/31  avisos ${r.avisos.length}  desvio ${desvio.toFixed(1)} mm  ${ms} ms${r.qr === esp.qr ? "" : "  SEM QR"}`);
  for (const p of problemas) console.log("    " + p);
  if (detalhe && r.avisos.length) console.log("    avisos: " + r.avisos.map((a) => `${a.questao} (${a.motivo})`).join("; "));
}
console.log(`${t.fotos} fotos, ${t.falhas} sem leitura, ${t.semQR} sem QR Code. ${t.certas} de ${t.total} certas, ${t.comAviso} erradas com aviso, ${t.semAviso} ERRADAS SEM AVISO.`);

/** Reduz a imagem pela média dos pontos, como a câmera de vídeo. */
function reduzir(raw, alvo) {
  const e = alvo / Math.max(raw.width, raw.height);
  if (e >= 1) return raw;
  const width = Math.round(raw.width * e), height = Math.round(raw.height * e), k = Math.floor(1 / e);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const x0 = Math.floor(x / e), y0 = Math.floor(y / e), j = (y * width + x) * 4;
    for (let c = 0; c < 3; c++) {
      let s = 0;
      for (let b = 0; b < k; b++) for (let a = 0; a < k; a++) s += raw.data[((y0 + b) * raw.width + x0 + a) * 4 + c];
      data[j + c] = s / (k * k);
    }
    data[j + 3] = 255;
  }
  return { data, width, height };
}
