// Testa o leitor com sombras artificiais: escurece metade do cartão (como a
// sombra do celular ou da mão), com a borda da sombra passando pelas bolinhas.
// Uso: node ferramentas/testar-sombra.js [escurecimento=0.45] [borda_mm=3]
import fs from "node:fs";
import jpeg from "jpeg-js";
import jsQR from "jsqr";
import { lerCartao } from "../src/leitor/ler-cartao.js";

const layout = JSON.parse(fs.readFileSync("testes/layout_T001.json", "utf8"));
const esperadas = JSON.parse(fs.readFileSync("testes/respostas_esperadas.json", "utf8"));
const real = JSON.parse(fs.readFileSync("testes/preenchimento_real.json", "utf8"));
for (const d of real.diferencas) esperadas.cartoes.find((c) => c.cartao === d.cartao).respostas[d.questao] = d.papel;
const fator = Number(process.argv[2] || 0.45);
const bordaMm = Number(process.argv[3] || 3);
const dec = (d, a, b) => jsQR(d, a, b)?.data ?? null;
const detalhar = process.argv.includes("--detalhe");

// sombras: [ângulo da borda em graus, posição da borda em mm a partir do centro do cartão]
const sombras = [[0, -20], [90, 10], [35, 0], [120, -30], [200, 25], [300, 5]];
let tot = 0, certas = 0, comAviso = 0, semAviso = 0, cartoesAviso = 0, leituras = 0, falhas = 0;
for (const f of fs.readdirSync("testes/fotos").filter((f) => f.endsWith(".jpg")).sort()) {
  const raw = jpeg.decode(fs.readFileSync("testes/fotos/" + f), { useTArray: true, maxMemoryUsageInMB: 2048 });
  const base = lerCartao(raw, layout, { decodificarQR: dec });
  const esp = esperadas.cartoes.find((c) => c.cartao === Number(f.match(/cartao(\d+)/)[1]));
  const linha = [];
  for (const [ang, pos] of sombras) {
    // a sombra é definida no cartão (em mm) e levada para a foto pela homografia inversa aproximada:
    // para cada pixel da foto, acha o ponto do cartão com uma busca pelo mapeamento dos cantos
    const img = { data: new Uint8ClampedArray(raw.data), width: raw.width, height: raw.height };
    const a = (ang * Math.PI) / 180, nx = Math.cos(a), ny = Math.sin(a);
    const cu = layout.largura / 2, cv = layout.altura / 2;
    // inversa: amostra o cartão numa grade e pinta a foto (suficiente para o teste)
    const passo = 0.25; // mm
    const [x0, y0] = base.H(0, 0), [x1, y1] = base.H(passo, 0);
    const pxmm = Math.hypot(x1 - x0, y1 - y0) / passo;
    const raio = Math.ceil(pxmm * passo * 0.75) + 1;
    for (let u = -8; u <= layout.largura + 8; u += passo) {
      for (let v = -8; v <= layout.altura + 8; v += passo) {
        const d = (u - cu) * nx + (v - cv) * ny - pos;
        const t = Math.min(1, Math.max(0, (d + bordaMm / 2) / bordaMm)); // 0 = luz, 1 = sombra
        if (t <= 0) continue;
        const k = 1 - (1 - fator) * t;
        const [x, y] = base.H(u, v);
        for (let yy = Math.round(y) - raio; yy <= Math.round(y) + raio; yy++) {
          for (let xx = Math.round(x) - raio; xx <= Math.round(x) + raio; xx++) {
            if (xx < 0 || yy < 0 || xx >= img.width || yy >= img.height) continue;
            const i = (yy * img.width + xx) * 4;
            if (img.data[i + 3] === 254) continue; // já escurecido
            img.data[i] = raw.data[i] * k; img.data[i + 1] = raw.data[i + 1] * k; img.data[i + 2] = raw.data[i + 2] * k;
            img.data[i + 3] = 254;
          }
        }
      }
    }
    const r = lerCartao(img, layout, { decodificarQR: dec });
    leituras++;
    if (!r.ok || !r.qr) { falhas++; linha.push(r.ok ? "semQR" : "semQuad"); continue; }
    const av = new Set(r.avisos.map((x) => String(x.questao)));
    if (r.avisos.length) cartoesAviso++;
    let sa = 0, ca = 0;
    const conf = (rot, lido, certo) => { tot++; if (lido === certo) certas++; else if (av.has(rot)) { comAviso++; ca++; } else { semAviso++; sa++; if (detalhar) console.log("   ", f, ang, rot, lido, "≠", certo); } };
    conf("versao", r.versao, esp.versao);
    for (const [q, v] of Object.entries(esp.respostas)) conf(q, r.respostas[q], v);
    linha.push(`${r.avisos.length}av${ca ? "/" + ca + "dif" : ""}${sa ? "/" + sa + "ERRO" : ""}`);
  }
  console.log(f.padEnd(32), linha.join(" "));
}
console.log(`\nsombra ${fator}, borda ${bordaMm} mm: ${leituras} leituras, ${falhas} sem leitura, cartões com aviso ${cartoesAviso} (${Math.round((100 * cartoesAviso) / leituras)}%)`);
console.log(`respostas ${tot}: certas ${certas}, diferentes com aviso ${comAviso}, ERRADAS SEM AVISO ${semAviso}`);
