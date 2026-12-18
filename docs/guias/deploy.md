# Deploy (produção)

A plataforma de produção **ainda não foi escolhida** (pendência). Este é o checklist independente dela;
o perfil `completo` do `docker-compose.yml` mostra a topologia de referência.

## Topologia

- Um domínio público com HTTPS no proxy reverso: `/api/*` → gateway; resto → web.
- Rede de **borda** (proxy, web, gateway) e rede **interna** (gateway, serviços, PostgreSQL, RabbitMQ).
  Serviços, banco e RabbitMQ **sem** acesso pela internet.
- `PROXIES_CONFIAVEIS` do gateway = endereços do proxy e da web (nunca uma faixa que inclua clientes).

## Ordem de um deploy

1. Build das imagens na CI (mesmas da revisão). Tag por versão/commit; nunca `latest` em produção.
2. Para cada serviço com banco: migração com a imagem nova (`node dist/banco/migrar.js`, `BANCO_URL_MIGRACAO`).
3. Sobe a nova versão (várias instâncias são seguras: sem estado; relay da caixa de saída usa lease).
4. Verifica `/api/saude/pronto` de cada serviço e do gateway.

## Checklist antes da primeira subida

- [ ] Papéis do banco criados por serviço (`_migrador`, `_app`) com senhas do cofre ([dados/papeis-do-banco.md](../dados/papeis-do-banco.md)): identidade, equipe, execução e desenvolvimento; conexões com TLS (`sslmode=verify-full`).
- [ ] RabbitMQ configurado como na seção [RabbitMQ](#rabbitmq) abaixo.
- [ ] Registro imutável: bucket S3 com Object Lock e a credencial só da aplicação, como na seção [Registro imutável](#registro-imutável). Sem o bloqueio, a identidade não sobe.
- [ ] Segredos gerados para produção (nunca os de desenvolvimento): `BETTER_AUTH_SECRET`, `CHAVE_DO_GATEWAY`, `CONTEXTO_CHAVE_PRIVADA`.
- [ ] `NODE_ENV=production` em tudo (ativa as recusas de configuração insegura, cookies `Secure`, HSTS).
- [ ] `BETTER_AUTH_URL`/`WEB_URL`/`ORIGENS_CONFIAVEIS` com o domínio `https://` real; app com `centraldiretorado://`.
- [ ] `VERIFICAR_SENHAS_VAZADAS` ligado (padrão em produção) e saída para a API do HIBP liberada na identidade.
- [ ] Backup automático dos bancos com rotação de 30 dias **e teste de restauração** (PDF: "testar restauração"), seguindo [Backup e restauração](#backup-e-restauração).
- [ ] Logs coletados (JSON), guardados por no mínimo 6 meses pela empresa que opera o sistema (Marco Civil da Internet, art. 15), com acesso definido; alertas para 5xx, 429 em massa e fila de mortos ([logs](../seguranca/logs.md)).
- [ ] Provedores (hospedagem, e-mail, backup) com contrato e na lista de suboperadores entregue à controladora; se algum guardar dados fora do Brasil, com um mecanismo do art. 33 da LGPD ([LGPD](../seguranca/lgpd.md#provedores)).
- [ ] Papéis da manutenção criados na identidade, na equipe, na execução e no desenvolvimento (`_manutencao` com senha do cofre e `_lista_unidades` sem login e com BYPASSRLS, que exige superusuário: confira se a plataforma permite) ([papéis](../dados/papeis-do-banco.md#papéis-da-manutenção)).
- [ ] Rotina de retenção agendada em cada serviço com dado pessoal, a cada 15 minutos: `node dist/manutencao/reter.js` com a imagem do serviço, `BANCO_URL_MANUTENCAO` e, fora da identidade, as `REGISTRO_*` da credencial da manutenção do serviço ([ADR 0029](../adr/0029-retencao-por-anonimizacao.md)). O comando termina com código 1 se o banco estiver inseguro ou se alguma unidade falhar: a plataforma precisa avisar.
- [ ] Antes de importar dados reais: tudo o que a [LGPD](../seguranca/lgpd.md#antes-de-importar-dados-reais) pede, inclusive a exportação e a eliminação prontas.
- [ ] Primeira unidade criada pelo script ([guias/primeiro-acesso.md](primeiro-acesso.md)).

## RabbitMQ

O que está em `infra/rabbitmq/` é só para desenvolvimento: as senhas são públicas. Em produção, a
topologia é a mesma, com credenciais do cofre de segredos. O motivo de cada item está em
[arquitetura/eventos.md](../arquitetura/eventos.md).

| Item                                                                                                                                                                                                    | Em produção                                                                                            | Por quê                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| vhost `central`                                                                                                                                                                                         | Igual ao desenvolvimento                                                                               | Isola o sistema de outros usos do mesmo broker.                                                                                                      |
| Troca `central.eventos` (_topic_) com `alternate-exchange` = `central.eventos.nao-roteados` (_fanout_ + fila de até 10 000)                                                                             | Igual                                                                                                  | Evento que nenhuma fila assinou não some calado: vai para a fila de não roteados.                                                                    |
| Um usuário por serviço, com o nome do serviço (`equipe`, `execucao`, `desenvolvimento`, `identidade`)                                                                                                   | configure `^$`, write `^central\.eventos$`, read só da própria fila (`^equipe\.eventos$` etc.)         | Um serviço comprometido não lê nem altera filas de outros. O consumidor confere quem publicou pelo nome do usuário (`user-id`): não troque os nomes. |
| Filas `equipe.eventos`, `execucao.eventos` e `desenvolvimento.eventos`, duráveis, ligadas a `central.eventos` por `titular.eliminacao_pedida`; `identidade.eventos`, por `titular.eliminacao_concluida` | Igual, com `x-dead-letter-exchange` = `""` e `x-dead-letter-routing-key` = `<fila>.dlq`                | Cada serviço recebe os pedidos de eliminação na própria fila, e a identidade, as conclusões (ADR 0032).                                              |
| Filas de mortos `<servico>.eventos.dlq`, duráveis                                                                                                                                                       | Igual, com a policy `filas-de-mortos-30-dias` (`message-ttl` de 30 dias)                               | O que o consumidor recusa fica guardado para análise, mas não para sempre: um pedido de eliminação recusado tem os IDs da pessoa (ADR 0032).         |
| Administração                                                                                                                                                                                           | Usuário separado, só para operação; nenhum serviço usa                                                 | Credencial com poder total não fica em container de aplicação.                                                                                       |
| `guest`                                                                                                                                                                                                 | Removido                                                                                               | Senha conhecida por todo mundo.                                                                                                                      |
| Conexão                                                                                                                                                                                                 | `amqps://` (TLS) com verificação do certificado                                                        | Credenciais e eventos não trafegam em texto claro.                                                                                                   |
| Painel de gestão (porta 15672)                                                                                                                                                                          | Sem exposição pública                                                                                  | É a porta de administração do broker.                                                                                                                |
| Alertas                                                                                                                                                                                                 | Fila de não roteados crescendo, mensagem em fila de mortos, fila de serviço parada, conexões recusadas | Sinal de evento sem consumidor, recusado, de banco fora do ar ou de credencial errada.                                                               |

## Registro imutável

Bucket S3 com Object Lock onde ficam a lista de pedidos atendidos e o registro de exclusões
([ADR 0032](../adr/0032-pedidos-de-titulares.md#armazenamento-só-de-acréscimo-s3-com-object-lock-atualização-de-17122026)).
No ambiente local é o MinIO do `docker-compose.yml`, preparado pelo `infra/registro/preparar.sh` (serviço
`registro-preparar`). Em produção, no provedor:

1. **Crie o bucket com Object Lock ligado na criação** (o versionamento vem junto). Não dá para ligar depois: um bucket
   sem bloqueio precisa ser trocado por outro.
2. **Retenção padrão do bucket em modo compliance, 30 dias.** A aplicação manda a retenção de cada objeto (30 dias a 5
   anos); a padrão protege o que chegar sem ela. Não use o modo governance: nele, quem tem a permissão de ignorar a
   retenção apaga.
3. **Credencial só da aplicação**, separada da de administração, com esta política (troque `<bucket>`):

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Effect": "Allow",
         "Action": ["s3:PutObject", "s3:PutObjectRetention", "s3:GetObject"],
         "Resource": ["arn:aws:s3:::<bucket>/*"]
       },
       {
         "Effect": "Allow",
         "Action": ["s3:ListBucket", "s3:GetBucketObjectLockConfiguration", "s3:GetBucketVersioning"],
         "Resource": ["arn:aws:s3:::<bucket>"]
       }
     ]
   }
   ```

   Sem `DeleteObject`, `DeleteObjectVersion`, `BypassGovernanceRetention` nem `PutBucket*`. É a mesma do
   `preparar.sh`, que os testes conferem: a aplicação grava, lê e lista, e recebe 403 ao apagar.

4. **Credencial da manutenção de cada serviço de domínio** (`<serviço>-manutencao`), separada da da aplicação, para
   o registro de exclusões da eliminação a pedido da titular
   ([ADR 0032](../adr/0032-pedidos-de-titulares.md#eliminação-na-manutenção-atualização-de-18122026)). Só grava em
   `exclusoes/` e confere o bloqueio; não lê objetos, não lista e não apaga:

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Effect": "Allow",
         "Action": ["s3:PutObject", "s3:PutObjectRetention"],
         "Resource": ["arn:aws:s3:::<bucket>/exclusoes/*"]
       },
       {
         "Effect": "Allow",
         "Action": ["s3:GetBucketObjectLockConfiguration", "s3:GetBucketVersioning"],
         "Resource": ["arn:aws:s3:::<bucket>"]
       }
     ]
   }
   ```

   No ambiente local, o `preparar.sh` cria esse usuário para cada serviço com `REGISTRO_MANUTENCAO_<SERVIÇO>_SEGREDO`.
   A manutenção usa as mesmas `REGISTRO_*` da identidade, com esta credencial
   ([configuração](configuracao.md#equipe)), e não roda sem o bloqueio. Equipe, execução e desenvolvimento usam um usuário cada.

5. **Variáveis da identidade:** `REGISTRO_ENDERECO` com `https://`, `REGISTRO_BUCKET`, `REGISTRO_REGIAO`,
   `REGISTRO_ESTILO=subdominio` na AWS e a credencial do passo 3 do cofre de segredos
   ([configuração](configuracao.md#identidade)). Na partida, a identidade confere o bloqueio e o versionamento e não
   sobe sem eles.
6. **Backup próprio do bucket**, separado dos bancos (a replicação do provedor para outra região serve).

Se o provedor não tiver Object Lock, a alternativa está no ADR 0032 (PostgreSQL em instância separada, só `INSERT`).

## Backup e restauração

- **Rotação:** os backups de cada banco ficam por 30 dias. Uma exclusão feita por prazo ou a pedido da titular chega
  aos backups quando eles vencem.
- **Restaurar um backup refaz as exclusões feitas depois dele**, para que uma eliminação já feita não volte com o
  backup. Por isso, antes de o serviço restaurado voltar a receber tráfego:
  1. suba o serviço restaurado **fora do gateway**, com a identidade no ar (também fora do gateway, se foi ela a
     restaurada);
  2. refaça as eliminações da **lista de pedidos atendidos** com data posterior à do backup, com o comando da
     identidade (a imagem dela, `BANCO_URL` e as `REGISTRO_*` da aplicação):
     `node dist/manutencao/restaurar.js --desde <data e hora do backup, ISO 8601 com fuso>`. Ele recria os pedidos que
     sumiram, apaga as contas que voltaram e publica de novo cada pedido de eliminação para os outros serviços
     ([ADR 0032](../adr/0032-pedidos-de-titulares.md#backups)). Termina com código 1 se algum pedido falhar: o log
     diz qual. Rodar de novo não faz mal;
  3. espere o consumidor do serviço restaurado anotar as pendências e rode a rotina de retenção dele
     (`reter.js`), que elimina e conclui. Na identidade, os pedidos refeitos voltam a ficar prontos;
  4. o registro de exclusões ainda não precisa ser reaplicado: hoje toda exclusão vem de um pedido de titular, que o
     passo 2 refaz. Passa a ser preciso com a retenção por prazo (ADR 0029);
  5. só então devolva o serviço ao gateway.

  A lista de pedidos atendidos e o registro de exclusões ficam fora dos bancos, num bucket S3 com Object Lock em modo
  compliance ([ADR 0032](../adr/0032-pedidos-de-titulares.md#armazenamento-só-de-acréscimo-s3-com-object-lock-atualização-de-17122026)),
  justamente para não voltarem junto com eles. Os passos 1 e 2 leem desse bucket os registros gravados a partir da
  data do backup (`RegistroImutavel.listar(coleção, dataDoBackup)`, em ordem de gravação), cada um com o protocolo, os
  IDs e as datas, e aplicam de novo cada eliminação ou exclusão. O bucket:
  - nasce com versionamento e bloqueio, no passo de preparação, com uma credencial de administração
    ([Registro imutável](#registro-imutável)); o bloqueio não se liga depois;
  - tem backup próprio, separado dos bancos (a replicação do provedor serve);
  - é acessado pela aplicação com uma credencial que só grava, lê e lista (sem apagar nem mudar a configuração).

  O que fica nele:
  - **lista de pedidos atendidos:** o protocolo, a unidade, os IDs da pessoa e a data de cada pedido de eliminação ou
    oposição aceita, por 5 anos ([ADR 0032](../adr/0032-pedidos-de-titulares.md#backups)). Sem ela, um backup da
    identidade anterior ao pedido apagaria o próprio pedido;
  - **registro de exclusões:** cada exclusão, por prazo ou a pedido, por 30 dias
    ([ADR 0029](../adr/0029-retencao-por-anonimizacao.md)).

## Rotação de segredos

Ver [seguranca/resposta-a-incidentes.md](../seguranca/resposta-a-incidentes.md).
