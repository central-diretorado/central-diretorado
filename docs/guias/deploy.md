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
- [ ] Segredos gerados para produção (nunca os de desenvolvimento): `BETTER_AUTH_SECRET`, `CHAVE_DO_GATEWAY`, `CONTEXTO_CHAVE_PRIVADA`.
- [ ] `NODE_ENV=production` em tudo (ativa as recusas de configuração insegura, cookies `Secure`, HSTS).
- [ ] `BETTER_AUTH_URL`/`WEB_URL`/`ORIGENS_CONFIAVEIS` com o domínio `https://` real; app com `centraldiretorado://`.
- [ ] `VERIFICAR_SENHAS_VAZADAS` ligado (padrão em produção) e saída para a API do HIBP liberada na identidade.
- [ ] Backup automático dos bancos **e teste de restauração** (PDF: "testar restauração").
- [ ] Logs coletados (JSON) com retenção e acesso definidos; alertas para 5xx, 429 em massa e fila de mortos.
- [ ] Primeira unidade criada pelo script ([guias/primeiro-acesso.md](primeiro-acesso.md)).

## RabbitMQ

O que está em `infra/rabbitmq/` é só para desenvolvimento: as senhas são públicas. Em produção, a
topologia é a mesma, com credenciais do cofre de segredos. O motivo de cada item está em
[arquitetura/eventos.md](../arquitetura/eventos.md).

| Item                                                                                                                        | Em produção                                                                                             | Por quê                                                                           |
| --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| vhost `central`                                                                                                             | Igual ao desenvolvimento                                                                                | Isola o sistema de outros usos do mesmo broker.                                   |
| Troca `central.eventos` (_topic_) com `alternate-exchange` = `central.eventos.nao-roteados` (_fanout_ + fila de até 10 000) | Igual                                                                                                   | Evento que nenhuma fila assinou não some calado: vai para a fila de não roteados. |
| Um usuário por serviço                                                                                                      | `equipe`: configure `^$`, write `^central\.eventos$`, read `^$`. Consumidores: read só da própria fila. | Um serviço comprometido não lê nem altera filas de outros.                        |
| Administração                                                                                                               | Usuário separado, só para operação; nenhum serviço usa                                                  | Credencial com poder total não fica em container de aplicação.                    |
| `guest`                                                                                                                     | Removido                                                                                                | Senha conhecida por todo mundo.                                                   |
| Conexão                                                                                                                     | `amqps://` (TLS) com verificação do certificado                                                         | Credenciais e eventos não trafegam em texto claro.                                |
| Painel de gestão (porta 15672)                                                                                              | Sem exposição pública                                                                                   | É a porta de administração do broker.                                             |
| Alertas                                                                                                                     | Fila de não roteados crescendo, conexões recusadas                                                      | Sinal de evento sem consumidor ou de credencial errada.                           |

## Rotação de segredos

Ver [seguranca/resposta-a-incidentes.md](../seguranca/resposta-a-incidentes.md).
