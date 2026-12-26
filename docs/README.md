# Documentação da Central do Diretorado

Regra do projeto: **toda mudança vem com a documentação dela e com o porquê**. Se você não achar aqui a
explicação de algo que existe no código, isso é um defeito de documentação — abra uma tarefa.

## Por onde começar

1. [Visão geral da arquitetura](arquitetura/visao-geral.md) — serviços, redes, dados e fluxo de uma requisição.
2. [Como rodar](guias/como-rodar.md) — ambiente local em 5 comandos.
3. [Decisões (ADRs)](adr/README.md) — o porquê de cada escolha.
4. [Segurança: controles](seguranca/controles.md) — o que protege o sistema e onde está testado.

## Arquitetura

- [Visão geral](arquitetura/visao-geral.md)
- [Segurança entre serviços](arquitetura/seguranca-entre-servicos.md) — gateway, token de contexto, chave do gateway
- [Eventos (RabbitMQ)](arquitetura/eventos.md) — caixa de saída, contrato, consumidores idempotentes

## Serviços

- [Gateway](servicos/gateway.md)
- [Identidade](servicos/identidade.md) — login, unidades, papéis, convites
- [Equipe](servicos/equipe.md) — consultoras, potenciais, histórico de alterações
- [Execução](servicos/execucao.md) — tarefas, agenda, clientes, vendas e passo a passo
- [Desenvolvimento](servicos/desenvolvimento.md) — Universidade MK, metas e trilhas individuais

## API

- [Referência das rotas](api/referencia.md)
- [Erros (Problem Details)](api/erros.md)

## Dados

- [Modelo de dados](dados/modelo.md)
- [Papéis do banco (dono x aplicação)](dados/papeis-do-banco.md)
- [Migrações](dados/migracoes.md)

## Segurança

- [Controles](seguranca/controles.md) · [Modelo de ameaças](seguranca/modelo-de-ameacas.md)
- [Autenticação](seguranca/autenticacao.md) · [Logs](seguranca/logs.md) · [Dependências](seguranca/dependencias.md)
- [LGPD](seguranca/lgpd.md) · [Teste de balanceamento](seguranca/lgpd-teste-de-balanceamento.md) ·
  [Aviso de privacidade](seguranca/aviso-de-privacidade.md) · [Resposta a incidentes](seguranca/resposta-a-incidentes.md)

## Guias

- [Como rodar](guias/como-rodar.md) · [Configuração (variáveis)](guias/configuracao.md)
- [Primeiro acesso (criar unidade)](guias/primeiro-acesso.md)
- [Criar um serviço ou módulo](guias/criar-servico.md)
- [Testes](guias/testes.md) · [Qualidade e CI](guias/qualidade.md) · [Deploy](guias/deploy.md) · [Demonstração (temporária)](guias/demonstracao.md)
- [Web: estilo e regras de tela](web/estilo.md) · [App: estrutura e regras de tela](app/estilo.md)

## Requisitos

- [Telas (resumo do PDF)](requisitos/telas.md) · [Regras de negócio](requisitos/regras-de-negocio.md)
- [Pendências (decisões em aberto)](requisitos/pendencias.md) · [Glossário](requisitos/glossario.md)
- [Cronograma](requisitos/cronograma.md) · [Relatório de 19/12/2026](requisitos/relatorio-de-19-12.md)
