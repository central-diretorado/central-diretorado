# Referência da API

Base: o domínio da web (`https://<domínio>/api`; em desenvolvimento `http://localhost:3000/api`, que o Next
encaminha ao gateway). Tudo em JSON. Erros em Problem Details: [erros.md](erros.md).
Os schemas de entrada e saída estão em `packages/contratos` (fonte da verdade).

## Autenticação (`/api/auth/*`, Better Auth)

| Método e rota                                   | Para quê                                                     |
| ----------------------------------------------- | ------------------------------------------------------------ |
| `POST /api/auth/sign-in/email`                  | Entrar (`{ email, password }`); devolve cookie de sessão     |
| `POST /api/auth/sign-out`                       | Sair (revoga a sessão)                                       |
| `GET /api/auth/get-session`                     | Sessão atual (`null` se não houver)                          |
| `POST /api/auth/reset-password`                 | Definir senha com o token do link (`{ newPassword, token }`) |
| `POST /api/auth/change-password`                | Trocar a senha logado                                        |
| `GET /api/auth/organization/list`               | Unidades da pessoa                                           |
| `POST /api/auth/organization/set-active`        | Escolher a unidade ativa (`{ organizationId }`)              |
| `GET /api/auth/organization/get-active-member`  | Papel na unidade ativa                                       |
| `GET /api/auth/organization/list-members`       | Membros (exige `equipe:ler`)                                 |
| `POST /api/auth/organization/invite-member`     | Convidar (`{ email, role, organizationId }`)                 |
| `GET /api/auth/organization/list-invitations`   | Convites da unidade (exige `equipe:ler`)                     |
| `POST /api/auth/organization/cancel-invitation` | Cancelar convite                                             |
| `POST /api/auth/organization/accept-invitation` | Aceitar convite (logado com o e-mail convidado)              |
| `POST /api/auth/organization/remove-member`     | Remover acesso de alguém                                     |

Rotas desligadas (404): `sign-up/email`, `organization/create`, `organization/delete`, `update-session` e,
sem e-mail configurado, `request-password-reset`. Lista completa do Better Auth:
documentação da biblioteca (plugin de organização).

## Convites

`POST /api/convites/{id}/cadastro` — sem login. Corpo `{ nome, senha }` (objeto estrito). Respostas: `201 { email }`,
`400 VALIDACAO`, `404 CONVITE_INVALIDO`, `409 CONTA_EXISTENTE`, `429`.

## Consultoras

Todas exigem sessão e unidade ativa (o gateway troca por token de contexto).

| Método e rota                                                                                   | Permissão             | Resposta                                        |
| ----------------------------------------------------------------------------------------------- | --------------------- | ----------------------------------------------- |
| `GET /api/consultoras?busca=&status=&situacao=ativas\|arquivadas\|todas&pagina=&tamanhoPagina=` | `consultora:ler`      | `Pagina<Consultora>` (máx. 100 por página)      |
| `GET /api/consultoras/resumo`                                                                   | `consultora:ler`      | `{ total, arquivadas, porStatus[] }`            |
| `GET /api/consultoras/{id}`                                                                     | `consultora:ler`      | `Consultora` (404 se de outra unidade)          |
| `POST /api/consultoras`                                                                         | `consultora:criar`    | `201 Consultora`                                |
| `PATCH /api/consultoras/{id}`                                                                   | `consultora:editar`   | `Consultora`                                    |
| `POST /api/consultoras/{id}/arquivar`                                                           | `consultora:arquivar` | `Consultora` (idempotente)                      |
| `POST /api/consultoras/{id}/reativar`                                                           | `consultora:arquivar` | `Consultora` (idempotente)                      |
| `GET /api/consultoras/{id}/historico`                                                           | `auditoria:ler`       | `Alteracao[]` (até 200, mais recentes primeiro) |

`status=A_CONFIRMAR` filtra quem não tem status oficial.

Erros específicos: `CODIGO_MK_DUPLICADO` (409), `INICIADORA_INVALIDA` (422), `CONSULTORA_NAO_ENCONTRADA` (404).

## Potenciais

Todas exigem sessão e unidade ativa.

| Método e rota                                                             | Permissão                                  | Resposta                                                                     |
| ------------------------------------------------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------- |
| `GET /api/potenciais?busca=&etapa=&atrasados=true&pagina=&tamanhoPagina=` | `potencial:ler`                            | `Pagina<Potencial>` (máx. 100 por página)                                    |
| `GET /api/potenciais/resumo`                                              | `potencial:ler`                            | `{ contatosHoje, iniciosNoMes, retornosAtrasados, emAndamento, porEtapa[] }` |
| `GET /api/potenciais/{id}`                                                | `potencial:ler`                            | `Potencial` (404 se de outra unidade)                                        |
| `POST /api/potenciais`                                                    | `potencial:criar`                          | `201 Potencial`                                                              |
| `PATCH /api/potenciais/{id}`                                              | `potencial:editar`                         | `Potencial` (409 se já convertido)                                           |
| `GET /api/potenciais/{id}/interacoes`                                     | `potencial:ler`                            | `Interacao[]` (até 200, mais recentes primeiro)                              |
| `POST /api/potenciais/{id}/interacoes`                                    | `potencial:editar`                         | `201 Interacao`                                                              |
| `POST /api/potenciais/{id}/conversao`                                     | `potencial:converter` e `consultora:criar` | `{ potencial, consultora }`                                                  |

`etapa`: uma etapa (`novo_contato`, `abordado`, `interessado`, `apresentacao`, `follow_up`, `inicio`,
`arquivado`), `em_andamento` (padrão) ou `todas`. `PATCH` e contatos não aceitam `inicio`: só a conversão.

Corpo da conversão: `{ "modo": "criar", "codigoMk"?, "dataInicio"?, "iniciadoraId"? }` (data de início padrão:
hoje; iniciadora padrão: a do potencial) ou `{ "modo": "vincular", "consultoraId" }`.

Erros específicos: `POTENCIAL_NAO_ENCONTRADO` (404), `POTENCIAL_JA_CONVERTIDO` (409), `CONSULTORA_JA_VINCULADA`
(409), `CODIGO_MK_DUPLICADO` (409), `CONSULTORA_INVALIDA` (422), `INICIADORA_INVALIDA` (422), `DATA_NO_FUTURO` (422).

## Saúde

`GET /api/saude` e `GET /api/saude/pronto` (sem login; para o orquestrador).
