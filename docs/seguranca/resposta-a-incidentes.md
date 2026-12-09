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

## Incidente com dados pessoais

A comunicação e o registro seguem a LGPD (art. 48) e a [Res. CD/ANPD nº 15/2024][res-15]. O aviso do operador em 24
horas é uma cláusula do contrato de operador ([LGPD](lgpd.md#papéis)).

1. **Operador → controladora em até 24 horas.** A empresa que opera o sistema avisa a diretora da unidade afetada em
   até 24 horas depois de saber do incidente, mesmo sem ter todos os detalhes. Se o incidente veio de um
   suboperador (hospedagem, e-mail, backup), o prazo conta de quando o operador soube.
2. **Controladora → ANPD e titulares em 3 dias úteis.** Só o incidente que possa causar risco ou dano relevante às
   titulares precisa ser comunicado. Nesse caso, a diretora comunica a ANPD e as titulares afetadas em até 3 dias
   úteis, contados de quando se sabe que dados pessoais foram afetados (LGPD, art. 48;
   [Res. CD/ANPD nº 15/2024][res-15]). O agente de pequeno porte tem prazo em dobro, mas o objetivo é cumprir os 3
   dias úteis: o prazo em dobro só vale enquanto a diretora for agente de pequeno porte sem tratamento de alto risco
   ([LGPD](lgpd.md#alto-risco-e-larga-escala)).
3. **Contenção:** troque os segredos (tabela acima), remova acessos e, se um dado foi alterado ou apagado sem
   autorização, restaure o backup seguindo o [deploy](../guias/deploy.md#backup-e-restauração). A restauração refaz
   as exclusões feitas depois do backup.

## Registro

Todo incidente é registrado, comunicado ou não à ANPD:

- o que aconteceu e quando;
- quando o operador e a controladora souberam;
- os dados e as titulares afetadas;
- as ações tomadas;
- se houve comunicação e, se não houve, por quê.

O registro fica guardado por **5 anos** ([Res. CD/ANPD nº 15/2024][res-15]).

[res-15]: https://sintse.tse.jus.br/documentos/2024/Abr/26/diario-oficial-da-uniao-secao-1/autoridade-nacional-de-protecao-de-dados-resolucao-no-15-de-24-de-abril-de-2024-aprova-o-regulamento
