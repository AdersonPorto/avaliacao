// Roda o leitor com as fotos reduzidas a um tamanho de vídeo (ex.: 1280 px no lado maior),
// para conferir se a câmera ao vivo lê tão bem quanto as fotos.
// Uso: node ferramentas/testar-resolucao.js 1280
import fs from "node:fs"; import path from "node:path"; import jpeg from "jpeg-js"; import jsQR from "jsqr";
import { lerCartao } from "../src/leitor/ler-cartao.js";
const layout = JSON.parse(fs.readFileSync("testes/layout_T001.json", "utf8"));
const esperadas = JSON.parse(fs.readFileSync("testes/respostas_esperadas.json", "utf8"));
const real = JSON.parse(fs.readFileSync("testes/preenchimento_real.json", "utf8"));
for (const d of real.diferencas) esperadas.cartoes.find((c) => c.cartao === d.cartao).respostas[d.questao] = d.papel;
const alvo = Number(process.argv[2]);
let erros = 0, semQR = 0, falhas = 0, avisos = 0;
for (const f of fs.readdirSync("testes/fotos").filter((f) => f.endsWith(".jpg")).sort()) {
  const raw = jpeg.decode(fs.readFileSync("testes/fotos/" + f), { useTArray: true, maxMemoryUsageInMB: 2048 });
  const esc = alvo / Math.max(raw.width, raw.height);
  const w = Math.round(raw.width * esc), h = Math.round(raw.height * esc);
  const data = new Uint8ClampedArray(w * h * 4);
  // média de blocos (como o redimensionamento do navegador)
  const k = Math.max(1, Math.floor(1 / esc));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s0 = 0, s1 = 0, s2 = 0, n = 0;
    const x0 = Math.floor(x / esc), y0 = Math.floor(y / esc);
    for (let yy = y0; yy < Math.min(raw.height, y0 + k); yy++) for (let xx = x0; xx < Math.min(raw.width, x0 + k); xx++) {
      const i = (yy * raw.width + xx) * 4; s0 += raw.data[i]; s1 += raw.data[i + 1]; s2 += raw.data[i + 2]; n++;
    }
    const j = (y * w + x) * 4; data[j] = s0 / n; data[j + 1] = s1 / n; data[j + 2] = s2 / n; data[j + 3] = 255;
  }
  const r = lerCartao({ data, width: w, height: h }, layout, { decodificarQR: (d, a, b) => jsQR(d, a, b)?.data ?? null });
  if (!r.ok) { falhas++; console.log(f, "FALHOU"); continue; }
  if (!r.qr) semQR++;
  const esp = esperadas.cartoes.find((c) => c.cartao === Number(f.match(/cartao(\d+)/)[1]));
  const av = new Set(r.avisos.map((a) => String(a.questao)));
  if (r.avisos.length) avisos++;
  const errs = [];
  if (r.versao !== esp.versao && !av.has("versao")) errs.push("versao");
  for (const [q, v] of Object.entries(esp.respostas)) if (r.respostas[q] !== v && !av.has(q)) errs.push(`${q}:${r.respostas[q]}≠${v}`);
  erros += errs.length;
  if (errs.length || !r.qr) console.log(f, r.qr ? "" : "SEM QR", errs.join(" "));
}
console.log(`lado ${alvo}: falhas ${falhas}, sem QR ${semQR}, erros sem aviso ${erros}, cartões com aviso ${avisos}`);
