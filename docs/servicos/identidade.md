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

## Variáveis de ambiente

Ver [guias/configuracao.md](../guias/configuracao.md#identidade).
