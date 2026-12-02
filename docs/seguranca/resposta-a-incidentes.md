# Resposta a incidentes (roteiro inicial)

## Suspeita de vazamento de segredo

| Segredo                  | Como trocar                                               | Efeito                                                  |
| ------------------------ | --------------------------------------------------------- | ------------------------------------------------------- |
| `BETTER_AUTH_SECRET`     | Gerar novo e reiniciar a identidade                       | Todas as sessões deixam de valer (todos entram de novo) |
| `CHAVE_DO_GATEWAY`       | Gerar nova e atualizar gateway e identidade juntos        | Indisponibilidade de segundos durante a troca           |
| `CONTEXTO_CHAVE_PRIVADA` | Nova chave com `kid` novo; tokens antigos expiram em 60 s | Serviços buscam a chave nova pelo JWKS                  |
| Senhas de banco/RabbitMQ | Trocar no banco/broker e no cofre de segredos             | Reinício dos serviços afetados                          |

## Conta comprometida

1. Diretora/administração remove a pessoa da unidade (perde o acesso na hora) ou ela redefine a senha
   (encerra as outras sessões).
2. Verifique o histórico de alterações dos registros que a conta mexeu (`/api/consultoras/:id/historico`).

## Vulnerabilidade em dependência

Siga [dependencias.md](dependencias.md) (exceção para correção urgente).

## Registro

Todo incidente: o que aconteceu, quando, dados afetados, ações tomadas. Incidente com dados pessoais pode
exigir comunicação à ANPD e aos titulares (LGPD, art. 48) — acione a responsável pelo tratamento.
