# Glossário

Termos do negócio e do sistema. Itens marcados "(a confirmar)" dependem do regulamento oficial.

| Termo                                 | Significado                                                                                                                                                                     |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unidade / Diretorado                  | Grupo de consultoras liderado por uma diretora. No código: "unidade"; no Better Auth: `organization`.                                                                           |
| Diretora                              | Líder da unidade; papel `diretora` (dona da unidade no sistema).                                                                                                                |
| Administrador(a)                      | Pessoa que gerencia a unidade em nome da diretora; papel `administrador`.                                                                                                       |
| Consultora                            | Revendedora independente da unidade; cadastro em `consultora` e, se tiver login, papel `consultora`.                                                                            |
| Código MK                             | Identificador oficial da consultora na Mary Kay; único por unidade no sistema.                                                                                                  |
| Iniciadora                            | Consultora que trouxe outra para o negócio.                                                                                                                                     |
| Potencial                             | Pessoa abordada que pode virar consultora (funil de inícios).                                                                                                                   |
| Início                                | Nova consultora que começou no negócio (conversão de potencial).                                                                                                                |
| Status oficial                        | Situação de atividade da consultora no sistema da Mary Kay. Proposta: A1–A3 ativa, P1–P3 inativa, T terminada, N nova (a confirmar; ver pendências).                            |
| A3                                    | Terceiro mês do status "ativa", segundo a proposta de status (a confirmar). O PDF usa em "preferência 40 A3".                                                                   |
| APN                                   | Classificação usada para elegibilidade de reativação (a confirmar).                                                                                                             |
| Ativa                                 | Consultora em atividade conforme critério oficial (a confirmar).                                                                                                                |
| Reativação                            | Trazer de volta à atividade uma consultora inativa.                                                                                                                             |
| Passo a passo / 2 + 2 + 2             | Rotina diária com mínimos de vendas em três grupos (a definir) e abordagens.                                                                                                    |
| Compromisso                           | Item da agenda (entrevista de início, apresentação, treinamento, retorno ou reunião). O PDF diz "evento"; no código é "compromisso", porque evento é a mensagem entre serviços. |
| Universidade MK                       | Catálogo de 7 treinamentos oficiais acompanhados por consultora.                                                                                                                |
| Trilha individual                     | Plano de desenvolvimento (ex.: 30 dias) por consultora.                                                                                                                         |
| Qualificação / Diretoria / Carro Rosa | Marcos de carreira e prêmios com critérios oficiais (a confirmar).                                                                                                              |
| Em Sintonia                           | Portal oficial da Mary Kay para consultoras e diretoras; de lá vêm os relatórios para importação (formato a confirmar).                                                         |
| Token de contexto                     | JWT curto que o gateway obtém da identidade e envia aos serviços (quem, unidade, papel).                                                                                        |
| RLS                                   | Row-Level Security: o PostgreSQL só mostra linhas da unidade da transação.                                                                                                      |
| Caixa de saída (outbox)               | Tabela onde o evento é gravado junto com o dado, para ser publicado depois sem se perder.                                                                                       |
