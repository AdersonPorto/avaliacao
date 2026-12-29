// Prova fictícia, usada pelo botão "Criar dados fictícios" e pelos cartões do lote 3.
import { nomeVersao, pesosIniciais } from "./nota.js";

export function provaFicticia(linhas, codigo, quantidade = 8) {
  const resposta = (l, k) => l.tipo === "numero" ? String((l.questao * 37 + k * 111) % 1000).padStart(3, "0") : l.letras[(l.questao * 3 + (l.questao >> 2) + k) % l.letras.length];
  return {
    nome: "Prova fictícia", codigo, valor: 4, pesos: pesosIniciais(linhas),
    versoes: Array.from({ length: quantidade }, (_, k) => ({ nome: nomeVersao(k), gabarito: Object.fromEntries(linhas.map((l) => [l.questao, resposta(l, k)])) })),
  };
}
