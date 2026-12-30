# Aplicativos de avaliação (nome provisório)

Cartões-resposta gerados no PC e corrigidos pelo celular, sem internet.
Requisitos: `QG_Requisitos_Aplicativos_de_Avaliacao_v1_1.md` (pasta Documentos_QG do professor).

## Estrutura

- `src/layout.js` — a "planta" do cartão: posição de cada bolinha, em milímetros. O PDF e o leitor usam a mesma planta.
- `src/desenhar-pdf.js` — desenha os cartões em PDF.
- `ferramentas/gerar-cartoes-teste.js` — gera os cartões de teste da semana 1.
- `ferramentas/gerar-lote2.js` — gera o lote 2 (30 cartões novos para o ponto de controle da leitura), em `testes/lote2/`.
- `testes/` — cartões de teste, roteiro de preenchimento e respostas esperadas (só dados fictícios).
- `src/leitor/` — o leitor: acha os seis quadrados pretos, endireita a foto, acha cada bolinha impressa (mesmo com o papel ondulado ou amassado, `alinhar.js`), mede cada uma e lê o QR Code.
- `web/` — página do leitor: fotos escolhidas (semana 2) e câmera ao vivo com captura automática (semana 3, `web/camera.js`).
- `web/guardar.js` — guarda as leituras no próprio aparelho (IndexedDB), com a imagem do cartão endireitado para a revisão
  das dúvidas. Recarregar ou fechar a página não apaga; "Apagar esta leitura", "Apagar todas" ou limpar os dados do site
  no navegador apagam. Cada navegador tem a sua lista. No iPhone, o Safari pode apagar tudo após 7 dias sem uso do site.
  Ainda não há criptografia: só dados fictícios.
- `src/nota.js` — regras da nota: pontos por formato de questão, valor da prova e gabarito de cada tipo de prova (A a Z).
- `src/revisao.js` e `web/revisao.js` — revisão das dúvidas: o professor confirma ou corrige as marcas lidas com aviso, e a
  nota só deixa de ser provisória depois disso. O que o leitor leu fica guardado ao lado da decisão.
- `src/qr.js` — o texto do QR Code, que também diz quantos tipos de prova o cartão tem. `src/modelos.js` guarda os modelos: T001 (30 questões) e T040 (40 questões).
- `ferramentas/gerar-lote4.js` — gera o lote 4 (tipo de prova no final e 40 questões), em `testes/lote4/`.
- `web/cadastro.js` e `web/notas.js` — telas de turmas, provas e notas. O cadastro fica no aparelho (`web/banco.js`), como as leituras.
- `src/relatorio.js` e `web/relatorios.js` — relatórios da turma: acertos, erros e brancos de cada questão, alternativas marcadas
  em cada tipo de prova e a lista de notas em CSV. Respostas com dúvida pendente ficam fora das porcentagens.
- `src/planilha.js` e `web/planilha.js` — lançamento na planilha da escola por copiar e colar: o professor cola as linhas da
  planilha, confere os pares e cola de volta só as notas. O andamento fica guardado no aparelho
  por até um dia (a página pode fechar enquanto o professor está na planilha). Nada é enviado.
  No computador, a mesma tela também abre uma lista de notas em CSV mandada por "Enviar lista de notas".
- `src/sorteio.js` — sorteia os códigos de provas e alunos, para dois computadores não criarem os mesmos.
- `src/alunos.js` — lista de alunos: lê os nomes colados e sorteia o ID de cada um (5 letras e números). O ID não muda ao corrigir
  o nome ou a chamada. A matrícula não é usada.
- `src/cartoes.js` e `web/gerar.js` — tela "Gerar cartões": o PDF dos cartões de uma turma, dois por folha A4, feito no próprio
  navegador. O programa sorteia o código da prova, e a primeira letra diz o modelo: `P` tem 30 questões e `Q` tem 40 (`src/modelos.js`). Assim, o celular lê
  o cartão sem ter a prova cadastrada. Código e ID do aluno somam até 9 letras, para o QR Code continuar no tamanho testado.
- `src/envio.js` e `web/enviar.js` — "Enviar ao computador": um arquivo com as leituras e as imagens dos cartões, que o
  computador abre em "Abrir leituras do celular". Abrir o mesmo arquivo duas vezes não repete leituras.
- `web/vendor/` — bibliotecas usadas pela página: jsQR, qrcode-generator e jsPDF (este só é baixado ao gerar cartões).
- `ferramentas/gerar-lote3.js` — gera o lote 3 (4 cartões com tipos de prova de A a H e a nota esperada), em `testes/lote3/`.
- `testes/preenchimento_real.json` — questões em que o papel ficou diferente do roteiro (vale o papel).

## Gerar os cartões de teste

```
npm install
node ferramentas/gerar-cartoes-teste.js
```

## Testar as regras da nota, os relatórios e a planta do cartão

```
npm test
```

## Testar o leitor

Nas fotos de `testes/fotos` (que ficam só no computador, fora do Git):

```
node ferramentas/testar-leitor.js
```

Opções: `--notas` mostra as medidas das bolinhas; `--girar` testa as fotos de cabeça para baixo;
`--desenho pasta` grava cópias das fotos com o que o leitor encontrou.

Outros testes: `node ferramentas/testar-deteccao.js` (busca rápida dos quadrados, a da câmera ao vivo) e
`node ferramentas/testar-resolucao.js 1280` (leitura com as fotos reduzidas ao tamanho de um quadro de vídeo) e
`node ferramentas/testar-sombra.js 0.45 3` (sombras artificiais: escurecimento e largura da borda da sombra em mm).

Nas fotos do lote 2 (também fora do Git):

```
node ferramentas/testar-lote2.js pasta-das-fotos
```

Opções: `--lado 1280` reduz as fotos ao tamanho de um quadro de vídeo; `--detalhe` mostra os avisos; números no
final escolhem os cartões.

## Usar no celular

A página publicada fica em https://adersonporto.github.io/avaliacao/ e se atualiza sozinha a cada envio ao GitHub.
A câmera ao vivo só funciona em endereço https.

No navegador do PC ou do celular (na mesma rede Wi-Fi), sem publicar:

```
node ferramentas/servidor.js
```

e abra o endereço que aparecer. Para testar a câmera ao vivo no PC, sem câmera, abra o endereço com `?simular`
no final (ex.: `http://localhost:8080/web/?simular`): o botão "Abrir câmera" pede fotos e finge uma câmera com elas.

Nenhum dado real de aluno deve entrar nesta pasta nem no repositório.
