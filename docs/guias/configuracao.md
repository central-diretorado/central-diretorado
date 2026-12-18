# Configuração (variáveis de ambiente)

Cada serviço **valida tudo na partida** e não sobe com configuração inválida ou insegura (a mensagem lista
cada problema, sem mostrar valores). Modelos comentados: `.env.exemplo` de cada pasta. Em desenvolvimento,
`npm run configurar` cria os `.env`. **Nunca versione `.env`**; em produção os segredos vêm do cofre da plataforma.

Variável nova entra no `.env.exemplo` do serviço. Quem já tem o ambiente roda `npm run configurar` de novo: o
script acrescenta ao `.env` existente as variáveis que faltam, com o valor do exemplo, e não muda nenhum valor
que já estava lá. **Segredo novo é exceção**: o script não o gera num `.env` que já existe (a chave do gateway,
por exemplo, precisa ser a mesma em dois arquivos), avisa e termina com erro. Nesse caso, rode
`npm run configurar -- --forcar`, que recria todos e invalida as sessões locais.

Comuns a todos os serviços: `NODE_ENV` (`development`/`test`/`production`), `PORTA`, `HOST` (padrão
`0.0.0.0`, necessário em container), `LOG_NIVEL` (`debug`/`info`/`warn`/`error`).

## Gateway

| Variável                       | Obrigatória | Descrição                                                                       |
| ------------------------------ | :---------: | ------------------------------------------------------------------------------- |
| `IDENTIDADE_URL`               |     sim     | URL interna da identidade (ex.: `http://identidade:3333`)                       |
| `EQUIPE_URL`                   |     sim     | URL interna da equipe                                                           |
| `EXECUCAO_URL`                 |     sim     | URL interna da execução (tarefas, agenda, clientes e vendas)                    |
| `DESENVOLVIMENTO_URL`          |     sim     | URL interna do desenvolvimento (Universidade MK, metas e trilhas)               |
| `CHAVE_DO_GATEWAY`             |     sim     | Segredo (32+) compartilhado **só** com a identidade                             |
| `ORIGENS_CONFIAVEIS`           |     sim     | Origem pública da web (CSRF). Produção: só `https://`                           |
| `PROXIES_CONFIAVEIS`           |  produção   | IP/CIDR do proxy reverso e da web (únicos de quem o `X-Forwarded-For` é aceito) |
| `TEMPO_LIMITE_DOS_SERVICOS_MS` |     não     | Padrão 10000                                                                    |

## Identidade

| Variável                              |  Obrigatória  | Descrição                                                                                                                                       |
| ------------------------------------- | :-----------: | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `BANCO_URL`                           |      sim      | Papel `identidade_app`                                                                                                                          |
| `BANCO_URL_MIGRACAO`                  |  só migração  | Papel `identidade_migrador`                                                                                                                     |
| `BANCO_URL_MANUTENCAO`                | só manutenção | Papel `identidade_manutencao`, sujeito ao RLS: só o comando `npm run manutencao:reter`, que apaga o registro de acesso vencido (ADR 0032)       |
| `BANCO_POOL_MAXIMO`                   |      não      | Padrão 10                                                                                                                                       |
| `BANCO_TEMPO_PARA_CONECTAR_MS`        |      não      | Quanto esperar para abrir uma conexão com o banco, em ms (1000 a 60000). Padrão 5000. Passou disso, a requisição responde 503 com `Retry-After` |
| `BETTER_AUTH_SECRET`                  |      sim      | Assina os cookies de sessão (32+). Trocar encerra todas as sessões                                                                              |
| `BETTER_AUTH_URL`                     |      sim      | URL pública por onde o navegador acessa a autenticação (domínio da web). Produção: `https://`                                                   |
| `WEB_URL`                             |      sim      | URL pública da web (links de convite e de senha)                                                                                                |
| `ORIGENS_CONFIAVEIS`                  |      não      | Extras: `centraldiretorado://` (app); `exp://**` só em desenvolvimento                                                                          |
| `EMAIL_TRANSPORTE`                    |      não      | `desativado` (padrão) ou `console` (só desenvolvimento; proibido em produção)                                                                   |
| `VERIFICAR_SENHAS_VAZADAS`            |      não      | Padrão: ligado em produção, desligado fora dela                                                                                                 |
| `CHAVE_DO_GATEWAY`                    |      sim      | Mesma do gateway                                                                                                                                |
| `CONTEXTO_CHAVE_PRIVADA`              |      sim      | JWK Ed25519 (com `kid`) que assina os tokens de contexto                                                                                        |
| `REGISTRO_ENDERECO`                   |      sim      | Endereço do S3 do registro imutável, sem o bucket ([ADR 0032](../adr/0032-pedidos-de-titulares.md)). Local: `http://localhost:9000` (MinIO)     |
| `REGISTRO_BUCKET`                     |      sim      | Bucket com Object Lock e versionamento. Sem eles, a identidade não sobe                                                                         |
| `REGISTRO_REGIAO`                     |      não      | Padrão `us-east-1`                                                                                                                              |
| `REGISTRO_ESTILO`                     |      não      | `caminho` (padrão; MinIO) ou `subdominio` (AWS)                                                                                                 |
| `REGISTRO_CHAVE` / `REGISTRO_SEGREDO` |      sim      | Credencial da APLICAÇÃO: grava, lê e lista; não apaga ([deploy](deploy.md#registro-imutável))                                                   |
| `MENSAGERIA_URL`                      |      sim      | `amqp(s)://identidade:<senha>@host:5672/central` (publica e lê só `identidade.eventos`; `guest` proibido)                                       |

## Equipe

| Variável                                                                     |  Obrigatória  | Descrição                                                                                                                                       |
| ---------------------------------------------------------------------------- | :-----------: | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `BANCO_URL`                                                                  |      sim      | Papel `equipe_app`                                                                                                                              |
| `BANCO_URL_MIGRACAO`                                                         |  só migração  | Papel `equipe_migrador`                                                                                                                         |
| `BANCO_URL_MANUTENCAO`                                                       | só manutenção | Papel `equipe_manutencao`, sujeito ao RLS: só o comando `npm run manutencao:reter` (ADR 0029)                                                   |
| `BANCO_POOL_MAXIMO`                                                          |      não      | Padrão 10                                                                                                                                       |
| `BANCO_TEMPO_PARA_CONECTAR_MS`                                               |      não      | Quanto esperar para abrir uma conexão com o banco, em ms (1000 a 60000). Padrão 5000. Passou disso, a requisição responde 503 com `Retry-After` |
| `REGISTRO_ENDERECO`, `REGISTRO_BUCKET`, `REGISTRO_REGIAO`, `REGISTRO_ESTILO` | só manutenção | O mesmo registro imutável da identidade: a manutenção grava nele o registro de exclusões (ADR 0032)                                             |
| `REGISTRO_CHAVE` / `REGISTRO_SEGREDO`                                        | só manutenção | Credencial da MANUTENÇÃO (`equipe-manutencao`): só grava em `exclusoes/` ([deploy](deploy.md#registro-imutável))                                |
| `IDENTIDADE_JWKS_URL`                                                        |      sim      | `http://identidade:3333/interno/jwks` (chave pública dos tokens)                                                                                |
| `MENSAGERIA_URL`                                                             |      sim      | `amqp(s)://equipe:<senha>@host:5672/central` (usuário do serviço; `guest` proibido em produção)                                                 |
| `ORIGENS_CONFIAVEIS`                                                         |      não      | Mesma origem pública do gateway (CSRF em profundidade)                                                                                          |

## Execução

| Variável                                                                     |  Obrigatória  | Descrição                                                                                                                                       |
| ---------------------------------------------------------------------------- | :-----------: | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `BANCO_URL`                                                                  |      sim      | Papel `execucao_app`                                                                                                                            |
| `BANCO_URL_MIGRACAO`                                                         |  só migração  | Papel `execucao_migrador`                                                                                                                       |
| `BANCO_URL_MANUTENCAO`                                                       | só manutenção | Papel `execucao_manutencao`, sujeito ao RLS: só o comando `npm run manutencao:reter` (ADR 0029)                                                 |
| `BANCO_POOL_MAXIMO`                                                          |      não      | Padrão 10                                                                                                                                       |
| `BANCO_TEMPO_PARA_CONECTAR_MS`                                               |      não      | Quanto esperar para abrir uma conexão com o banco, em ms (1000 a 60000). Padrão 5000. Passou disso, a requisição responde 503 com `Retry-After` |
| `IDENTIDADE_JWKS_URL`                                                        |      sim      | `http://identidade:3333/interno/jwks` (chave pública dos tokens)                                                                                |
| `REGISTRO_ENDERECO`, `REGISTRO_BUCKET`, `REGISTRO_REGIAO`, `REGISTRO_ESTILO` | só manutenção | O mesmo registro imutável da identidade: a manutenção grava nele o registro de exclusões (ADR 0032)                                             |
| `REGISTRO_CHAVE` / `REGISTRO_SEGREDO`                                        | só manutenção | Credencial da MANUTENÇÃO (`execucao-manutencao`): só grava em `exclusoes/` ([deploy](deploy.md#registro-imutável))                              |
| `MENSAGERIA_URL`                                                             |      sim      | `amqp(s)://execucao:<senha>@host:5672/central` (usuário do serviço; `guest` proibido em produção)                                               |
| `ORIGENS_CONFIAVEIS`                                                         |      não      | Mesma origem pública do gateway (CSRF em profundidade)                                                                                          |

A mensageria serve, por enquanto, só para consumir os pedidos de eliminação da fila `execucao.eventos`
([ADR 0032](../adr/0032-pedidos-de-titulares.md)).

## Desenvolvimento

| Variável                                                                     |  Obrigatória  | Descrição                                                                                                                                       |
| ---------------------------------------------------------------------------- | :-----------: | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `BANCO_URL`                                                                  |      sim      | Papel `desenvolvimento_app`                                                                                                                     |
| `BANCO_URL_MIGRACAO`                                                         |  só migração  | Papel `desenvolvimento_migrador`                                                                                                                |
| `BANCO_URL_MANUTENCAO`                                                       | só manutenção | Papel `desenvolvimento_manutencao`, sujeito ao RLS: só o comando `npm run manutencao:reter` (ADR 0029)                                          |
| `BANCO_POOL_MAXIMO`                                                          |      não      | Padrão 10                                                                                                                                       |
| `BANCO_TEMPO_PARA_CONECTAR_MS`                                               |      não      | Quanto esperar para abrir uma conexão com o banco, em ms (1000 a 60000). Padrão 5000. Passou disso, a requisição responde 503 com `Retry-After` |
| `REGISTRO_ENDERECO`, `REGISTRO_BUCKET`, `REGISTRO_REGIAO`, `REGISTRO_ESTILO` | só manutenção | O mesmo registro imutável da identidade: a manutenção grava nele o registro de exclusões (ADR 0032)                                             |
| `REGISTRO_CHAVE` / `REGISTRO_SEGREDO`                                        | só manutenção | Credencial da MANUTENÇÃO (`desenvolvimento-manutencao`): só grava em `exclusoes/` ([deploy](deploy.md#registro-imutável))                       |
| `IDENTIDADE_JWKS_URL`                                                        |      sim      | `http://identidade:3333/interno/jwks` (chave pública dos tokens)                                                                                |
| `MENSAGERIA_URL`                                                             |      sim      | `amqp(s)://desenvolvimento:<senha>@host:5672/central` (usuário do serviço; `guest` proibido em produção)                                        |
| `ORIGENS_CONFIAVEIS`                                                         |      não      | Mesma origem pública do gateway (CSRF em profundidade)                                                                                          |

Porta padrão 3337. A mensageria serve, por enquanto, só para consumir os pedidos de eliminação da fila
`desenvolvimento.eventos` ([ADR 0032](../adr/0032-pedidos-de-titulares.md)). A Universidade MK, as metas e as trilhas
não publicam nem consomem eventos ([ADR 0026](../adr/0026-universidade-mk-no-servico-de-desenvolvimento.md),
[ADR 0027](../adr/0027-metas-com-fechamento-mensal.md) e
[ADR 0028](../adr/0028-trilhas-com-plano-copiado-da-padrao.md)).

## Web

| Variável                  | Descrição                                                                                                                                                                                                  |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `API_URL_INTERNA`         | URL do gateway vista pelo servidor do Next (ex.: `http://gateway:3333`)                                                                                                                                    |
| `NEXT_TELEMETRY_DISABLED` | `1`                                                                                                                                                                                                        |
| `AMBIENTE`                | Só `demo` muda algo: mostra o aviso fixo de dados fictícios em todas as telas ([demonstração](demonstracao.md)). Fora da demonstração, não defina. Os seeds da demonstração também exigem `AMBIENTE=demo`. |

## App

| Variável              | Descrição                                                                                  |
| --------------------- | ------------------------------------------------------------------------------------------ |
| `EXPO_PUBLIC_API_URL` | URL **pública** do gateway. Vai dentro do app: nunca coloque segredo. Produção: `https://` |
| `EXPO_NO_TELEMETRY`   | `1`                                                                                        |
