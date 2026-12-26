# LGPD (proteção de dados pessoais)

Este documento traz as regras de LGPD do sistema. Ele orienta o time, mas não substitui análise jurídica.

- **De onde vêm as regras:** da [proposta](lgpd-proposta.md) de 09/12/2026, com os ajustes da revisão. O motivo de
  cada regra está na proposta.
- **Aprovação:** as escolhas de quem dirige a unidade foram **aprovadas por escrito em 10/12/2026** pelo diretor, que
  é o controlador desta unidade:
  - as bases legais, com o teste de balanceamento;
  - os prazos de retenção;
  - a ficha da cliente;
  - o canal;
  - o prazo de 15 dias para os titulares.

  As provas ficam fora do repositório. O [aviso de privacidade](aviso-de-privacidade.md) é texto novo: aguarda a
  leitura do advogado e a aprovação do diretor. O que é exigência legal vale pela norma citada.

- **O que ainda falta construir:** está em [pendências](../requisitos/pendencias.md#lgpd).
- **Dados reais:** antes de importar os dados reais da Central atual, faça tudo o que a seção "Antes de importar
  dados reais" pede.

## Papéis

- **Controlador:** quem dirige cada unidade, porque é quem decide para que e como os dados são usados.
  - Cada unidade é um controlador separado.
  - O isolamento por unidade ([ADR 0006](../adr/0006-isolamento-por-unidade-com-rls.md)) impede que uma unidade veja
    os dados da outra.
- **Operador:** a empresa que hospeda e mantém o sistema.
  - Só trata os dados conforme as instruções do controlador (art. 39).
  - Tem um contrato de operador com o controlador, que define a finalidade, a segurança, o sigilo e a eliminação
    dos dados no fim do contrato.
  - O contrato também traz a **lista de suboperadores** (hospedagem, e-mail, backup), mantida em dia e informada ao
    controlador.
  - O operador **avisa o controlador de qualquer incidente em até 24 horas** depois de saber dele
    ([resposta a incidentes](resposta-a-incidentes.md#incidente-com-dados-pessoais)).

## Dados pessoais tratados hoje

Esta tabela é também o registro das operações de tratamento (art. 37), na forma simplificada do pequeno porte. Todo
módulo novo com dado pessoal entra nela.

| Dado                                                                                       | Titular                  | Onde                     | Finalidade                           | Base legal                             |
| ------------------------------------------------------------------------------------------ | ------------------------ | ------------------------ | ------------------------------------ | -------------------------------------- |
| Nome, e-mail, hash de senha                                                                | Usuárias do sistema      | banco da identidade      | Acesso                               | Legítimo interesse (acesso seguro)     |
| Sessões: IP, navegador, data e hora                                                        | Usuárias do sistema      | banco da identidade      | Segurança e registro de acesso       | Obrigação legal (Marco Civil, art. 15) |
| Convites: e-mail e papel                                                                   | Pessoas convidadas       | banco da identidade      | Dar acesso à unidade                 | Legítimo interesse                     |
| Nome, código MK, telefone, e-mail, data de início, iniciadora, status oficial, observações | Consultoras              | banco da equipe          | Gestão da unidade                    | Legítimo interesse                     |
| Potenciais: nome, telefone, e-mail, etapa, próxima ação, retorno, iniciadora, observações  | Potenciais               | banco da equipe          | Recrutamento                         | Legítimo interesse                     |
| Contatos com potenciais: data, canal, resposta, interesse                                  | Potenciais               | banco da equipe          | Recrutamento                         | Legítimo interesse                     |
| Confirmação de 18 anos ou mais dos potenciais: data e quem confirmou                       | Potenciais               | banco da equipe          | Não cadastrar menores de 18 anos     | O mesmo do potencial                   |
| Reativação: etapa, próxima ação, observações, contatos, resultado, motivo do encerramento  | Consultoras              | banco da equipe          | Apoio à volta da consultora          | Legítimo interesse                     |
| Tarefas e compromissos de uma consultora ou potencial: título, descrição, resultado, local | Consultoras e potenciais | banco da execução        | Organizar o trabalho da diretora     | Legítimo interesse                     |
| Passo a passo aplicado a uma consultora ou potencial: roteiro, início, andamento           | Consultoras e potenciais | banco da execução        | Acompanhar a rotina guiada           | Legítimo interesse                     |
| Registros de curso: status, data de conclusão, observações                                 | Consultoras              | banco do desenvolvimento | Acompanhar a formação                | Legítimo interesse                     |
| Planos individuais: objetivo, prazo, observações, quando assistiu e executou cada etapa    | Consultoras              | banco do desenvolvimento | Acompanhar a formação                | Legítimo interesse                     |
| Clientes: nome, telefone, e-mail, tipo de pele, necessidades, interesses, canal preferido  | Clientes                 | banco da execução        | Atendimento, venda e pós-venda       | Contrato e legítimo interesse          |
| Confirmação de 18 anos ou mais das clientes: data e quem confirmou                         | Clientes                 | banco da execução        | Não cadastrar menores de 18 anos     | O mesmo da cliente                     |
| Consentimento de ofertas: sim ou não, data, canal, texto aceito, quem registrou            | Clientes                 | banco da execução        | Ofertas e prova do consentimento     | Consentimento (art. 7º, I)             |
| Vendas: dia da compra, itens, preço e custo, cancelamento e motivo, quem registrou         | Clientes                 | banco da execução        | Venda e cobrança                     | Execução de contrato (art. 7º, V)      |
| Recebimentos e estornos: dia, valor, quem registrou e quem removeu                         | Clientes                 | banco da execução        | Cobrança e devolução                 | Execução de contrato (art. 7º, V)      |
| Nome que entra no texto do consentimento de ofertas                                        | Diretora                 | banco da execução        | Montar o texto do consentimento      | Legítimo interesse                     |
| Histórico de alterações: cópia dos dados acima e nome de quem alterou                      | Todos os acima           | banco de cada serviço    | Rastreabilidade ("quem mudou o quê") | O mesmo do dado copiado                |
| Nome, código, status (sem contato)                                                         | Consultoras              | eventos no RabbitMQ      | Integração entre serviços            | Legítimo interesse                     |

O pós-venda, a reposição e as indicações (tela 05) entram nesta tabela quando forem construídos, com as regras
abaixo. As vendas e os recebimentos entram na exportação a pedido da titular, com a cliente, sem o custo unitário
dos itens, que é segredo comercial da consultora (art. 19, II). Na eliminação, entram com o PR da eliminação
([ADR 0029](../adr/0029-retencao-por-anonimizacao.md)); o dia da última compra é o que conta os 24 meses da
anonimização.

### Campos de texto livre

Os campos de texto livre sobre uma pessoa mostram, na web e no app, o aviso "Não anote informações de saúde, como
alergias, gestação, medicamentos ou condições de pele." O texto vem de `AVISO_DE_DADOS_SENSIVEIS`
(`packages/contratos/src/comum.ts`). Campo novo desse tipo usa a mesma constante e entra nesta lista.

- Consultoras: observações.
- Potenciais: observações e resposta do contato.
- Reativação: observações do plano, resposta do contato e motivo do encerramento.
- Tarefas: descrição e resultado.
- Agenda: descrição do compromisso.
- Universidade MK: observações do registro de curso.
- Trilhas: observações do plano individual e do registro de cada etapa.

Ficam sem o aviso os textos sobre a unidade ou sobre um modelo, e não sobre uma pessoa (decidido em 10/12/2026):

- as observações e os critérios das metas e dos marcos, que hoje são da unidade;
- os modelos de trilha: a descrição da trilha padrão e o conteúdo e a tarefa das etapas.

Uma meta com observação sobre uma consultora, se vier a existir, leva o aviso e entra na lista acima.

## Bases legais

Situação: aprovada em 10/12/2026.

O consentimento fica só para o que é opcional, porque pode ser revogado a qualquer momento (art. 8º, § 5º). Ele
também não serve entre quem dirige a unidade e a consultora: a consultora depende dele, e um consentimento dado nessas
condições dificilmente é livre.

O resto usa a execução de contrato ou o legítimo interesse (art. 7º). Cada uso do legítimo interesse tem o teste de
balanceamento por escrito que o art. 10 pede: [teste de balanceamento](lgpd-teste-de-balanceamento.md).

### Consultoras

- **Base:** legítimo interesse. A finalidade é acompanhar e apoiar a equipe: status, cursos, reativação, metas,
  trilhas, tarefas e agenda.
- **Aviso de privacidade:** as consultoras recebem o [aviso](aviso-de-privacidade.md) **antes da importação** do
  cadastro da Central atual.
- **Oposição:** a consultora pode se opor (art. 18, § 2º). Quem dirige a unidade avalia. Se a oposição prevalecer, o cadastro é
  arquivado e anonimizado na hora.

### Potenciais

- **Base:** legítimo interesse (recrutamento).
- **Aviso:** a pessoa é avisada no primeiro contato de que o contato dela fica guardado, e pode pedir para sair a
  qualquer momento.
- **Recusa:** se a pessoa disser que não quer, o cadastro é eliminado na hora.

### Clientes

| Uso                                                     | Base legal                                                                                        |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Venda: itens, valores, recebimentos e entrega           | Execução de contrato (art. 7º, V)                                                                 |
| Pós-venda 2+2+2 e lembrete de reposição                 | Legítimo interesse. Se a cliente pedir para parar, o pós-venda para na hora                       |
| Ofertas, promoções, lançamentos e listas de transmissão | Consentimento (art. 7º, I), que pode ser revogado                                                 |
| Indicação (a cliente passa o contato de uma amiga)      | Legítimo interesse, como potencial cliente: aviso no primeiro contato e eliminação se ela recusar |

Quem precisa provar o consentimento para ofertas é o controlador (art. 8º, § 2º). Por isso ele fica num registro à
parte da ficha, só de acréscimo ([ADR 0030](../adr/0030-clientes-da-unidade-com-consentimento-de-ofertas.md)):

- cada concessão e cada revogação é um registro novo, com sim ou não, a data e o canal informados, o texto aceito e
  quando e por quem o registro foi feito (do usuário da sessão). Ninguém altera nem apaga um registro;
- o registro fica guardado enquanto a ficha existir e não depende de log com prazo de retenção;
- o texto é um modelo fixo, que o servidor preenche com o nome cadastrado pela unidade: "Aceito receber de {nome da
  consultora}, minha consultora de beleza independente, ofertas, promoções e lançamentos por WhatsApp, ligação ou
  e-mail. Posso cancelar quando quiser, é só avisar." Ganha um link para o aviso de privacidade quando o aviso
  existir. Mudar o nome não altera os textos já aceitos;
- a tela mostra o texto com um botão de copiar, para a consultora enviá-lo pelo WhatsApp antes de marcar "sim";
- o canal preferido da ficha serve ao atendimento e não substitui o consentimento;
- hoje a cliente é da unidade e não troca de consultora. Se um dia puder trocar, o consentimento volta a "não".

O texto do consentimento e as listas da ficha foram aprovados por escrito em 10/12/2026 por quem dirige a unidade.

## Dados sensíveis e menores

- **Dados sensíveis:** o sistema não registra dados de saúde (alergias, doenças de pele, gestação, medicamentos)
  nem outros dados sensíveis (art. 5º, II).
  - A ficha da cliente **não tem campo de texto livre**: só opções fechadas (tipo de pele, necessidades da pele,
    produtos de interesse e canal preferido), com termos de cosmético, como oleosidade, cravos, manchas, linhas
    finas e hidratação. Nenhuma opção soa como condição de saúde, como alergia, acne, rosácea, dermatite, melasma,
    pele sensível, gestação, amamentação, medicamento ou tratamento dermatológico. As listas estão em
    [servicos/execucao.md](../servicos/execucao.md#clientes). Aprovada em 10/12/2026.
  - Os campos de texto livre sobre uma pessoa, como as observações das consultoras, mostram o aviso para não anotar
    dados de saúde ([Campos de texto livre](#campos-de-texto-livre)).
- **Menores de 18 anos:** não entram no sistema, nem como cliente nem como potencial.
  - O cadastro de cliente e o de potencial pedem a **confirmação de que a pessoa tem 18 anos ou mais**. Sem essa
    confirmação, o cadastro não é gravado. Não se pede a data de nascimento: fica só a confirmação, com a data e
    quem confirmou.
  - Nos potenciais, isso já vale na web, no app e na API. Nas clientes, vale na web e na API, e as colunas já
    nasceram NOT NULL.

Essas regras, sozinhas, não tiram a unidade do tratamento de alto risco
([Alto risco e larga escala](#alto-risco-e-larga-escala)).

## Alto risco e larga escala

- **A regra:** pela [Res. CD/ANPD nº 2/2022][res-2], art. 4º, só há tratamento de alto risco quando se somam dois
  critérios:
  - um **geral**: larga escala, ou tratamento que possa afetar significativamente os interesses e direitos
    fundamentais das titulares;
  - um **específico**: entre eles, o uso de dados sensíveis ou de dados de crianças, adolescentes e idosos.
- **Aqui:** as regras acima tiram os critérios específicos de dados sensíveis e de menores. As clientes idosas, porém,
  continuam no cadastro. O que mantém a unidade fora do alto risco é **não tratar dados em larga escala**.
- **Por que importa:** tratamento de alto risco tira as facilidades de agente de pequeno porte, como a dispensa de
  encarregado e os prazos em dobro.
- **Quando reavaliar:** quando o sistema atender muitas unidades, a empresa operadora precisa reavaliar três coisas:
  - a larga escala;
  - o alto risco;
  - a indicação de encarregado.

## Retenção

Os prazos foram aprovados em 10/12/2026. Os que vêm de norma valem por ela:

- sessões e logs: Marco Civil da Internet, art. 15;
- registro de incidentes: [Res. CD/ANPD nº 15/2024][res-15].

Quando o prazo vence, o sistema **anonimiza** o registro.

- **O que sai:** nome, código MK, telefone, e-mail, observações e qualquer outro campo de contato ou texto livre.
- **O que fica:** só o que os indicadores precisam, como datas, etapas e status.

Dado anonimizado deixa de ser dado pessoal (art. 12). Por isso sai também o código MK: ele liga o registro ao
cadastro oficial e permitiria reidentificar a pessoa. A rotina que faz isso está no
[ADR 0029](../adr/0029-retencao-por-anonimizacao.md).

| Dado                                          | Prazo                                     | O que acontece                                                                                                                |
| --------------------------------------------- | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Consultora que saiu da unidade (arquivada)    | 12 meses depois da saída                  | Anonimiza a consultora e o que está ligado a ela: tarefas, agenda, reativação, cursos, metas e trilhas                        |
| Potencial                                     | 12 meses sem interação                    | Elimina                                                                                                                       |
| Cliente                                       | 24 meses sem compra                       | Anonimiza a cliente. As vendas ficam, sem identificação, para os indicadores                                                  |
| Consentimento de ofertas                      | Enquanto a ficha existir                  | Some com a anonimização. Até lá, prova a base legal                                                                           |
| Histórico de alterações                       | O mesmo do registro                       | Apaga o conteúdo copiado (`dados_anteriores`, `dados_novos`). Ficam quem fez, quando e o quê                                  |
| Contas de acesso                              | 12 meses depois de sair da última unidade | Elimina                                                                                                                       |
| Sessões (registro de acesso: IP, data e hora) | No mínimo 6 meses depois de expirar       | Elimina depois do prazo. Até lá, ficam com a empresa que opera o sistema (Marco Civil da Internet, art. 15)                   |
| Logs da aplicação                             | No mínimo 6 meses                         | Ficam com a empresa que opera o sistema (Marco Civil da Internet, art. 15). Não guardam IP nem dado pessoal ([logs](logs.md)) |
| Backups                                       | 30 dias (rotação)                         | A anonimização chega aos backups quando eles vencem. Restaurar um backup refaz as exclusões feitas depois dele                |
| Registro de incidentes                        | 5 anos                                    | Exigido pela [Res. CD/ANPD nº 15/2024][res-15]                                                                                |
| Registro de pedidos de titulares              | 5 anos                                    | Prova de que o pedido foi atendido                                                                                            |

Se quem dirige a unidade usar as vendas da Central como comprovante fiscal, o prazo dos valores é definido pela contadora. Os
valores ficam; só a identificação sai.

## Encarregado e canal

- **Encarregado:** quem dirige a unidade é dispensado de indicar um encarregado, por ser agente de tratamento de pequeno porte
  ([Res. CD/ANPD nº 2/2022][res-2]). A dispensa só vale enquanto a unidade não fizer tratamento de alto risco
  ([Alto risco e larga escala](#alto-risco-e-larga-escala)).
- **Canal:** o contato é quem dirige a unidade, com um **e-mail exclusivo para privacidade**. Ele aparece no
  [aviso de privacidade](aviso-de-privacidade.md) e no sistema. Aprovado em 10/12/2026.

## Atendimento a titulares

1. **Entrada:** o pedido chega pelo e-mail de privacidade.
2. **Identidade:** confirmar quem pede antes de agir. A resposta vai só para o contato que já está no cadastro.
3. **Registro:** anotar a data, a titular, o tipo de pedido, a resposta e a data da resposta. O registro fica
   guardado por 5 anos.
4. **Prazos (art. 19):**
   - a confirmação de que há dados vai na hora, em formato simplificado;
   - a declaração completa (origem, critérios e finalidade) vai em até **15 dias**, mesmo que o pequeno porte tenha
     prazo em dobro. Aprovado em 10/12/2026.

| Pedido (art. 18)                      | Como o sistema atende                                                                                                                                                                                                                                               |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Acesso e cópia (portabilidade)        | "Exportar dados (LGPD)", na ficha da consultora, do potencial ou da cliente: declaração completa para imprimir ou salvar em PDF e arquivo JSON ([ADR 0032](../adr/0032-pedidos-de-titulares.md)). A conta de acesso, o registro de acesso e as vendas entram depois |
| Correção                              | Edição normal                                                                                                                                                                                                                                                       |
| Oposição ao legítimo interesse        | Quem dirige a unidade avalia. Se aceitar, o cadastro é arquivado e anonimizado                                                                                                                                                                                      |
| Revogação do consentimento de ofertas | Desmarcar na ficha, que guarda a data                                                                                                                                                                                                                               |
| Eliminação                            | Anonimização na hora, inclusive o conteúdo do histórico, em todos os serviços (**a construir**, [ADR 0032](../adr/0032-pedidos-de-titulares.md))                                                                                                                    |

A eliminação é um procedimento administrativo com registro. O papel da aplicação continua sem permissão para apagar
registros ([ADR 0029](../adr/0029-retencao-por-anonimizacao.md)).

## Incidentes

Prazos, comunicação e registro: [resposta a incidentes](resposta-a-incidentes.md#incidente-com-dados-pessoais).

## Provedores

- **Região:** prefira provedores com dados no Brasil.
- **Dados fora do Brasil:** contam como transferência internacional, que exige um dos mecanismos do art. 33 (por
  exemplo, as cláusulas-padrão da ANPD) e menção no aviso de privacidade.
- **Contrato com cada provedor:** segurança, sigilo, aviso de incidente e eliminação dos dados no fim do contrato.
  Cada provedor entra na lista de suboperadores.

## Ambiente de demonstração

O ambiente temporário que mostra o sistema ao diretor ([guia](../guias/demonstracao.md),
[ADR 0033](../adr/0033-ambiente-de-demonstracao.md)) recebe **só dados fictícios**: consultoras, potenciais,
clientes, vendas, tarefas e metas inventados pelo seed, com nomes claramente inventados, e-mails no domínio reservado
`example.com` e telefones fictícios. Cada tela mostra o aviso "Ambiente de demonstração: use só dados fictícios.".
Por isso, a DigitalOcean e a Cloudflare, onde ele roda e por onde passa, **não entram na lista de suboperadores**:
não tratam dado pessoal do sistema.

A exceção são os **e-mails das duas contas de acesso** (o do responsável pelo projeto e o do diretor):

- ficam onde a stack roda (banco da identidade e o arquivo de segredos): no Droplet, fora do Brasil (a DigitalOcean
  não tem região aqui), ou, no teste, no computador do responsável; e na Cloudflare Access, que manda o PIN de
  entrada;
- são dados dos próprios usuários, usados só para o login na demonstração;
- saem com a remoção do ambiente: o `remover.sh` apaga os dados do Droplet, que depois é destruído (ou o
  `remover-local.sh` apaga os do computador), e a aplicação do Access é apagada (checklist no guia).

Ninguém digita dado real na demonstração: nem de consultoras, nem de clientes, nem da unidade que vai usar o sistema.

## Antes de importar dados reais

Nenhum dado real da Central atual entra no sistema antes de:

- a **exportação e a eliminação** dos dados de uma pessoa estarem prontas em todos os serviços. A exportação está
  completa desde 18/12/2026; falta terminar a eliminação
  ([pendências](../requisitos/pendencias.md#bloqueiam-a-importação-de-dados-reais));
- o **[aviso de privacidade](aviso-de-privacidade.md)** ter sido lido pelo advogado, aprovado pelo diretor e enviado
  às consultoras, com o e-mail de privacidade;
- o **ambiente de produção** estar pronto: plataforma, backup com teste de restauração, MFA e varredura das imagens
  (a proteção da `main` está ligada desde 17/12/2026). Dados reais só entram em produção
  ([pendências](../requisitos/pendencias.md#bloqueiam-a-importação-de-dados-reais)).

Já cumprido, conforme a atualização de 10/12/2026:

- a aprovação por escrito do diretor das escolhas deste documento, com o
  [teste de balanceamento](lgpd-teste-de-balanceamento.md);
- a confirmação da Mary Kay de que os dados oficiais (status e pontos do Em Sintonia) podem ser usados numa
  ferramenta própria;
- o contrato de operador e a revisão jurídica das bases legais. O aviso de privacidade e a declaração completa
  entregue à titular ficaram fora da revisão e vão ao advogado.

As provas ficam fora do repositório.

## Princípios aplicados

- **Minimização:**
  - eventos sem contato pessoal;
  - logs sem dados pessoais;
  - nenhum dado sensível;
  - os campos de texto livre sobre uma pessoa trazem o aviso para não anotar dados de saúde
    ([Campos de texto livre](#campos-de-texto-livre)).
- **Segurança:** isolamento por unidade, menor privilégio, criptografia em trânsito (HTTPS) e hash forte de senha.
- **Acesso por necessidade:** a consultora não vê os dados das colegas.
- **Rastreabilidade:** o histórico é somente acréscimo para a aplicação. Só a rotina de retenção limpa o conteúdo
  dele, quando o prazo vence.
- **Sem dados reais em desenvolvimento e testes:** use dados fictícios (`@exemplo.test`).

[res-2]: https://www.gov.br/palmares/pt-br/midias/arquivos-menu-acesso-a-informacao/legislacao/resolucao-cd-anpd-n2-2022.pdf
[res-15]: https://sintse.tse.jus.br/documentos/2024/Abr/26/diario-oficial-da-uniao-secao-1/autoridade-nacional-de-protecao-de-dados-resolucao-no-15-de-24-de-abril-de-2024-aprova-o-regulamento
