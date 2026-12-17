# Como rodar

## Requisitos

- Node **26** (veja `.nvmrc`; com nvm: `nvm use`) e npm **11.20+** (o `engine-strict` recusa outras versões).
- Docker (PostgreSQL, RabbitMQ, o registro imutável e os testes de integração).
- Telemetria desligada (uma vez por máquina): `npx next telemetry disable` e `EXPO_NO_TELEMETRY=1` no ambiente.

## Primeira vez

```bash
npm ci                # instala exatamente o lockfile
npm run configurar    # cria os .env com segredos aleatórios SEUS (nunca copie de colega)
npm run infra:subir   # PostgreSQL 18 (5432), RabbitMQ 4 (5672, painel 15672) e MinIO (9000), só em 127.0.0.1
npm run banco:migrar  # compila pacotes e serviços e aplica as migrações (papel dono de cada banco)
```

Crie uma unidade e a diretora (dados fictícios):

```bash
npm run cli:criar-unidade -w @central/identidade -- --unidade "Unidade DEQ" --email diretora@exemplo.test --nome "Diretora Exemplo"
```

O comando imprime um link `http://localhost:3000/definir-senha?token=...` (vale 1 hora). Com
`EMAIL_TRANSPORTE=console` (padrão no `.env` de desenvolvimento), os e-mails de convite também aparecem no
terminal da identidade.

## Dia a dia

```bash
npm run dev    # contratos e núcleo em modo watch + identidade (3334), equipe (3335), execução (3336), desenvolvimento (3337), gateway (3333) e web (3000)
```

Abra http://localhost:3000. Em desenvolvimento, o Next encaminha `/api/*` para o gateway.

### Quando entra um serviço novo (ex.: desenvolvimento)

O PostgreSQL local só cria os bancos na primeira vez que o volume nasce. Num ambiente que já existe:

```bash
npm run infra:atualizar-bancos   # cria só os papéis e bancos que faltam (não apaga nada; pode repetir)
npm run configurar               # cria o .env do serviço novo e acrescenta variáveis novas nos que existem
npm run banco:migrar             # aplica as migrações, inclusive as do serviço novo
```

### App (Expo)

```bash
cp apps/mobile/.env.exemplo apps/mobile/.env   # ajuste EXPO_PUBLIC_API_URL para o IP da sua máquina:3333
npm run dev:mobile                             # Expo Go ou emulador
```

No celular use o IP da máquina na rede local (não `localhost`). A identidade já aceita `exp://` em
desenvolvimento (`ORIGENS_CONFIAVEIS`).

## Tudo em containers (como produção)

```bash
docker compose --profile completo up --build -d
```

Acesse https://localhost:8443 (certificado local do Caddy: aceite o aviso do navegador). As imagens são as
mesmas da produção; segredos vêm do `.env` da raiz criado pelo `npm run configurar`.

Os containers voltam sozinhos quando o Docker ou a máquina reiniciam (política `unless-stopped`, igual
para infraestrutura e serviços). O que você parou com `npm run infra:parar` ou `docker compose stop`
continua parado.

## Problemas comuns

| Sintoma                                                          | Causa provável                                                                                                                                |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm ci` falha com "install scripts not covered by allowScripts" | Dependência nova com script de instalação: veja [seguranca/dependencias.md](../seguranca/dependencias.md)                                     |
| `npm install` diz que não há versão                              | A versão pedida tem menos de 7 dias (`min-release-age`)                                                                                       |
| Serviço não sobe: "Configuração inválida"                        | Variável faltando ou insegura; a mensagem lista quais. Rode `npm run configurar`                                                              |
| Serviço não sobe: "papel ... é dono de tabelas"                  | `BANCO_URL` aponta para o papel de migração; use o `_app`                                                                                     |
| 403 `UNIDADE_NAO_SELECIONADA`                                    | Usuário com várias unidades: escolha uma em `/selecionar-unidade`                                                                             |
| Porta ocupada depois de parar o `npm run dev` no Windows         | Processo `node` órfão: `taskkill /PID <pid> /T /F` (PID via `netstat -ano`)                                                                   |
| `database "central_desenvolvimento" does not exist`              | O volume do banco é anterior ao serviço: `npm run infra:atualizar-bancos` (não apaga dados)                                                   |
| Recriar o banco local do zero                                    | `docker compose down -v && npm run infra:subir && npm run banco:migrar` (apaga os dados locais)                                               |
| Identidade não sobe: "sem Object Lock" ou erro 403 do registro   | O registro imutável não foi preparado: `npm run configurar` (acrescenta as `REGISTRO_*`) e `npm run infra:subir` (roda o `registro-preparar`) |
