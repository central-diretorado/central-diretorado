# Testes

Decisão: [ADR 0019](../adr/0019-testes.md). Exigem Docker (Testcontainers).

| Onde                       | O quê                                                                                                                                                                                                                                                                                  | Comando                                     |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| `packages/contratos`       | Schemas, permissões, formatos compartilhados (datas, links de contato) e o `z` configurado                                                                                                                                                                                             | `npm test -w @central/contratos`            |
| `packages/nucleo`          | Token de contexto, formato de erro (inclusive recusa de CSRF)                                                                                                                                                                                                                          | `npm test -w @central/nucleo`               |
| `servicos/identidade`      | Login, convites, quem pode editar (unidade e papéis), criação de unidade, troca por token, chave do gateway (PostgreSQL real)                                                                                                                                                          | `npm test -w @central/identidade`           |
| `servicos/equipe`          | Consultoras, potenciais, reativação (confirmação pelo status oficial, abertura durante a gravação do status), RLS, histórico, eventos, permissões do RabbitMQ (PostgreSQL + RabbitMQ reais)                                                                                            | `npm test -w @central/equipe`               |
| `servicos/execucao`        | Tarefas (vencidas, conclusão, reabertura), agenda (período, ordem, cancelamento, reativação) clientes (18 anos ou mais, consentimento só de acréscimo, arquivamento) e vendas (estorno, registrar de novo, resumo), concorrência, RLS, histórico, CHECKs (PostgreSQL real)             | `npm test -w @central/execucao`             |
| `servicos/desenvolvimento` | Universidade MK (cursos oficiais, limite por unidade, arquivamento, registro por consultora, data de conclusão), Metas (mês fechado, mês futuro, marcos), Trilhas (cópia para o plano, etapas por ID, um plano por consultora), concorrência, RLS, histórico, CHECKs (PostgreSQL real) | `npm test -w @central/desenvolvimento`      |
| `servicos/gateway`         | Roteamento, cabeçalhos, proteções de borda, falhas (serviços simulados)                                                                                                                                                                                                                | `npm test -w @central/gateway`              |
| `apps/web`                 | CSP, destino seguro pós-login, nomes de outros serviços (ADR 0021), contas de calendário da agenda, filtros e progresso da Universidade MK, realizado e porcentagem das Metas, progresso das Trilhas, clientes e valores das vendas                                                    | `npm test -w @central/web`                  |
| `testes/ponta-a-ponta`     | Sistema inteiro com serviços reais; eliminação de titular com a manutenção dos três serviços, sem sobrar nome, código MK, telefone nem e-mail em nenhum banco                                                                                                                          | `npm test -w @central/testes-ponta-a-ponta` |

`npm test` na raiz compila pacotes e serviços e roda tudo.

Nos pacotes, o Vitest procura testes só em `src` (`vitest run --dir src`), porque o Vitest atual não ignora
`dist` por padrão. O build dos pacotes apaga o `dist` antes de compilar, como o `deleteOutDir` dos
serviços: assim um arquivo apagado ou renomeado não sobra na saída, funcionando na sua máquina e
quebrando na CI.

## Regras

- Teste a **recusa** tanto quanto o sucesso (401, 403, 404 de outra unidade, validação, limites).
- Dados **fictícios** (`@exemplo.test`); cada teste cria a própria unidade/usuários (testes rodam em paralelo
  e compartilham o banco do container).
- Cada cliente de teste usa um IP próprio (`x-forwarded-for`/cabeçalho interno), para o limite de tentativas
  (que fica no banco) não misturar testes.
- Serviços testados pela mesma função de produção (`criarApp`), nunca por uma montagem paralela.
- Nos serviços com banco, o teste falha se o serviço mandar uma consulta enquanto a mesma conexão ainda
  executa outra (ex.: `Promise.all` dentro de uma transação). O driver pg 8 só avisa, uma vez por processo e no
  meio da saída dos testes, e o 9 recusa a consulta. Quem faz isso é `test/recusar-consultas-simultaneas.ts`,
  no `setupFiles` do `vitest.config.ts`, igual em cada serviço. Serviço novo copia os dois. Ele confere depois de
  cada teste e no fim do arquivo, depois do `afterAll` do teste: uma consulta simultânea na limpeza também falha
  (o arquivo inteiro, porque não há um teste a quem atribuí-la).
- Mudou a lista de rotas públicas? O teste de invariantes falha de propósito: atualize-o conscientemente.

## RabbitMQ nos testes

A equipe (`test/preparar-ambiente.ts`) e o ponta a ponta (`test/preparar-infraestrutura.ts`) esperam o RabbitMQ
pelo healthcheck do container: ele passa quando a porta AMQP aceita conexão, o que o broker só faz no fim da
partida. A espera termina assim que o broker sobe, até o limite de `TESTES_LIMITE_RABBITMQ_S` segundos (padrão 120).
Numa máquina mais lenta, aumente o limite, por exemplo `TESTES_LIMITE_RABBITMQ_S=300 npm run verificar`.

O healthcheck usa `nc -z`, não o `rabbitmq-diagnostics`. A CLI roda como root, e, se chega antes do broker, cria o
`/var/lib/rabbitmq/.erlang.cookie` como root; o broker não consegue lê-lo (`eacces`) e cai na partida. O
`RabbitMQContainer` sozinho esperava a mensagem "Server startup complete" por 30 s fixos.
