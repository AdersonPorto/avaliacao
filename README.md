# Aplicativos de avaliação (nome provisório)

Cartões-resposta gerados no PC e corrigidos pelo celular, sem internet.
Requisitos: `QG_Requisitos_Aplicativos_de_Avaliacao_v1_1.md` (pasta Documentos_QG do professor).

## Estrutura

- `src/layout.js` — a "planta" do cartão: posição de cada bolinha, em milímetros. O PDF e o leitor usam a mesma planta.
- `src/desenhar-pdf.js` — desenha os cartões em PDF.
- `ferramentas/gerar-cartoes-teste.js` — gera os cartões de teste da semana 1.
- `testes/` — cartões de teste, roteiro de preenchimento e respostas esperadas (só dados fictícios).

## Gerar os cartões de teste

```
npm install
node ferramentas/gerar-cartoes-teste.js
```

Nenhum dado real de aluno deve entrar nesta pasta nem no repositório.
