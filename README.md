# Aplicativos de avaliação (nome provisório)

Cartões-resposta gerados no PC e corrigidos pelo celular, sem internet.
Requisitos: `QG_Requisitos_Aplicativos_de_Avaliacao_v1_1.md` (pasta Documentos_QG do professor).

## Estrutura

- `src/layout.js` — a "planta" do cartão: posição de cada bolinha, em milímetros. O PDF e o leitor usam a mesma planta.
- `src/desenhar-pdf.js` — desenha os cartões em PDF.
- `ferramentas/gerar-cartoes-teste.js` — gera os cartões de teste da semana 1.
- `testes/` — cartões de teste, roteiro de preenchimento e respostas esperadas (só dados fictícios).
- `src/leitor/` — o leitor: acha os seis quadrados pretos, endireita a foto, mede cada bolinha e lê o QR Code.
- `web/` — página do protótipo do leitor (semana 2).
- `testes/preenchimento_real.json` — questões em que o papel ficou diferente do roteiro (vale o papel).

## Gerar os cartões de teste

```
npm install
node ferramentas/gerar-cartoes-teste.js
```

## Testar o leitor

Nas fotos de `testes/fotos` (que ficam só no computador, fora do Git):

```
node ferramentas/testar-leitor.js
```

Opções: `--notas` mostra as medidas das bolinhas; `--girar` testa as fotos de cabeça para baixo;
`--desenho pasta` grava cópias das fotos com o que o leitor encontrou.

No navegador do PC ou do celular (na mesma rede Wi-Fi):

```
node ferramentas/servidor.js
```

e abra o endereço que aparecer.

Nenhum dado real de aluno deve entrar nesta pasta nem no repositório.
