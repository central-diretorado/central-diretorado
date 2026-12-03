# Visão geral da arquitetura

## Em uma frase

Microsserviços em TypeScript atrás de um **gateway**, cada serviço com o **próprio banco** PostgreSQL,
conversando por **eventos** no RabbitMQ; web (Next.js) e app (Expo) usam a mesma API pelo mesmo domínio.
Motivos da escolha: [ADR 0005](../adr/0005-microsservicos.md).

## Componentes

```mermaid
flowchart TB
  subgraph clientes[Clientes]
    navegador[Navegador]
    app[App Expo]
  end
  subgraph borda[Rede de borda: 172.28.0.0/24 no compose]
    proxy[Proxy reverso<br/>HTTPS, X-Forwarded-For]
    web[Web Next.js<br/>SSR + CSP com nonce]
    gateway[Gateway]
  end
  subgraph interna[Rede interna: sem acesso a partir da borda]
    identidade[Identidade]
    equipe[Equipe]
    execucao[Execução]
    desenvolvimento[Desenvolvimento - futuro]
    bd[(PostgreSQL<br/>um banco por serviço)]
    rabbit[[RabbitMQ<br/>central.eventos]]
  end
  navegador --> proxy
  app --> proxy
  proxy -->|/api/*| gateway
  proxy -->|páginas| web
  web -->|SSR com o cookie do usuário| gateway
  gateway --> identidade
  gateway --> equipe
  gateway --> execucao
  gateway -.-> desenvolvimento
  identidade --> bd
  equipe --> bd
  execucao --> bd
  equipe --> rabbit
  rabbit -.-> desenvolvimento
  rabbit -.-> execucao
```

| Componente               | Responsabilidade                                                                             | Dados                     |
| ------------------------ | -------------------------------------------------------------------------------------------- | ------------------------- |
| Proxy reverso            | HTTPS, um único domínio público, IP real do cliente.                                         | —                         |
| Web                      | Telas; lê dados no servidor (SSR) e envia formulários pelo mesmo domínio.                    | —                         |
| Gateway                  | Única porta pública da API. Cabeçalhos, CSRF, limites, troca sessão→token, roteamento.       | —                         |
| Identidade               | Better Auth: login, sessões, unidades, membros, papéis, convites. Emite o token de contexto. | `central_identidade`      |
| Equipe                   | Consultoras (cadastro único), histórico e potenciais; depois reativação. Publica eventos.    | `central_equipe`          |
| Execução                 | Tarefas e agenda; depois passo a passo e clientes e vendas. Ainda sem eventos.               | `central_execucao`        |
| Desenvolvimento (futuro) | Universidade MK, trilhas individuais, metas.                                                 | `central_desenvolvimento` |

A divisão segue as três áreas do PDF (gestão da equipe, execução diária, desenvolvimento) mais a
identidade. Serviços novos nascem quando o módulo deles for construído (cronograma em
[requisitos/cronograma.md](../requisitos/cronograma.md)).

## Fluxo de uma requisição protegida

```mermaid
sequenceDiagram
  autonumber
  participant N as Navegador/App
  participant G as Gateway
  participant I as Identidade
  participant E as Equipe
  participant BD as PostgreSQL (equipe)
  N->>G: GET /api/consultoras (cookie de sessão)
  G->>G: cabeçalhos de segurança, CSRF, limite por IP, caminho normalizado
  G->>I: POST /interno/contexto (cookie + chave do gateway)
  I->>I: sessão válida? unidade ativa? é membro AGORA?
  I-->>G: token de contexto (JWT Ed25519, 60 s)
  G->>E: GET /api/consultoras (Authorization: Bearer token, SEM cookie)
  E->>E: verifica assinatura (JWKS da identidade) e permissão do papel
  E->>BD: transação com app.unidade_id = unidade do token (RLS)
  BD-->>E: só linhas da unidade
  E-->>G: 200 JSON
  G-->>N: 200 JSON (só cabeçalhos permitidos)
```

Detalhes e ameaças consideradas: [seguranca-entre-servicos.md](seguranca-entre-servicos.md).

## Princípios que valem para todo serviço

1. **Sem estado em memória.** Sessões ficam no banco da identidade; nenhum serviço guarda dado de
   usuário entre requisições. Qualquer instância atende qualquer requisição; escala horizontal.
2. **Nada confia na rede.** Serviço de domínio só atende com token de contexto válido; a identidade só
   atende o gateway (chave interna). Ver [ADR 0013](../adr/0013-gateway-e-token-de-contexto.md).
3. **Um banco por serviço.** Um serviço nunca lê a tabela de outro; dados de outro domínio chegam por
   token (quem é o usuário) ou por evento. Ver [ADR 0014](../adr/0014-banco-por-servico.md).
4. **Isolamento por unidade no banco** (RLS), além do filtro no código. Ver [ADR 0006](../adr/0006-isolamento-por-unidade-com-rls.md).
5. **Menor privilégio** em tudo: papel de banco sem DDL, usuário de RabbitMQ que só publica, container
   sem root e com sistema de arquivos só leitura.
6. **Falha fechada.** Rota sem regra de acesso é negada; sem unidade na transação, o banco não devolve
   nada; configuração insegura em produção impede o serviço de subir.

## Código compartilhado

- `@central/contratos`: o que os serviços e clientes **combinam** (schemas, tipos, papéis, eventos).
- `@central/nucleo`: infraestrutura técnica comum (HTTP seguro, token, banco com RLS, erros, logs,
  saúde, mensageria). **Sem regra de negócio** — senão os serviços viram um monólito distribuído.
  Ver [ADR 0016](../adr/0016-nucleo-compartilhado.md).

## Onde cada coisa roda

- **Desenvolvimento:** serviços e web com `npm run dev`; PostgreSQL e RabbitMQ no Docker. No
  desenvolvimento o Next encaminha `/api/*` para o gateway (não há proxy reverso).
- **Perfil "completo" do compose:** a mesma topologia de produção, em containers, com Caddy em
  https://localhost:8443.
- **Produção:** plataforma ainda não escolhida (pendência registrada). A configuração é neutra
  (containers). Checklist: [guias/deploy.md](../guias/deploy.md).
