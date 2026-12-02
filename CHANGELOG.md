# Registro de mudanças

Mudanças relevantes do sistema. O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/),
e as versões seguirão o [Versionamento Semântico](https://semver.org/lang/pt-BR/) a partir do primeiro
lançamento. Todo PR com mudança visível atualiza a seção "Não lançado".

## [Não lançado]

### Adicionado

- **Arquitetura de microsserviços** ([ADR 0005](docs/adr/0005-microsservicos.md)): gateway, identidade e
  equipe em NestJS 12 (Fastify), cada um com banco próprio no PostgreSQL 18, e eventos pelo RabbitMQ 4 com
  caixa de saída transacional.
- **Gateway**: única porta pública da API. Tem tabela de rotas explícita, lista de cabeçalhos permitidos
  por rota, limite de tamanho, CSRF por origem e troca da sessão por um token de contexto.
- **Identidade**:
  - login com e-mail e senha (Better Auth, Argon2id, recusa de senha vazada);
  - unidades, papéis (diretora, administrador, consultora) e convites;
  - criação de unidade pela linha de comando;
  - emissão do token de contexto (EdDSA, 60 s) e publicação das chaves (JWKS).
- **Equipe**: cadastro de consultoras com código MK único por unidade, iniciadora e status oficial
  ("A confirmar" quando vazio). Inclui busca, arquivamento, histórico de alterações e os eventos
  `consultora.*`.
- **Potenciais** (tela 03): funil com as etapas do PDF, contatos (somente acréscimo), retornos atrasados e
  resumo (contatos do dia, inícios do mês). A confirmação de início cria ou vincula a consultora numa
  transação só e publica `potencial.convertido`. O painel passou a mostrar os indicadores do funil.
- **Isolamento por unidade** com RLS forçado no PostgreSQL. Cada serviço verifica na partida que não
  roda como superusuário nem como dono das tabelas, e que toda tabela com `unidade_id` tem RLS.
- **Web** (Next.js 16): telas de entrar, definir senha, aceitar convite, escolher unidade, painel,
  consultoras, e equipe e acessos. Tem CSP com nonce e o mesmo domínio da API.
- **App** (Expo): telas de entrar, escolher unidade e consultoras. A sessão fica no armazenamento seguro
  do aparelho.
- **Ambiente local**:
  - Docker Compose com PostgreSQL e RabbitMQ;
  - perfil `completo` com todos os serviços em containers endurecidos e proxy Caddy;
  - segredos gerados por `npm run configurar`.
- **CI**: formato, lint com tipos, TypeScript estrito, testes com containers reais, auditoria de
  dependências, CodeQL, revisão de dependências e build das imagens. Dependabot com espera de 7 dias.
- **Documentação**: arquitetura, 19 ADRs, segurança, dados, API, guias e requisitos.

### Mudou

- A API, inicialmente planejada como monólito modular, passou a ser um conjunto de microsserviços antes
  do primeiro lançamento ([ADR 0005](docs/adr/0005-microsservicos.md)).
- O Zod agora vem configurado do pacote de contratos (português e sem compilação em tempo de execução), em
  vez de uma chamada no ponto de entrada de cada aplicação ([ADR 0020](docs/adr/0020-zod-sem-compilacao.md)).
  Isso corrige as mensagens em inglês nos formulários da web e a violação de CSP nas telas com formulário.
  Importar `zod` direto falha no lint.
- Erros vindos do framework ou de bibliotecas (sem `codigo`) saem com texto padrão em português. A recusa
  de CSRF ganhou o código `ORIGEM_RECUSADA` ([docs/api/erros.md](docs/api/erros.md)).
- No Docker Compose, banco, mensageria e proxy também voltam sozinhos quando o Docker reinicia; antes, os
  serviços ficavam em loop de reinício sem o banco.
- Na web, textos longos sem espaço (nomes, e-mails) quebram em vez de alargar a página no celular, e as
  tabelas rolam dentro do próprio cartão.

### Segurança

- `cross-spawn` forçado na versão 7.1.0 (GHSA-ghv9-86vm-4v8m), com exceção temporária à idade mínima de
  pacotes ([docs/seguranca/dependencias.md](docs/seguranca/dependencias.md)).
