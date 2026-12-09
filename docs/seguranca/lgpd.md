# LGPD (proteção de dados pessoais)

Este documento orienta o time; não substitui análise jurídica. Pontos em aberto estão em
[requisitos/pendencias.md](../requisitos/pendencias.md).

## Dados pessoais tratados hoje

| Dado                                                                               | Titular                | Onde                | Finalidade                           |
| ---------------------------------------------------------------------------------- | ---------------------- | ------------------- | ------------------------------------ |
| Nome, e-mail, hash de senha, sessões (IP, navegador)                               | Usuárias do sistema    | banco da identidade | Acesso e segurança                   |
| Nome, código MK, telefone, e-mail, data de início, iniciadora, status, observações | Consultoras            | banco da equipe     | Gestão da unidade                    |
| Histórico de alterações (cópia dos dados acima e nome de quem alterou)             | Consultoras e usuárias | banco da equipe     | Rastreabilidade ("quem mudou o quê") |
| Nome, código, status (sem contato)                                                 | Consultoras            | eventos no RabbitMQ | Integração entre serviços            |

Módulos futuros trarão potenciais e clientes (com consentimentos, conforme o PDF).

## Princípios aplicados

- **Minimização**: eventos sem contato pessoal; logs sem dados pessoais; campo "observações" com aviso para não
  registrar dados sensíveis (saúde, religião, documentos).
- **Segurança**: isolamento por unidade, menor privilégio, criptografia em trânsito (HTTPS), hash forte de senha.
- **Acesso por necessidade**: a consultora não vê dados das colegas.
- **Rastreabilidade**: histórico somente acréscimo.
- **Sem dados reais em desenvolvimento e testes**: use dados fictícios (`@exemplo.test`).

## Pendências (precisam de decisão)

Há uma [proposta com recomendação para cada item](lgpd-proposta.md) aguardando a decisão da diretora.

- Base legal e consentimentos por tipo de dado (consultoras, potenciais, clientes).
- **Prazo de retenção** dos cadastros arquivados e do histórico (hoje: indefinido; o histórico guarda cópias).
- Procedimento para pedidos de titulares (acesso, correção, eliminação). A aplicação não apaga consultoras
  (arquiva); a eliminação definitiva será um procedimento administrativo próprio, com registro.
- Encarregado (DPO) e canal de contato; registro das operações de tratamento.
- Contrato e localização dos provedores (hospedagem, e-mail, backup).
