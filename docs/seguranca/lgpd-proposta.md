# Proposta: LGPD na Central do Diretorado

- **Situação:** aguardando aprovação por escrito da diretora. As recomendações, com os ajustes da seção "Ajustes de
  09/12/2026", já foram levadas ao [lgpd.md](lgpd.md), que marca o que depende dela. Este documento fica como
  registro do motivo de cada regra.
- **Quem decide:** a diretora, que é a controladora dos dados, porque decide para que e como eles são usados.
  A equipe do sistema implementa.
- **Não substitui análise jurídica.** Antes de importar dados reais da Central atual, peça a revisão de uma
  advogada ou advogado de proteção de dados, principalmente das bases legais e do aviso de privacidade.

O que já vale está em [lgpd.md](lgpd.md); as perguntas abertas, em [pendências](../requisitos/pendencias.md#lgpd).
Esta proposta responde às três perguntas que travam Clientes e vendas (tela 05): base legal e consentimento, prazos
de retenção e atendimento a titulares. Responde também às que dependem delas: encarregado e provedores.

## Resumo para decidir

| #   | Decisão                    | Recomendação                                                                                         |
| --- | -------------------------- | ---------------------------------------------------------------------------------------------------- |
| D1  | Papéis                     | Diretora = controladora; quem hospeda e mantém o sistema = operador, com contrato de operador        |
| D2  | Base legal das consultoras | Legítimo interesse, com aviso de privacidade enviado antes da importação                             |
| D3  | Base legal dos potenciais  | Legítimo interesse, com aviso no primeiro contato e saída a qualquer momento                         |
| D4  | Base legal das clientes    | Contrato (a venda), legítimo interesse (pós-venda) e consentimento (ofertas)                         |
| D5  | Dados sensíveis e menores  | Não registrar dados de saúde nem pessoas com menos de 18 anos                                        |
| D6  | Prazos de retenção         | Tabela da seção 4, com os 12 meses depois da saída que a diretora sugeriu                            |
| D7  | Encarregado e canal        | A diretora como contato, com um e-mail exclusivo (dispensa do agente de tratamento de pequeno porte) |
| D8  | Atendimento a titulares    | Procedimento da seção 6, respondendo em até 15 dias                                                  |

## Ajustes de 09/12/2026

As oito recomendações seguem com estes ajustes, aguardando aprovação por escrito da diretora:

- **D1:**
  - o contrato de operador traz a lista de suboperadores;
  - o operador avisa a controladora de um incidente em até 24 horas.
- **D2:** o teste de balanceamento fica por escrito ([lgpd-teste-de-balanceamento.md](lgpd-teste-de-balanceamento.md)).
  Vale também para os potenciais (D3) e para o pós-venda das clientes (D4).
- **D5:**
  - a ficha da cliente não tem campo de texto livre;
  - o cadastro pede a confirmação de que a pessoa tem 18 anos ou mais.
- **D6:**
  - a anonimização remove também o código MK, o telefone e o e-mail;
  - os logs ficam por no mínimo 6 meses, guardados pela empresa que opera o sistema. Isso é exigência legal
    (Marco Civil da Internet, art. 15) e não depende da aprovação;
  - restaurar um backup refaz as exclusões feitas depois dele
    ([ADR 0029](../adr/0029-retencao-por-anonimizacao.md)).
- **D8:** a exportação e a eliminação ficam prontas antes de importar dados reais.

As opções da ficha da cliente e o texto do consentimento de ofertas estão na seção 10, aprovados em 10/12/2026.

## 1. Papéis (D1)

- **Controladora:** a diretora de cada unidade. Cada unidade é uma controladora separada, e o isolamento por unidade
  (RLS, [ADR 0006](../adr/0006-isolamento-por-unidade-com-rls.md)) já impede que uma veja os dados da outra.
- **Operador:** quem hospeda e mantém o sistema para ela. O operador só trata os dados conforme as instruções da
  controladora (art. 39). Isso vai num contrato de operador: finalidade, segurança, sigilo, aviso de incidente e o
  que acontece com os dados no fim do contrato.
- **Suboperadores:** os provedores de hospedagem, e-mail e backup, ainda não escolhidos (seção 8).

## 2. Bases legais (D2 a D4)

Consentimento não serve para tudo, por dois motivos:

- pode ser revogado a qualquer momento (art. 8º, § 5º);
- entre a diretora e a consultora há dependência, e o consentimento de quem depende de quem pede dificilmente é
  livre.

Por isso, o consentimento fica só para o que é opcional. O resto usa a execução de contrato ou o legítimo interesse
(art. 7º).

### Consultoras (D2)

- **Base:** legítimo interesse (art. 7º, IX, e art. 10). A finalidade é acompanhar e apoiar a equipe: status, cursos,
  reativação, metas, trilhas, tarefas e agenda.
- **Condições do art. 10:**
  - finalidade legítima e concreta;
  - só os dados necessários;
  - transparência;
  - a avaliação (o "teste de balanceamento") registrada por escrito.
- **Antes de importar o cadastro da Central atual:** enviar às consultoras um aviso de privacidade curto, dizendo
  quais dados, para quê, quem vê, por quanto tempo e como pedir acesso ou exclusão.
- **Oposição:** a consultora pode se opor (art. 18, § 2º). A diretora avalia e, se a oposição prevalecer, arquiva e
  anonimiza como na seção 4.
- **Risco a conferir:** os dados oficiais (status e pontos) vêm dos sistemas da Mary Kay. Confirme se o acordo da
  diretora com a Mary Kay permite usá-los numa ferramenta própria.

### Potenciais (D3)

- **Base:** legítimo interesse (recrutamento).
- **Transparência no primeiro contato:** "guardo seu contato para falar sobre a oportunidade; se não quiser, apago".
- **Recusa:** se a pessoa disser que não quer, o cadastro é eliminado na hora.
- **Sem interação:** eliminação depois de 12 meses (seção 4).

### Clientes (D4)

| Uso                                                     | Base legal                                                                                      |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Venda: itens, valores, recebimentos e entrega           | Execução de contrato (art. 7º, V)                                                               |
| Pós-venda 2+2+2 e lembrete de reposição                 | Legítimo interesse: a cliente espera o acompanhamento de quem vendeu. Ela pode pedir para parar |
| Ofertas, promoções, lançamentos e listas de transmissão | Consentimento (art. 7º, I), que pode ser revogado                                               |
| Indicação (a cliente passa o contato de uma amiga)      | Legítimo interesse, como potencial cliente: avisar no primeiro contato e apagar se ela recusar  |

O campo "consentimentos" que o PDF pede na ficha vira: consentimento para ofertas (sim ou não), com a data, o canal e
o texto mostrado, mais a data da revogação. Quem precisa provar o consentimento é a controladora (art. 8º, § 2º), por
isso o registro fica guardado. O texto e as regras do registro estão na seção 10.

## 3. Dados sensíveis e menores (D5)

- **Saúde:** a ficha da cliente pede "necessidades". Alergias, doenças de pele, gestação e medicamentos são dados de
  saúde, portanto sensíveis (art. 5º, II), e exigiriam consentimento específico e destacado (art. 11).
  - **Recomendação:** não registrar nenhum dado de saúde nem termo que soe como condição, como alergia, acne,
    rosácea, dermatite, melasma, pele sensível, gestação, amamentação, medicamento ou tratamento dermatológico. A
    ficha usa só opções fechadas, com nomes de cosmético, como oleosidade, cravos, manchas, linhas finas e
    hidratação (tipo de pele, necessidades da pele, produtos de interesse e canal preferido, listados na seção 10), e
    não tem campo de texto livre.
  - Isso tira o critério específico de dados sensíveis, mas não basta para ficar fora do "tratamento de alto risco"
    (Res. CD/ANPD nº 2/2022, art. 4º). Alto risco é a soma de um critério geral (larga escala, ou tratamento que
    possa afetar significativamente os direitos das titulares) com um específico (entre eles, dados sensíveis ou de
    crianças, adolescentes e idosos). Clientes idosas continuam no cadastro. O que mantém a unidade fora do alto
    risco é não tratar dados em larga escala ([lgpd.md](lgpd.md#alto-risco-e-larga-escala)).
- **Menores de 18 anos:** não cadastrar, nem como cliente nem como potencial. O tratamento exigiria o consentimento
  de um dos pais (art. 14).

## 4. Prazos de retenção (D6)

No fim do prazo, o sistema **anonimiza** o registro: apaga nome, contatos, código MK e observações, e guarda só o que
os indicadores precisam. Dado anonimizado deixa de ser dado pessoal (art. 12) desde que não dê para reidentificar a
pessoa com esforço razoável. Por isso sai também o que liga o registro ao cadastro oficial, como o código MK.

A anonimização é melhor que apagar a linha por dois motivos:

- os indicadores do passado não mudam;
- as referências entre serviços pelo ID ([ADR 0021](../adr/0021-referencias-entre-servicos-por-id.md)) continuam
  válidas.

A eliminação completa fica para o pedido da titular (seção 6).

| Dado                                       | Prazo                                           | O que acontece                                                                                                         |
| ------------------------------------------ | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Consultora que saiu da unidade (arquivada) | 12 meses depois da saída (sugestão da diretora) | Anonimiza a consultora e o que está ligado a ela: tarefas, agenda, cursos, metas e trilhas                             |
| Potencial                                  | 12 meses sem interação                          | Elimina                                                                                                                |
| Cliente                                    | 24 meses sem compra                             | Anonimiza a cliente; as vendas ficam, sem identificação, para os indicadores                                           |
| Consentimento de ofertas                   | Enquanto a ficha existir                        | Some com a anonimização; até lá, prova a base legal                                                                    |
| Histórico de alterações                    | O mesmo do registro                             | Ao anonimizar, apaga o conteúdo (`dados_anteriores`, `dados_novos`) e mantém quem fez, quando e o quê                  |
| Contas de acesso (identidade)              | 12 meses depois de sair da última unidade       | Elimina. As sessões expiradas saem em 30 dias                                                                          |
| Logs de acesso (IP, data e hora)           | 6 meses                                         | Elimina. Referência: art. 15 do Marco Civil da Internet                                                                |
| Backups                                    | 30 dias (rotação)                               | A anonimização chega aos backups quando eles vencem. Ao restaurar um, é preciso reaplicar as anonimizações registradas |
| Registro de incidentes                     | 5 anos                                          | Exigido pela Res. CD/ANPD nº 15/2024                                                                                   |
| Registro de pedidos de titulares           | 5 anos                                          | Prova de que o pedido foi atendido                                                                                     |

Se a diretora usar as vendas da Central como comprovante fiscal, o prazo dos valores é definido pela contadora. Os
valores ficam; só a identificação sai.

## 5. Encarregado e canal (D7)

- **Dispensa:** a [Res. CD/ANPD nº 2/2022][res-2] dispensa o agente de tratamento de pequeno porte de indicar um
  encarregado, desde que ele mantenha um canal de comunicação com os titulares.
  - Pequeno porte inclui microempresa, empresa de pequeno porte e pessoa natural.
  - Fica de fora quem faz tratamento de alto risco. Hoje a unidade fica fora porque não trata dados em larga escala
    (seção 3). Quando o sistema atender muitas unidades, a empresa operadora precisa reavaliar a larga escala, o alto
    risco e a indicação de encarregado.
- **Recomendação:** a própria diretora é o contato, com um e-mail exclusivo para privacidade, publicado no aviso de
  privacidade e no sistema.
- **Registro das operações:** o registro das operações de tratamento (art. 37) pode ser simplificado no pequeno
  porte. A tabela de [lgpd.md](lgpd.md) vira esse registro, atualizada com todos os módulos.

## 6. Atendimento a titulares (D8)

1. **Entrada:** o pedido chega pelo canal do item D7.
2. **Identidade:** confirmar quem pede antes de agir. A resposta vai só para o contato que já está no cadastro.
3. **Registro:** anotar a data, a titular, o tipo de pedido, a resposta e a data da resposta.
4. **Prazos (art. 19):**
   - a confirmação de que há dados vai na hora, em formato simplificado;
   - a declaração completa (origem, critérios e finalidade) vai em até 15 dias.

   O pequeno porte tem prazo em dobro ([Res. CD/ANPD nº 2/2022][res-2]), mas recomendo cumprir os 15 dias.

Como o sistema atende cada pedido do art. 18:

| Pedido                                | Como                                                                                          |
| ------------------------------------- | --------------------------------------------------------------------------------------------- |
| Acesso e cópia (portabilidade)        | Exportar os dados de uma pessoa em todos os serviços (**a construir**)                        |
| Correção                              | Edição normal                                                                                 |
| Oposição ao legítimo interesse        | A diretora avalia; se aceitar, arquiva e anonimiza                                            |
| Revogação do consentimento de ofertas | Desmarcar na ficha, que guarda a data                                                         |
| Eliminação                            | Anonimizar na hora, inclusive o conteúdo do histórico, em todos os serviços (**a construir**) |

A eliminação é um procedimento administrativo com registro, como o [lgpd.md](lgpd.md) já previa. O papel da
aplicação continua sem DELETE.

## 7. Incidentes

O [plano de resposta](resposta-a-incidentes.md) passa a dizer:

- o incidente que possa causar risco ou dano relevante às titulares é comunicado à ANPD e a elas em **3 dias
  úteis**, contados de quando se sabe que dados pessoais foram afetados ([Res. CD/ANPD nº 15/2024][res-15]). O
  pequeno porte tem prazo em dobro;
- todo incidente é registrado, mesmo os não comunicados, e o registro fica guardado por 5 anos.

## 8. Provedores

- **Escolha:** hospedagem, e-mail e backup ainda não foram escolhidos ([deploy.md](../guias/deploy.md)). Prefira
  região no Brasil.
- **Dados fora do Brasil:** é transferência internacional, que exige um dos mecanismos do art. 33 (por exemplo, as
  cláusulas-padrão da ANPD) e menção no aviso de privacidade.
- **Contrato com cada provedor:** segurança, sigilo, aviso de incidente e eliminação dos dados no fim do contrato.

## 9. O que muda no sistema depois da decisão

- **Clientes e vendas (tela 05)** já nasce com:
  - o consentimento de ofertas, com data, canal e texto;
  - a ficha sem campos de saúde;
  - a anonimização.
- **Rotina de retenção** em cada serviço com banco: anonimiza ou elimina quando o prazo vence, inclusive o conteúdo
  do histórico. Roda com um papel de manutenção, nunca com o da aplicação. É decisão técnica e ganha ADR próprio.
- **Exportação e eliminação:** exportar os dados de uma pessoa e eliminar a pedido, com registro.
- **[lgpd.md](lgpd.md):**
  - inventário completo: potenciais, tarefas, agenda, reativação, cursos, metas, trilhas e clientes;
  - as bases legais e os prazos decididos.
- **Aviso de privacidade:** um texto curto para consultoras, potenciais e clientes.

## 10. Ficha da cliente: opções e texto do consentimento

**Aprovada em 10/12/2026** por quem dirige a unidade. As opções são fechadas e opcionais, e nenhuma indica condição
de saúde (seção 3). Se o diretor quiser mudar alguma, a troca no sistema é pequena: a constante do contrato e uma
migração nova para o CHECK do banco.

### Opções da ficha

| Campo                 | Escolha | Opções                                                                                                                             |
| --------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Tipo de pele          | Uma     | Seca, Normal, Mista, Oleosa                                                                                                        |
| Necessidades da pele  | Várias  | Hidratação, Oleosidade, Cravos e poros, Manchas, Linhas finas e firmeza, Luminosidade, Proteção solar no dia a dia, Área dos olhos |
| Produtos de interesse | Várias  | Cuidados com a pele, Maquiagem, Fragrâncias, Corpo e banho, Linha masculina, Kits e presentes                                      |
| Canal preferido       | Uma     | WhatsApp, Ligação, E-mail, Presencial                                                                                              |

O canal preferido serve só para o atendimento e o pós-venda. Ele não autoriza ofertas: o consentimento de ofertas é
um campo separado.

### Consentimento de ofertas

Texto que a cliente aceita:

> Aceito receber de {nome da consultora}, minha consultora de beleza independente, ofertas, promoções e lançamentos
> por WhatsApp, ligação ou e-mail. Posso cancelar quando quiser, é só avisar.

- **Nome:** o sistema preenche com o nome que a unidade cadastra uma vez nas configurações de clientes.
  Sem esse nome, não dá para registrar o consentimento. Mudar o nome depois não altera os textos já guardados.
- **O que fica guardado:** a situação (sim ou não; começa em não), a data informada, o canal por onde veio
  (WhatsApp, ligação, e-mail ou presencial) e o texto final, já com o nome.
- **Prova:** além da data informada, o sistema grava sozinho quando e por quem cada concessão e cada revogação foi
  registrada. Esse registro fica guardado enquanto a ficha existir e não depende de log, que tem prazo de retenção.
- **No formulário:** o texto aparece com um botão de copiar, para a consultora enviá-lo pelo WhatsApp antes de marcar
  "sim".
- **Revogação:** guarda a data, e a cliente pode consentir de novo depois.
- **Aviso de privacidade:** quando existir, o texto ganha um link para ele.
- **Troca de consultora:** hoje a cliente não troca de consultora. Se um dia puder, o consentimento volta a "não",
  porque foi dado a outra pessoa.

### Outras regras da ficha

- **18 anos ou mais:** o cadastro pede a confirmação, e o sistema grava a data e quem confirmou, sem pedir data de
  nascimento.
- **Sem texto livre:** a ficha não tem campo de texto livre. Se um dia ganhar um, como observações, ele mostra: "Não
  anote informações de saúde, como alergias, gestação, medicamentos ou condições de pele."

## Fontes

- [LGPD, Lei nº 13.709/2018](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm):
  arts. 5º, 7º, 8º, 10, 11, 12, 14, 18, 19, 33, 37 e 39.
- [Res. CD/ANPD nº 2/2022][res-2]: agentes de tratamento de pequeno porte.
- [Res. CD/ANPD nº 15/2024][res-15]: comunicação de incidente de segurança.
- Marco Civil da Internet, Lei nº 12.965/2014, art. 15: guarda de registros de acesso a aplicações.

[res-2]: https://www.gov.br/palmares/pt-br/midias/arquivos-menu-acesso-a-informacao/legislacao/resolucao-cd-anpd-n2-2022.pdf
[res-15]: https://sintse.tse.jus.br/documentos/2024/Abr/26/diario-oficial-da-uniao-secao-1/autoridade-nacional-de-protecao-de-dados-resolucao-no-15-de-24-de-abril-de-2024-aprova-o-regulamento
