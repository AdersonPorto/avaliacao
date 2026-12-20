// Depuração: lista as manchas que o leitor considera candidatas a quadrado preto.
import fs from "node:fs";
import jpeg from "jpeg-js";
import { cinzaReduzido, candidatosMarcador } from "../src/leitor/marcadores.js";
const f = process.argv[2];
const raw = jpeg.decode(fs.readFileSync("D:/Projetos/Avaliacao/testes/fotos/" + f), { useTArray: true, maxMemoryUsageInMB: 2048 });
const red = cinzaReduzido(raw, 1000);
console.log(red.w, red.h);
for (const c of candidatosMarcador(red)) console.log(c.x.toFixed(0), c.y.toFixed(0), c.area, c.contraste.toFixed(2), c.pontas.toFixed(2), c.alongamento.toFixed(2));
