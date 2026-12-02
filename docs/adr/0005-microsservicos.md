# 0005 — Microsserviços (substitui o monólito modular)

- Situação: Aceita
- Data: 2026-12-01
- Substitui: a definição inicial de "API NestJS como monólito modular, sem estado" (não chegou a ser versionada)

## Contexto

A especificação inicial pedia uma API NestJS (adaptador Fastify) como **monólito modular** sem estado.
A base foi construída assim e, no mesmo dia, a pessoa responsável decidiu mudar para **microsserviços**.
Motivos declarados:

1. **Deploy e escala independentes**: cada parte sobe, atualiza e escala sozinha.
2. **Times separados**: devs/times diferentes cuidando de serviços diferentes, com autonomia.
3. **Crescimento previsto**: muitas unidades/diretoras usando o sistema no futuro.

## Decisão

- Serviços divididos pelas **áreas do PDF** + identidade:
  - `identidade`: login, sessões, unidades, membros, papéis, convites (Better Auth);
  - `equipe`: consultoras (cadastro único), potenciais, reativação;
  - `execucao` (quando construído): clientes e vendas, passo a passo, tarefas, agenda;
  - `desenvolvimento` (quando construído): Universidade MK, trilhas individuais, metas.
- Um **gateway** como única porta pública ([0013](0013-gateway-e-token-de-contexto.md)).
- **Um banco por serviço** ([0014](0014-banco-por-servico.md)).
- Comunicação assíncrona por **RabbitMQ** com caixa de saída ([0015](0015-mensageria-rabbitmq-outbox.md));
  chamadas síncronas só de cliente → gateway → serviço.
- Todos continuam **sem estado** em memória (escala horizontal).
- Plataforma de produção: **ainda não decidida** (pendência); configuração neutra de containers.

## Alternativas consideradas

- **Manter o monólito modular**: menos peças e menos superfície de ataque; descartado pelos motivos acima.
  Os módulos já tinham fronteiras próprias e viraram serviços quase sem reescrita.
- **Um serviço por tela (11+)**: independência máxima, mas operação e superfície muito maiores para o
  tamanho atual.
- **Só separar a identidade**: menos operação; não atende os motivos 1 e 2 para as outras áreas.

## Consequências

Melhora:

- Deploy, escala e propriedade de código por serviço.
- Falha isolada: um serviço fora do ar não derruba os outros (eventos ficam na fila).

Piora (e como tratamos):

- **Mais superfície de ataque** (mais endpoints e credenciais) → nada confia na rede: chave do gateway,
  token de contexto assinado, rede segmentada, usuário de mensageria por serviço.
- **Sem transação entre áreas**: regras que cruzam serviços passam a ter **consistência eventual** por
  eventos (ex.: início confirmado → consultora → metas). Documentar cada regra afetada em
  [requisitos/regras-de-negocio.md](../requisitos/regras-de-negocio.md).
- **Operação mais pesada**: logs e rastreamento distribuídos (hoje: `x-request-id` propagado do gateway aos
  serviços; rastreamento OpenTelemetry é pendência), mais imagens, mais migrações.
- **Testes mais caros**: suíte ponta a ponta com todos os serviços (`testes/ponta-a-ponta`).
