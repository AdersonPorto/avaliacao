// Servidor simples para abrir o protótipo do leitor no navegador do PC ou do celular
// (na mesma rede Wi-Fi). Uso: node ferramentas/servidor.js  e abra o endereço mostrado.
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const raiz = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "..");
const porta = Number(process.env.PORT) || 8080;
const tipos = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".jpg": "image/jpeg",
  ".png": "image/png",
};
// só estas pastas ficam acessíveis (as fotos de teste não são servidas)
const permitidas = ["web/", "src/", "testes/layout_", "testes/respostas_esperadas.json", "testes/preenchimento_real.json", "testes/lote2/respostas_esperadas.json", "testes/lote3/respostas_esperadas.json", "testes/lote4/respostas_esperadas.json", "index.html"];

http
  .createServer((req, res) => {
    let rel = decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/^\/+/, "");
    if (rel === "") { res.writeHead(302, { Location: "/web/" }); return res.end(); }
    if (rel.endsWith("/")) rel += "index.html";
    const arq = path.join(raiz, rel);
    if (!arq.startsWith(raiz) || !permitidas.some((p) => rel.startsWith(p)) || !fs.existsSync(arq)) {
      res.writeHead(404); return res.end("não encontrado");
    }
    res.writeHead(200, { "Content-Type": tipos[path.extname(arq)] || "application/octet-stream", "Cache-Control": "no-store" });
    fs.createReadStream(arq).pipe(res);
  })
  .listen(porta, "0.0.0.0", () => {
    console.log(`Leitor protótipo: http://localhost:${porta}/web/`);
    for (const lista of Object.values(os.networkInterfaces()))
      for (const a of lista || [])
        if (a.family === "IPv4" && !a.internal) console.log(`No celular (mesma rede Wi-Fi): http://${a.address}:${porta}/web/`);
  });
