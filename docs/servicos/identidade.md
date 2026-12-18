# Serviço: identidade

Código: `servicos/identidade`. Porta padrão: 3334. Banco: `central_identidade`.
Decisões: [ADR 0007](../adr/0007-autenticacao-better-auth.md), [ADR 0008](../adr/0008-papeis-e-permissoes.md).

## Responsabilidades

- Better Auth: login, sessões, unidades ("organization"), membros e papéis, convites, limite de tentativas.
- Cadastro por convite (`POST /api/convites/:id/cadastro`).
- Emissão do **token de contexto** (`POST /interno/contexto`) e publicação da chave pública (`GET /interno/jwks`).
- Script de criação de unidade (`npm run cli:criar-unidade`, ver [guias/primeiro-acesso.md](../guias/primeiro-acesso.md)).
- Registro imutável ([ADR 0032](../adr/0032-pedidos-de-titulares.md)): onde vai a lista de pedidos atendidos. Na
  partida, confere que o bucket tem Object Lock e versionamento e não sobe sem eles, como na verificação do banco.
- Pedidos de titulares ([ADR 0032](../adr/0032-pedidos-de-titulares.md)): `GET` e `POST
/api/titulares/identidade/pedidos` (lista e registro), `POST .../pedidos/:id/resposta` (dia do envio da resposta) e
  `GET /api/titulares/identidade/dados` (exportação da conta de acesso e do registro de acesso das sessões). O pedido que elimina apaga a conta (ou só o vínculo com a
  unidade) na hora, copia o registro de acesso para `registro_de_acesso`, publica `titular.eliminacao_pedida` e grava
  a entrada "aceito" no registro imutável, tudo numa transação. São as únicas rotas **protegidas** da identidade: além da chave do gateway, exige o token de contexto, conferido pela
  `GuardaDeContexto` com a chave pública da própria identidade (o gateway troca a sessão pelo token, como faz para
  os outros serviços). Só a diretora (`titular:*`).
- Caixa de saída (`nest_outbox`) e usuário `identidade` no RabbitMQ, que publica em `central.eventos` (é por onde
  sai o `titular.eliminacao_pedida`) e só lê a fila `identidade.eventos` ([eventos](../arquitetura/eventos.md)).
- Andamento dos pedidos: a parte da identidade (a conta) termina com o pedido, e cada outro serviço avisa com
  `titular.eliminacao_concluida`. A tabela `andamento_do_pedido` guarda a data e as contagens de cada serviço. Com os
  quatro, o pedido fica pronto ("Registrar resposta" passa a valer) e a entrada "concluído" vai para a lista de
  pedidos atendidos.

**Só o gateway chama este serviço** (chave do gateway). Exceções sem chave: `/api/saude*` e `/interno/jwks`.

## Cadastro por convite (ameaças consideradas)

| Ameaça                                       | Tratamento                                                                                        |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Alguém cria conta com e-mail de outra pessoa | Sem cadastro aberto; a conta só nasce com o ID secreto do convite, e o e-mail é o do convite      |
| Adivinhar IDs de convite                     | UUID v4 aleatório; mesma resposta para inexistente/expirado/usado; 5 tentativas por minuto por IP |
| Reusar o link                                | Conta já existente → 409 (a pessoa entra e aceita o convite)                                      |
| Convite para papel indevido                  | Better Auth: só quem tem `invitation:create`; administrador não convida diretora                  |
| Link vazado depois de usado                  | Aceitar exige login com o e-mail do convite e e-mail verificado                                   |

## Quem pode editar

Regra confirmada em 02/12/2026 (item "definir quem pode editar" do PDF), testada em
`test/papeis.e2e-spec.ts` e `test/convites.e2e-spec.ts`.

| Ação                                      | Diretora |  Administrador(a)  | Consultora |
| ----------------------------------------- | :------: | :----------------: | :--------: |
| Alterar os dados da unidade (ex.: o nome) |    ✓     |         ✓          |     —      |
| Convidar e remover pessoas                |    ✓     | ✓, exceto diretora |     —      |
| Mudar o papel das pessoas                 |    ✓     | ✓, exceto diretora |     —      |
| Dar ou tirar o papel de diretora          |    ✓     |         —          |     —      |
| Criar ou excluir a unidade                |    —     |         —          |     —      |

- A unidade nunca fica sem diretora: a única diretora não pode deixar de ser diretora nem ser removida.
- A troca de papel vale na próxima requisição (o papel é relido a cada troca de token).
- Unidade nova só pelo script de administração ([guias/primeiro-acesso.md](../guias/primeiro-acesso.md));
  ninguém exclui unidade (rota desligada).
- Ainda não há tela para mudar papel: hoje se remove a pessoa e se convida de novo com o papel novo. A API
  (`/api/auth/organization/update-member-role`) já aplica as regras acima.

## Tabelas

Tabelas do Better Auth (nomes em inglês, como a biblioteca espera): `user`, `session`, `account`,
`verification`, `organization` (unidade), `member`, `invitation`, `rate_limit`. Sem RLS (o login precisa achar
usuário por e-mail antes de existir unidade); acesso sempre pelas regras do Better Auth. Detalhes:
[dados/modelo.md](../dados/modelo.md#identidade).

Tabelas dos pedidos de titulares, com `unidade_id`, RLS com `FORCE` e `GRANT` mínimo
([papéis do banco](../dados/papeis-do-banco.md#permissões-por-tabela-hoje)):

- `pedido_de_titular`: o pedido, só com IDs e datas (sem nome, contato nem texto livre), guardado por 5 anos. Não se
  apaga; só a situação e a resposta mudam;
- `registro_de_acesso`: IDs da conta, IP e horários das sessões de quem teve a conta apagada a pedido (Marco Civil,
  art. 15). A aplicação só insere. Depois de restaurar um backup, `npm run manutencao:restaurar -- --desde <data>`
  refaz os pedidos atendidos ([deploy](../guias/deploy.md#backup-e-restauração)). A manutenção
  (`dist/manutencao/reter.js`, papel `identidade_manutencao`, a cada
  15 minutos) apaga cada linha 6 meses depois do fim da sessão.

## Variáveis de ambiente

Ver [guias/configuracao.md](../guias/configuracao.md#identidade).
