# Modelo de ameaças

Método: STRIDE por fronteira de confiança. Revisar a cada serviço novo ou mudança de fluxo.

## Ativos

- Dados pessoais de consultoras, potenciais e clientes (nome, telefone, e-mail, observações).
- Dados de desempenho da unidade (pontos, metas, status) e as vendas, com o histórico de compras de cada cliente.
- Contas e sessões (senhas com hash, cookies), chaves (assinatura de sessão e de token, chave do gateway).
- Disponibilidade do sistema para a rotina diária da unidade.

## Fronteiras de confiança

1. Internet → proxy reverso (HTTPS).
2. Proxy/web → gateway (rede de borda).
3. Gateway → serviços (rede interna).
4. Serviços → PostgreSQL / RabbitMQ.
5. App instalado no aparelho (fora do nosso controle).

## Ameaças e mitigações

| #   | Ameaça (STRIDE)  | Exemplo                                         | Mitigação                                                                    |
| --- | ---------------- | ----------------------------------------------- | ---------------------------------------------------------------------------- |
| 1   | Falsificação (S) | Força bruta de senha                            | Argon2id, limite por IP real no banco, senha ≥ 12 e checagem de vazamento    |
| 2   | S                | Conta criada por terceiro                       | Cadastro só por convite com ID secreto de 3 dias; e-mail sempre o do convite |
| 3   | S                | Container da rede interna se passa pelo gateway | Chave do gateway na identidade; serviços exigem token assinado               |
| 4   | S                | Token forjado por serviço comprometido          | Assinatura assimétrica (só a identidade assina)                              |
| 5   | Adulteração (T)  | Alterar `unidadeId` no corpo                    | Objeto estrito; unidade só do token; RLS `WITH CHECK`                        |
| 6   | T                | Mover registro para outra unidade               | RLS `WITH CHECK`, FKs compostas                                              |
| 7   | T                | Apagar rastros                                  | Histórico por gatilho, sem UPDATE/DELETE para a aplicação                    |
| 8   | Repúdio (R)      | "Não fui eu que alterei"                        | Histórico com usuário e nome do momento, na mesma transação                  |
| 9   | Divulgação (I)   | Ler dados de outra unidade                      | RLS + filtro + 404                                                           |
| 10  | I                | Erro revela SQL/tabelas                         | Problem Details genérico; log sem SQL/parâmetros                             |
| 11  | I                | XSS rouba sessão                                | Cookie HttpOnly; CSP com nonce; React escapa                                 |
| 12  | I                | Dados pessoais em logs/eventos                  | Redact, rota-modelo no log, evento sem contato                               |
| 13  | I                | Consultora vê colegas                           | Papel sem `equipe:ler`; hook bloqueia listas                                 |
| 14  | Negação (D)      | Inundação de requisições                        | Limite por IP no gateway, corpo ≤ 100 KB, timeouts de consulta (15 s)        |
| 15  | D                | Broker fora do ar trava cadastro                | Caixa de saída: o cadastro segue, eventos saem depois                        |
| 16  | Elevação (E)     | Rota nova sem controle                          | Falha fechada + teste que percorre as rotas                                  |
| 17  | E                | SQL com papel dono/superusuário                 | Verificação de partida recusa; papéis separados                              |
| 18  | E                | Pacote npm sequestrado                          | Idade mínima 7 dias, scripts aprovados, auditoria, lockfile                  |
| 19  | E                | CSRF                                            | SameSite, Fetch Metadata/Origin, só JSON, sem CORS                           |
| 20  | I                | Open redirect pós-login                         | Destino só interno; Better Auth valida callbackURL                           |

## Riscos aceitos (com motivo)

- Vulnerabilidades **moderadas** em ferramentas de desenvolvimento (esbuild antigo do drizzle-kit;
  minimatch do CLI do Expo): não vão para as imagens de produção. Revisar a cada atualização.
- Uma chamada extra à identidade por requisição: custo de desempenho aceito para revogação imediata.
