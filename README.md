# Central do Diretorado

Aplicativo de gestão, capacitação e acompanhamento de uma unidade (diretorado) Mary Kay: equipe de
consultoras, execução diária e desenvolvimento. Especificação de origem: protótipo visual em PDF
(resumido em [docs/requisitos/telas.md](docs/requisitos/telas.md)).

**Prioridades do projeto:** segurança em primeiro lugar e **tudo documentado com o porquê**.
Cada decisão está registrada em [docs/adr](docs/adr/README.md); antes de mudar algo, leia a decisão.

## Arquitetura em uma imagem

```mermaid
flowchart LR
  navegador[Navegador] -->|HTTPS| proxy
  app[App Android/iOS<br/>Expo] -->|HTTPS| proxy
  subgraph borda[Rede de borda]
    proxy[Proxy reverso<br/>Caddy] -->|/api/*| gateway
    proxy -->|demais rotas| web[Web<br/>Next.js]
    web -->|SSR| gateway
  end
  subgraph interna[Rede interna]
    gateway[Gateway<br/>NestJS] -->|sessão -> token de contexto| identidade[Identidade<br/>Better Auth]
    gateway -->|token de contexto| equipe[Equipe<br/>consultoras, potenciais e reativação]
    gateway -->|token de contexto| execucao[Execução<br/>tarefas, agenda, clientes, vendas e passo a passo]
    gateway -->|token de contexto| desenvolvimento[Desenvolvimento<br/>Universidade MK, metas e trilhas]
    identidade --> bdI[(PostgreSQL<br/>central_identidade)]
    equipe --> bdE[(PostgreSQL<br/>central_equipe)]
    execucao --> bdX[(PostgreSQL<br/>central_execucao)]
    desenvolvimento --> bdD[(PostgreSQL<br/>central_desenvolvimento)]
    equipe -->|eventos| rabbit[[RabbitMQ]]
  end
```

- **Microsserviços** em TypeScript (NestJS 12 com Fastify), cada um com **banco próprio** e sem estado
  em memória ([ADR 0005](docs/adr/0005-microsservicos.md)).
- **Gateway** é a única porta pública da API; troca a sessão por um **token de contexto** assinado
  pela identidade, que cada serviço verifica ([ADR 0013](docs/adr/0013-gateway-e-token-de-contexto.md)).
- **Isolamento por unidade** no próprio PostgreSQL com Row-Level Security
  ([ADR 0006](docs/adr/0006-isolamento-por-unidade-com-rls.md)).
- **Eventos** entre serviços pelo RabbitMQ, com caixa de saída transacional
  ([ADR 0015](docs/adr/0015-mensageria-rabbitmq-outbox.md)).
- **Web** Next.js e **app** Expo consomem a mesma API pelo mesmo domínio.

Detalhes: [docs/arquitetura/visao-geral.md](docs/arquitetura/visao-geral.md).

## Mapa do repositório

| Pasta                      | O que é                                                                                   |
| -------------------------- | ----------------------------------------------------------------------------------------- |
| `servicos/gateway`         | Porta pública da API: proteções de borda, troca de sessão por token, roteamento.          |
| `servicos/identidade`      | Login (Better Auth), sessões, unidades, membros, papéis, convites e emissão de tokens.    |
| `servicos/equipe`          | Consultoras (cadastro único), potenciais e reativação. Publica eventos.                   |
| `servicos/execucao`        | Tarefas, agenda, clientes (ficha e consentimento de ofertas), vendas e passo a passo.     |
| `servicos/desenvolvimento` | Universidade MK (cursos e status por consultora), metas e trilhas individuais.            |
| `packages/contratos`       | Schemas Zod, tipos, papéis/permissões e contratos de eventos compartilhados por todos.    |
| `packages/nucleo`          | Infraestrutura comum dos serviços (HTTP seguro, token de contexto, banco com RLS, erros). |
| `apps/web`                 | Aplicação web (Next.js 16, em container).                                                 |
| `apps/mobile`              | App Android/iOS (Expo / React Native).                                                    |
| `testes/ponta-a-ponta`     | Testes do sistema inteiro com PostgreSQL e RabbitMQ reais.                                |
| `infra`                    | PostgreSQL (papéis e bancos), RabbitMQ (definições) e Caddy (proxy de referência).        |
| `docs`                     | Toda a documentação: arquitetura, ADRs, segurança, dados, guias e requisitos.             |

## Começando (desenvolvimento)

Requisitos: Node 26 (`.nvmrc`), npm 11.20+ e Docker.

```bash
npm ci                 # instala exatamente o lockfile (scripts de instalação só os aprovados)
npm run configurar     # cria os .env com segredos aleatórios (cada dev tem os seus)
npm run infra:subir    # PostgreSQL + RabbitMQ locais
npm run banco:migrar   # aplica as migrações de cada serviço
npm run dev            # sobe contratos, núcleo, identidade, equipe, execução, desenvolvimento, gateway e web juntos
```

Crie a primeira unidade e a diretora (o link impresso serve para ela definir a senha):

```bash
npm run cli:criar-unidade -w @central/identidade -- --unidade "Unidade DEQ" --email diretora@exemplo.com --nome "Nome"
```

Abra http://localhost:3000. Guia completo: [docs/guias/como-rodar.md](docs/guias/como-rodar.md).

## Comandos do dia a dia

| Comando             | Para quê                                                     |
| ------------------- | ------------------------------------------------------------ |
| `npm run verificar` | Tudo que a CI roda: formato, lint, tipos e testes.           |
| `npm test`          | Testes (unidade, integração com containers e ponta a ponta). |
| `npm run lint`      | oxlint com regras de tipos.                                  |
| `npm run typecheck` | TypeScript estrito em todos os pacotes.                      |
| `npm run format`    | Formata com Prettier.                                        |

## Documentação

Comece por [docs/README.md](docs/README.md). Para contribuir, leia [CONTRIBUTING.md](CONTRIBUTING.md);
para reportar uma falha de segurança, [SECURITY.md](SECURITY.md).

## Licença

**Não há licença de uso. Todos os direitos reservados.** O repositório é público para consulta
([ADR 0022](docs/adr/0022-seguranca-da-ci.md#repositório-público-atualização-de-17122026)), mas o código não é
aberto: sem autorização por escrito do responsável, ninguém pode copiar, modificar, distribuir nem usar este código,
no todo ou em parte. Ver o código não dá nenhum desses direitos, além do mínimo que os Termos de Serviço do GitHub
exigem de repositório público (ver e fazer fork dentro do próprio GitHub). As dependências de terceiros seguem as
licenças delas.
