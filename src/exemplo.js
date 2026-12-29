// Prova fictícia, usada pelo botão "Criar dados fictícios" e pelos cartões dos lotes 3 e 4.
import { nomeVersao, pesosIniciais } from "./nota.js";

export function provaFicticia(linhas, codigo, quantidade = 8) {
  const resposta = (l, k) => l.tipo === "numero" ? String((l.questao * 37 + k * 111) % 1000).padStart(3, "0") : l.letras[(l.questao * 3 + (l.questao >> 2) + k) % l.letras.length];
  return {
    nome: linhas.length === 30 ? "Prova fictícia" : `Prova fictícia de ${linhas.length} questões`, codigo, valor: 4, pesos: pesosIniciais(linhas),
    versoes: Array.from({ length: quantidade }, (_, k) => ({ nome: nomeVersao(k), gabarito: Object.fromEntries(linhas.map((l) => [l.questao, resposta(l, k)])) })),
  };
}
