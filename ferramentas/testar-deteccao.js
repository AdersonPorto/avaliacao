// Testa a busca rápida do cartão (a da câmera ao vivo) em todas as fotos de teste,
// com a foto reduzida ao tamanho de um quadro de vídeo.
// Uso: node ferramentas/testar-deteccao.js [lado]
import fs from "node:fs";
import path from "node:path";
import jpeg from "jpeg-js";
import { acharCartao } from "../src/leitor/marcadores.js";

const raiz = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "..");
const layout = JSON.parse(fs.readFileSync(path.join(raiz, "testes/layout_T001.json"), "utf8"));
const lado = Number(process.argv[2] || 640);
const pasta = path.join(raiz, "testes/fotos");
let ok = 0, total = 0;
for (const f of fs.readdirSync(pasta).filter((f) => /\.jpe?g$/i.test(f)).sort()) {
  const raw = jpeg.decode(fs.readFileSync(path.join(pasta, f)), { useTArray: true, maxMemoryUsageInMB: 2048 });
  // reduz a foto ao tamanho de um quadro de vídeo (1280 px), como a câmera entrega
  const esc = 1280 / Math.max(raw.width, raw.height);
  const w = Math.round(raw.width * esc), h = Math.round(raw.height * esc);
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (Math.floor(y / esc) * raw.width + Math.floor(x / esc)) * 4, j = (y * w + x) * 4;
    data[j] = raw.data[i]; data[j + 1] = raw.data[i + 1]; data[j + 2] = raw.data[i + 2]; data[j + 3] = 255;
  }
  const t0 = performance.now();
  const r = acharCartao({ data, width: w, height: h }, layout, lado);
  const ms = (performance.now() - t0).toFixed(0);
  total++;
  if (r && r.achados === 6) ok++;
  console.log(`${f.padEnd(34)} ${r ? r.achados + " quadrados" : "não achou"}  ${ms} ms`);
}
console.log(`\n${ok} de ${total} com os seis quadrados (lado ${lado} px)`);
