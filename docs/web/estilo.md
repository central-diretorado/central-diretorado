# Web: estilo e regras de tela

## Visual

Cores e medidas do protótipo em PDF, como variáveis CSS em `apps/web/src/app/globals.css` (o app usa as
mesmas em `apps/mobile/lib/tema.ts`). Componentes base em `apps/web/src/componentes/ui.module.css`:
cartões de indicador, tabelas com cabeçalho rosa, chips de status, botões, formulários.

- Barra lateral ameixa com os 11 módulos do PDF; os que ainda não existem aparecem como "em breve".
- Responsivo: abaixo de 900 px a barra vira um menu recolhível; abaixo de 720 px colunas secundárias das
  tabelas somem (`ui.colunaOpcional`).
- Tabela sempre dentro de `ui.envoltorioTabela`: se não couber, ela rola dentro do cartão e nunca alarga a
  página. Célula com texto digitado por pessoas (nome, e-mail, descrição) leva `ui.textoLivre`, que quebra
  em qualquer ponto. Rótulos curtos (papel, status) ficam sem ela, para não quebrarem no meio da palavra.
- **Cabeçalho ordenável** (`componentes/CabecalhoOrdenavel.tsx`): o título da coluna é um link que põe `ordenarPor` e
  `sentido` na URL, e quem ordena é a API, na base inteira ([lista e ordenação](../api/referencia.md#listas-paginação-e-ordenação)).
  A coluna que a lista já segue (a ordem de sempre, o `padrao` do `lerOrdenacao`) aparece com a seta, e clicar nela
  inverte o sentido; outra coluna começa crescente. Mudar a ordem volta à primeira página; a paginação e o
  formulário de filtros (`CamposDaOrdenacao`) mantêm a ordem. Funciona sem JavaScript. A tela lê a URL com
  `lerOrdenacao` (`lib/ordenacao.ts`) e a lista de colunas do contrato: valor desconhecido vira a ordem de sempre,
  sem erro na tela.
- Texto digitado dentro de flex ou grid (título do perfil, valores de `ui.definicoes`) usa
  `overflow-wrap: anywhere`. No resto da página vale a base `break-word` do `globals.css`.
- Impressão: o layout da área logada esconde o menu e o topo (`@media print` em `layout.module.css`). Numa
  página feita para imprimir, como a declaração de dados de uma titular, o que é só para a tela (botões, avisos
  para quem usa o sistema) leva uma classe que some na impressão.

## Regras (segurança)

- **Sem `style={{...}}`, `<script>` inline ou `dangerouslySetInnerHTML`**: a CSP com nonce bloqueia estilos
  e scripts inline ([ADR 0010](../adr/0010-web-nextjs-mesmo-dominio.md)). Use CSS Modules.
- Dados de usuário sempre como **texto** (React já escapa). Nunca monte HTML com dados.
- Leitura de dados nas páginas pelo **servidor** (`lib/api-servidor.ts`); formulários com `enviarParaApi`
  (`lib/api-cliente.ts`). Nunca chame serviços internos direto do navegador.
- Valide formulários com o schema de `@central/contratos` antes de enviar (a API valida de novo). O `z` também
  vem de lá, nunca de `zod`: lá o Zod já está em português e sem `eval`, que a CSP bloquearia
  ([ADR 0020](../adr/0020-zod-sem-compilacao.md)).
- Eventos com função assíncrona: `aoEvento(...)` (`lib/formulario.ts`); leitura de `FormData` com
  `textoDoFormulario` (campo de texto adulterado para arquivo vira vazio).
- Mostrar/esconder ações por papel (`sessao.pode(...)`) é só conveniência: a API decide.

- **Telefone** usa `componentes/CampoDeTelefone.tsx`: a máscara "(11) 91234-5678" aparece na digitação
  (`mascararTelefone`, de `@central/contratos`, a mesma do app), e o schema guarda só os dígitos (10 ou 11). O código
  do país ("5511912345678", "+55 11 ...") só sai na colagem do número inteiro, pelo evento `paste`
  (`mascararTelefoneColado`); na digitação nenhum dígito sai. Para mostrar um telefone guardado, use
  `formatarTelefone`.

## Acessibilidade

Campos com rótulo ligado e erro anunciado (`componentes/Campo.tsx`), foco visível, `aria-current` no menu,
textos alternativos. O cabeçalho ordenável marca a coluna ordenada com `aria-sort`, e a seta tem um texto para
leitor de tela. O lint aplica regras `jsx-a11y`.
