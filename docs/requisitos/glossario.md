# Glossário

Termos do negócio e do sistema. Itens marcados "(a confirmar)" dependem do regulamento oficial.

| Termo                                 | Significado                                                                                                                                                                     |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unidade / Diretorado                  | Grupo de consultoras liderado por uma diretora. No código: "unidade"; no Better Auth: `organization`.                                                                           |
| Diretora                              | Líder da unidade; papel `diretora` (dona da unidade no sistema).                                                                                                                |
| Administrador(a)                      | Pessoa que gerencia a unidade em nome da diretora; papel `administrador`.                                                                                                       |
| Consultora                            | Revendedora independente da unidade; cadastro em `consultora` e, se tiver login, papel `consultora`.                                                                            |
| Código MK                             | Identificador oficial da consultora na Mary Kay; único por unidade no sistema. Tem 6 caracteres (o formato exato está nas pendências).                                          |
| Iniciadora                            | Consultora que trouxe outra para o negócio.                                                                                                                                     |
| Potencial                             | Pessoa abordada que pode virar consultora (funil de inícios).                                                                                                                   |
| Início                                | Nova consultora que começou no negócio (conversão de potencial).                                                                                                                |
| Status oficial                        | Situação de atividade da consultora no sistema da Mary Kay: A1–A3 ativa, P1–P3 inativa, T terminada, N nova (confirmado pela diretora em 05/12/2026).                           |
| A3                                    | Terceiro mês do status ativa, o segundo depois do mês do pedido (confirmado pela diretora em 05/12/2026). O PDF usa em "preferência 40 A3".                                     |
| APN                                   | Rótulo interno da base de reativação: consultoras com status P1 a P3 ou T, regra confirmada pela diretora em 05/12/2026. A sigla não tem definição oficial confirmada.          |
| Ativa                                 | Consultora com status A1, A2 ou A3. Fica ativa com pedido de pelo menos 225 pontos no mês (A1) e segue ativa nos dois meses seguintes.                                          |
| Reativação                            | Trazer de volta à atividade uma consultora inativa. No sistema, só é confirmada quando o status oficial dela passa a um status ativo (ADR 0025).                                |
| Acompanhamento de reativação          | O plano de ação de uma consultora da base: etapas, contatos e desfecho (reativada ou encerrada).                                                                                |
| Desarquivar                           | Tirar o cadastro de uma consultora do arquivo; ela volta às listas. Na API e no evento chama-se `reativar` / `consultora.reativada`, por motivo histórico.                      |
| Passo a passo                         | Rotina diária com mínimos de vendas em três grupos (a diretora ainda vai definir) e abordagens.                                                                                 |
| Pós-venda / 2 + 2 + 2                 | Contato com a cliente 2 dias, 2 semanas e 2 meses depois da compra (confirmado pela diretora em 05/12/2026). Não são os grupos do passo a passo.                                |
| Cliente                               | Pessoa que compra produtos da unidade. A ficha é da unidade e só tem opções fechadas, sem texto livre nem dado de saúde.                                                        |
| Canal preferido                       | Como falar com a cliente no atendimento e no pós-venda (WhatsApp, ligação, e-mail ou presencial). Não autoriza ofertas.                                                         |
| Consentimento de ofertas              | O "sim" da cliente para receber ofertas, promoções e lançamentos, com data, canal e o texto aceito. Cada concessão e revogação fica registrada.                                 |
| Compromisso                           | Item da agenda (entrevista de início, apresentação, treinamento, retorno ou reunião). O PDF diz "evento"; no código é "compromisso", porque evento é a mensagem entre serviços. |
| Universidade MK                       | Catálogo de 7 treinamentos oficiais acompanhados por consultora, cada um com categoria (Negócio, Produtos, Carreira, Digital, Liderança ou Início).                             |
| Trilha individual                     | Plano de desenvolvimento (ex.: 30 dias) por consultora. No sistema: a trilha padrão da unidade e o plano individual de cada consultora.                                         |
| Trilha padrão                         | Sequência de etapas (um dia cada: tema, conteúdo, tarefa e link) cadastrada pela diretora para a unidade.                                                                       |
| Plano individual                      | Cópia da trilha padrão para uma consultora, com objetivo e prazo, que pode ser ajustada sem mudar a trilha. Cada etapa marca "assistiu" e "executou".                           |
| Qualificação / Diretoria / Carro Rosa | Marcos de carreira e prêmios com critérios oficiais (a confirmar).                                                                                                              |
| DIQ                                   | Diretora em qualificação: período em que a consultora se qualifica para diretora. Meta informada pela diretora: 30.000 pontos e 40 elegíveis (a confirmar no regulamento).      |
| Em Sintonia                           | Portal oficial da Mary Kay para consultoras e diretoras; de lá vêm os relatórios para importação (formato a confirmar).                                                         |
| Token de contexto                     | JWT curto que o gateway obtém da identidade e envia aos serviços (quem, unidade, papel).                                                                                        |
| RLS                                   | Row-Level Security: o PostgreSQL só mostra linhas da unidade da transação.                                                                                                      |
| Caixa de saída (outbox)               | Tabela onde o evento é gravado junto com o dado, para ser publicado depois sem se perder.                                                                                       |
