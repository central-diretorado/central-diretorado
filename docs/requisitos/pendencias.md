# Pendências (decisões em aberto)

Itens que dependem do negócio ou da operação. Quando decidir, registre aqui (e em ADR, se for técnico).

## Negócio (validar com o diretor)

Em 02/12/2026 ficou decidido confirmar cada item com o diretor. As propostas abaixo vêm do PDF e de material
público da Mary Kay, que não é oficial e pode estar desatualizado. **Nenhuma proposta vira regra no código
antes da confirmação.** O "Enquanto isso" diz como o sistema se comporta até lá.

As respostas do diretor de 05/12/2026 estão em cada item. Só as regras vêm para cá: nomes, contatos, códigos e
números de desempenho da unidade que vieram junto ficam fora do repositório.

- [x] **Status oficiais das consultoras.** Decidido em 05/12/2026 pelo diretor: A1, A2 e A3 = ativa; P1, P2 e
      P3 = inativa; T = terminada; N = nova. A1 é o mês do pedido, e A2 e A3 são os dois meses seguintes. O pedido
      mínimo para ficar ativa é de 225 pontos no mês. "Ativas" é a soma de A1, A2 e A3.
  - Como fica: o campo continua aceitando o código curto oficial (até 10 letras ou números) e mostra "A confirmar"
    quando vazio. O painel mostra ativas e A3, e a lista de consultoras filtra pelas ativas.
  - A confirmar: se a terminada vem só como "T" ou com número (item seguinte).
- [x] **APN e quem entra na base de reativação.** Decidido em 05/12/2026 pelo diretor: entram na base as inativas
      (P1, P2 e P3) e as terminadas (T), que também podem voltar; as ativas (A1, A2 e A3) confirmam a reativação.
      "APN" fica só como rótulo interno dessa base, porque a sigla não tem definição oficial confirmada.
  - Como fica: a regra vem preenchida na configuração da reativação e vale depois que a unidade salva
    ([ADR 0025](../adr/0025-reativacao-confirmada-pelo-status-oficial.md)).
  - A confirmar: se o status das terminadas vem só como "T" ou com número (a resposta cita "T2" e "T7"). Com
    número, a lista da base precisa de cada código.
- [ ] **Formato do código MK.**
  - Proposta: exatamente 6 letras ou números, em maiúsculas; código só com números é completado com zeros à
    esquerda.
  - Resposta de 05/12/2026: os códigos oficiais têm 6 caracteres, no formato "2 letras + 4 números", e zeros à
    esquerda completam os códigos antigos. Mas um dos exemplos dela tem 1 letra e 5 números. Falta confirmar se
    vale esse formato ou só os 6 caracteres, como na proposta.
  - Decidido em 10/12/2026: a regra só muda depois do exemplo da exportação do Em Sintonia (item "Importação do Em
    Sintonia"), que mostra os códigos como o portal os entrega.
  - Enquanto isso: aceita de 3 a 20 letras ou números.
- [ ] **Os três grupos de vendas do passo a passo** (meta de 2 por grupo, por dia). O PDF pede para definir antes
      da implantação.
  - Resposta de 05/12/2026: esses grupos não são o 2 + 2 + 2, que é o pós-venda (item seguinte). Continuam sem
    definição: falta o diretor dar nome a eles.
  - A confirmar com o diretor (26/12/2026): o item ainda vale? O relatório de 19/12/2026 não fala dele.
  - Como fica, desde 26/12/2026: a tela 06 segue o relatório de 19/12/2026 (item 8, "roteiros guiados"): roteiros
    com etapas que viram tarefas, com responsável, prazo e progresso por pessoa
    ([servicos/execucao.md](../servicos/execucao.md#passo-a-passo),
    [ADR 0035](../adr/0035-passo-a-passo-com-etapas-que-viram-tarefas.md)). Nada de grupos de vendas até a resposta.
- [x] **O que é o 2 + 2 + 2.** Decidido em 05/12/2026 pelo diretor: é o pós-venda, com contato com a cliente 2
      dias, 2 semanas e 2 meses depois da compra. Não são os grupos de vendas do item anterior.
  - Como fica: entra com clientes e vendas (tela 05), que pode montar as listas do dia a partir das vendas
    registradas.
- [x] **Papéis.** Decidido em 05/12/2026 pelo diretor: só ele usa a área principal, e a unidade não tem
      administradora. A consultora entra na área individual e vê só os próprios dados (trilha, cursos, agenda,
      tarefas, passo a passo e metas), nunca os das outras.
  - Como fica: o papel de administradora continua no sistema, decidido em 02/12/2026: altera os dados da unidade e
    muda o papel das pessoas, exceto o de diretora
    ([servicos/identidade.md](../servicos/identidade.md#quem-pode-editar)). Hoje a consultora não vê tarefas nem a
    agenda da unidade; a área dela cresce com cada módulo.
- [ ] **Login da consultora.** Pedido do diretor em 05/12/2026: nome, código MK e senha própria, nunca a do Em
      Sintonia. Hoje o login é por e-mail e senha.
  - A confirmar: como entram as consultoras sem código MK (hoje 7 das 30 da unidade).
  - Antes de mudar: o nome não identifica ninguém, porque se repete e não é segredo. Quem identifica é o código
    MK, único na unidade. A mudança vai em ADR, junto com a recuperação de senha e o limite de tentativas.
- [ ] **Critérios de carreira** no regulamento vigente. Valores do PDF, todos marcados como "a validar":
      Qualificação = 10 ativas; Diretoria = 40 ativas e 40.000 pontos; Carro Rosa = 60.000 pontos por 6 meses,
      com data-alvo em 20/06/2027. Metas internas do PDF: 10.000 pontos e 10 inícios por mês; base-alvo de 50
      consultoras (preferência de 40 em A3).
  - Resposta de 05/12/2026: não confirmados. O dado oficial que o diretor tem é o da qualificação para diretora
    (DIQ): 30.000 pontos e 40 elegíveis. Falta ela mandar o regulamento mais recente (caderno de carreira).
  - Enquanto isso: metas editáveis; o sistema não calcula elegibilidade oficial (critério de aceite do PDF).
  - Implementado em 08/12/2026 ([ADR 0027](../adr/0027-metas-com-fechamento-mensal.md)): metas mensais editáveis,
    pontos digitados, fechamento do mês confirmado por quem fecha e marcos com o critério em texto. A lista de
    marcos começa vazia. Quando o regulamento chegar, os critérios confirmados entram nos marcos, e o cálculo da
    evolução (Diretoria, Carro Rosa) vira decisão nova.
- [x] **Cursos da Universidade MK**: os 7 títulos estão no PDF. Categorias decididas em 05/12/2026 pelo diretor:
      Negócio, Produtos (dois cursos), Carreira, Digital, Liderança e Início. A lista com a categoria de cada curso
      está em [telas.md](telas.md).
  - Implementado em 08/12/2026 ([ADR 0026](../adr/0026-universidade-mk-no-servico-de-desenvolvimento.md)): os 7
    cursos entram pelo botão do catálogo. Um curso novo usa uma das seis categorias; categoria nova é decisão do
    diretor e muda o contrato.
- [ ] **Trilha de 30 dias**: os temas estão no PDF; faltam o conteúdo, os links oficiais e a tarefa de cada dia.
  - Resposta de 05/12/2026: a Central atual só tem os 8 primeiros dias (tema e tarefa), sem link oficial. O
    diretor precisa mandar o conteúdo e os links de cada dia, inclusive dos dias 9 a 30, ou confirmar se vêm da
    Universidade MK.
  - Desde 08/12/2026 a trilha é cadastrável na tela de Trilhas individuais
    ([ADR 0028](../adr/0028-trilhas-com-plano-copiado-da-padrao.md)): quando o conteúdo chegar, o diretor cadastra os
    dias, sem mudar o código. Os planos já criados mantêm a própria cópia.
- [ ] **Importação do "Em Sintonia"** (portal oficial da Mary Kay para consultoras e diretoras): qual relatório
      exportar, formato do arquivo (planilha, CSV ou PDF) e colunas. Peça um arquivo de exemplo só com o
      cabeçalho, ou com linhas fictícias: dado pessoal real não deve circular para isso.
  - Resposta de 05/12/2026: o formato só se confirma com a exportação do portal. Falta o diretor mandar a
    primeira linha do arquivo, com os nomes das colunas.
- [ ] **Migração da Central atual**: são 51 tarefas (não 77, como dizia o PDF) e 30 consultoras, segundo o
      diretor em 05/12/2026. A Central atual não exporta; o diretor gera o arquivo com consultoras e tarefas
      (com histórico e prioridade).
  - Antes de receber: combinar o formato com um exemplo só com o cabeçalho, ou com linhas fictícias. O arquivo
    real tem dado pessoal: não entra no repositório, em issue nem em PR, e o canal de envio precisa ser seguro.

Fontes do levantamento (material não oficial):
[caderno de carreira 2025](https://pt.scribd.com/document/879734060/Caderno-Carreira-2025),
[status de atividade](https://www.pinktruth.com/2011/02/28/decoding-your-mary-kay-activity-status/),
[código de consultora](https://www.revendedora.net/como-recuperar-ou-descobrir-codigo-consultora-mary-kay),
[número de consultor](https://www.ehow.com.br/encontrar-numero-consultor-mary-kay-como_13199/),
[Em Sintonia na revista da unidade](https://www.yumpu.com/pt/document/view/59586832/revista-da-unidade-poder-rosa-dezembro-2017).

### Relatório de 19/12/2026

Dúvidas e divergências do [relatório de 19/12/2026](relatorio-de-19-12.md), registradas em 26/12/2026. Valem as mesmas
regras do começo desta seção: a proposta não vira regra antes da confirmação do diretor, e o "Enquanto isso" diz como o
sistema fica até lá. Os itens marcados "fase 1" precisam de resposta antes do PR que os cita no roteiro da fase 1.

- [ ] **Tabela de status do relatório × decisão de 05/12/2026** ([comparação](relatorio-de-19-12.md#status-oficial)). O
      relatório traz a tabela do Caderno Carreira 2026. A confirmar com o diretor, item por item:
  - a nova em três códigos (N1, N2 e N3) em vez de só N;
  - a terminada com número (T1 a T7), o que responde ao "só T ou com número" dos itens acima. Mas a fonte não diz o mês
    de cada T;
  - o XA (12 meses ou mais sem pedido): entra na base de reativação, como as terminadas?
  - o pedido mínimo do A1: os 225 pontos no mês da decisão de 05/12, ou o pedido que alcança os 25% de desconto
    (R$ 530,00 em Seção 1)? E os 300 pontos para quem está em P voltar a ativa antes do fechamento;
  - o status da nova que não fez pedido depois do N3, que a fonte não diz.
  - Enquanto isso: nada muda. Valem o glossário e as regras de 05/12. O campo já aceita os códigos novos como dado, mas
    as opções do filtro e a base de reativação sugerida continuam as de 05/12.
- [ ] **Colunas sem dado por consultora** (fase 1). As fotos mostram pontos no mês, último pedido, "sem pedido" e ritmo
      por consultora. Hoje os pontos são um número da unidade, digitado por mês, e não há pedido por consultora.
  - Proposta: essas colunas esperam a importação do Em Sintonia.
  - Enquanto isso: a fase 1 ordena e filtra só pelos campos que já existem.
- [ ] **Visões salvas: de quem são e quais vêm prontas** (fase 1). O relatório diz "por usuária".
  - A confirmar: a visão é só de quem a salvou, ou toda a unidade vê? E as visões prontas da foto ("Em risco (A2/A3)",
    "Novas sem pedido", "Ativas com pontos"): "sem pedido" e "com pontos" dependem do item anterior.
  - Proposta: visão pessoal, sem visões prontas.
- [ ] **Quais ações em lote** (fase 1). A foto mostra "Criar tarefa" para várias consultoras marcadas.
  - A confirmar: a lista de ações e as telas que as têm. A exportação da seleção depende de "Exportação em planilha e
    PDF", que está fora da fase 1.
  - Proposta: só "Criar tarefa" nas consultoras e nos potenciais, até 100 por vez (o tamanho máximo da página).
- [ ] **"Em risco (A2/A3)" no painel** (fase 1). O rótulo é novo: hoje o painel mostra as ativas (A1 + A2 + A3) e as A3,
      e as A3 têm meta própria nas Metas.
  - A confirmar: A2 e A3 aparecem como "em risco", mesmo continuando ativas?
  - Enquanto isso: o painel mantém os cartões de hoje.
- [ ] **Mês anterior sem histórico do status** (fase 1). O status oficial guarda só o valor de hoje, então o painel não
      sabe quantas eram ativas no mês passado.
  - Proposta: comparar só o que já tem histórico: os pontos digitados, os inícios (que têm data), as vendas e as ativas
    e A3 do fechamento do mês anterior. Sem fechamento, o cartão mostra "sem comparação". Um retrato mensal do status
    fica para os avisos de status.
- [ ] **Série diária dos pontos** (fase 1). O gráfico de pontos acumulados dia a dia precisa dos pontos de cada dia, e
      hoje há um número por mês.
  - Proposta: na fase 1, a série diária sai do que tem data (inícios e vendas em reais, sem misturar com pontos). A dos
    pontos espera o Em Sintonia.
- [ ] **Ritmo e projeção das metas** (fase 1).
  - A confirmar: os dias restantes são corridos ou úteis, e o dia de hoje conta? A foto mostra "Consultoras ativas
    (A1)", mas a meta de ativas é A1 + A2 + A3: qual vale?
  - Proposta: dias corridos no fuso da unidade, com hoje entre os restantes; as ativas seguem A1 + A2 + A3. A média
    diária dos pontos conta os dias até a última gravação dos pontos, porque o número é digitado.
- [ ] **Busca global: o que cada papel encontra** (fase 1).
  - A confirmar: entram as mesmas pessoas e os mesmos campos das buscas de cada lista (a de potenciais também procura
    no e-mail e no telefone)?
  - Proposta: sim, com as permissões de cada lista; as clientes só para quem tem a permissão `cliente`. Os atalhos da
    fase 1 são o Ctrl+K e as teclas do diálogo.
  - A busca de hoje não ignora acentos ("Debora" não acha "Débora"). Ignorar acentos é decisão técnica, que vai em ADR.
- [ ] **Sincronização pelo login da consultora.** O relatório pede o acesso ao Em Sintonia com o login de cada
      consultora e a senha criptografada.
  - Antes de decidir: guardar a senha de outro sistema é um risco novo, e o diretor pediu em 05/12 que a senha da
    Central nunca seja a do Em Sintonia. Falta saber se o portal permite acesso automatizado (termos de uso) e se a
    liberação dos dados de 10/12/2026 cobre isso. A alternativa é importar o arquivo que o portal exporta (item
    "Importação do Em Sintonia").
- [ ] **Agente de IA e dado de saúde.** O exemplo do relatório ("minha cliente tem problema de acne") descreve uma
      condição de pele, que pode ser dado de saúde, um dado sensível pela LGPD (art. 5º, II). A ficha da cliente foi
      feita sem dado de saúde ([ADR 0030](../adr/0030-clientes-da-unidade-com-consentimento-de-ofertas.md)).
  - Antes do agente: decidir o que ele pode receber, o provedor (que vira operador e pode estar fora do Brasil) e a
    base legal.
- [ ] **Avisos às consultoras: canal e base legal.** O relatório pede SMS, e-mail e WhatsApp.
  - Antes dos avisos: escolher os provedores (o de e-mail já está pendente em "Técnicas / operação") e a base legal
    dos avisos. O consentimento registrado hoje é o das ofertas às clientes, que não cobre aviso à consultora.
- [ ] **Ordem das fases depois da fase 1.** Os pontos 6 e 7, o resto da Parte 2 e os avisos de status estão sem fase
      ([cronograma](cronograma.md#depois-do-relatório-de-19122026)).

## LGPD

- **Onde estão as regras:** em [seguranca/lgpd.md](../seguranca/lgpd.md).
- **De onde veio cada uma:** da [proposta](../seguranca/lgpd-proposta.md).
- **O que fica aqui:** só o que está pendente. O primeiro bloco impede importar os dados reais da Central atual
  ([lista](../seguranca/lgpd.md#antes-de-importar-dados-reais)).
- **Resolvido em 10/12/2026:**
  - a aprovação por escrito do diretor das decisões D1 a D8, da ficha da cliente e do teste de balanceamento;
  - a liberação, pela Mary Kay, do uso dos dados do Em Sintonia;
  - o contrato de operador e a revisão jurídica das bases legais e da proposta. A revisão não cobriu o aviso de
    privacidade nem a declaração completa entregue à titular, que são de 10/12/2026: os dois vão ao advogado
    ("Perguntas para o advogado", abaixo).

  As provas ficam fora do repositório.

### Bloqueiam a importação de dados reais

- [ ] **Exportação e eliminação** dos dados de uma pessoa em todos os serviços. Usam o mesmo mecanismo da rotina de
      retenção, com o prazo considerado vencido na hora ([ADR 0029](../adr/0029-retencao-por-anonimizacao.md)).
  - Decidido em 10/12/2026 no [ADR 0032](../adr/0032-pedidos-de-titulares.md), em 6 PRs. Os contratos (permissão
    `titular`, eventos `titular.*`, pedido e exportação) são o primeiro.
  - A exportação já existe: a API nos serviços de domínio e a página "Exportar dados (LGPD)", com as lacunas do
    item abaixo.
  - Já existem o papel de manutenção com o comando `reter.js` (PR 3) e o consumidor que anota a pendência de
    anonimização (PR 4). Falta: a eliminação de ponta a ponta com a tela e a documentação final. A cópia do registro
    de acesso e a exclusão da conta na hora do pedido entram no PR da eliminação; se ficarem para depois, viram um
    item próprio aqui.
- [x] **A declaração completa traz tudo** (18/12/2026): a identidade exporta a conta de acesso e o registro de acesso
      das sessões ([API](../api/referencia.md#titulares)), e a página de exportação junta os quatro serviços.

- [ ] **Aviso de privacidade** para consultoras, potenciais e clientes, com o e-mail de privacidade. O das
      consultoras é enviado antes da importação.
  - Texto: rascunho de 10/12/2026 em [aviso-de-privacidade.md](../seguranca/aviso-de-privacidade.md), com marcadores
    no lugar do e-mail, dos nomes e dos provedores. É texto novo, fora da aprovação e da revisão jurídica de
    10/12/2026: aguarda a leitura do responsável pelo projeto e do advogado e, depois, a aprovação do diretor.
  - Falta: a leitura do advogado, a aprovação, preencher os marcadores fora do repositório, a tela (depois da
    aprovação) e o envio às consultoras.
- [ ] **Textos da declaração completa: aguardando leitura do responsável pelo projeto e do advogado**, junto com o
      aviso de privacidade. São os textos fixos de `packages/contratos/src/titulares.ts`: `DECLARACAO_DOS_ASSUNTOS`
      (dados, origem, finalidade, base legal e prazo de cada assunto), o histórico, o compartilhamento e o que fica
      por obrigação legal. Em 26/12/2026, o assunto "tarefas" ganhou as tarefas de que a consultora é a responsável e
      o passo a passo aplicado a ela: o texto novo vai junto na mesma leitura.
- [ ] **Tornar as colunas de maioridade NOT NULL antes de entrar dado real.** São `potencial.maioridade_confirmada_em`
      e `maioridade_confirmada_por` (serviço da equipe). Hoje ficam anuláveis porque o banco local é compartilhado e
      cadastros anteriores à regra não têm a confirmação. Uma migração nova, com o banco sem esses cadastros, troca o
      CHECK `potencial_maioridade_consistente` por NOT NULL nas duas.
- [ ] **Exigir a confirmação de maioridade em qualquer outro caminho de cadastro, como uma importação de
      potenciais.** Hoje o único caminho é o `POST /api/potenciais`, que já exige. As clientes nasceram com a regra
      e com as colunas NOT NULL: o único caminho é o `POST /api/clientes`, que exige
      ([servicos/execucao.md](../servicos/execucao.md#clientes)).

- [ ] **Ambiente de produção pronto.** Dados reais só entram em ambiente de produção, nunca no ambiente local nem
      num de teste. Por isso também bloqueiam a importação estes itens de [Técnicas / operação](#técnicas--operação):
  - a plataforma de produção;
  - o backup por banco, com teste de restauração;
  - o MFA para diretora e administração;
  - a proteção da branch `main`;
  - a varredura de vulnerabilidades das imagens na CI.

### Depois

- [ ] **Rotina de retenção** em cada serviço com dado pessoal
      ([ADR 0029](../adr/0029-retencao-por-anonimizacao.md)). Precisa estar no ar antes de o primeiro prazo vencer.
- [ ] **Prazo máximo dos logs** e quem pode lê-los, definidos com a escolha da plataforma. O mínimo é de 6 meses,
      pelo Marco Civil da Internet, art. 15.
- [ ] **Reavaliar larga escala, alto risco e encarregado** quando o sistema atender muitas unidades. Quem reavalia é
      a empresa operadora ([lgpd.md](../seguranca/lgpd.md#alto-risco-e-larga-escala)).

- [ ] **Nome da consultora em `configuracao_de_clientes` (execução).** O `nome_da_consultora` é texto livre, e a
      eliminação, que acha os registros pelos IDs, não o alcança. Trocar o texto por uma referência ao ID da
      consultora e montar o nome na exibição. Fica fora do 5b
      ([ADR 0032](../adr/0032-pedidos-de-titulares.md#eliminação-na-manutenção-atualização-de-18122026)).
- [ ] **Eventos com nome na fila de não roteados.** A fila `central.eventos.nao-roteados` guarda até 10 000
      eventos que nenhuma fila assinou, e os `consultora.*` levam nome e código MK. A eliminação não chega lá.
      Decidir entre um prazo na fila (como os 30 dias das filas de mortos) e tirar o nome desses eventos.

### Perguntas para o advogado

Vão juntas, numa só consulta:

- [ ] **Aviso de privacidade** ([texto](../seguranca/aviso-de-privacidade.md)): texto novo, que a revisão jurídica de
      10/12/2026 não cobriu.
- [ ] **Declaração completa entregue à titular** (art. 19, II): os textos fixos que a exportação dos dados de uma
      pessoa entrega, com os dados, a origem, a finalidade, a base legal e o prazo de cada assunto
      ([ADR 0032](../adr/0032-pedidos-de-titulares.md)). Também é texto novo, fora da revisão de 10/12/2026.
- [ ] **Registro de acesso depois da eliminação.** Quando a titular pede a eliminação, a conta dela é apagada e o
      registro de acesso (IP e horários das sessões) fica pelos 6 meses do Marco Civil, art. 15, ligado só ao ID da
      conta, sem nome e sem e-mail ([ADR 0032](../adr/0032-pedidos-de-titulares.md#registro-de-acesso)). Isso basta
      para atender a uma ordem judicial, ou o registro precisa guardar mais alguma coisa?
- [ ] **Texto dos consentimentos depois da eliminação da consultora.** O texto que a cliente aceitou
      (`consentimento_de_ofertas`, na execução) traz o nome da consultora da unidade. Quando a consultora pede a
      eliminação, o texto fica como está, porque é a prova do que a cliente aceitou
      ([ADR 0032](../adr/0032-pedidos-de-titulares.md#eliminação-na-manutenção-atualização-de-18122026)). A prova
      justifica manter o nome, ou ele precisa sair?

## Técnicas / operação

- [ ] **Fuso horário por unidade**: hoje todas usam `America/Sao_Paulo` para "hoje" e "mês" (contatos do dia,
      inícios do mês, retornos atrasados). Unidade em outro fuso precisaria do próprio.
- [ ] **Plataforma de produção** (Kubernetes, PaaS ou servidor próprio) — decidida "para depois". Bloqueia a
      importação de dados reais.
- [ ] **Provedor de e-mail** (convites, "esqueci minha senha" self-service e lembretes da agenda).
- [ ] **Lembretes e integração de calendário da agenda** (Google, Outlook). O PDF pede a integração "opcional e
      autorizada": falta escolher o canal (e-mail, notificação do app), quem autoriza e o consentimento (LGPD). A
      decisão de guardar dia e hora sem fuso já prevê o cálculo do instante na hora do aviso
      ([ADR 0024](../adr/0024-dia-e-hora-no-relogio-da-unidade.md)).
- [ ] **Agenda e tarefas no app** (Expo): hoje só na web.
- [ ] **MFA** (TOTP) para diretora e administração. Bloqueia a importação de dados reais.
- [ ] mTLS entre serviços (substituir a chave do gateway) — junto com a plataforma.
- [ ] Rastreamento distribuído (OpenTelemetry) e painel de métricas/alertas.
- [x] Varredura de vulnerabilidades das imagens na CI (19/12/2026): Trivy em cada imagem no PR e na main, e toda
      semana nas imagens da main ([ADR 0034](../adr/0034-trivy-nas-imagens.md)).
- [x] **Tirar o drizzle-kit das imagens de produção dos serviços** (19/12/2026). Não era só ele: os peers opcionais
      do better-auth também traziam o Next.js, o React, o vitest e o vite, e os do `@better-auth/expo`, o Expo. O
      `scripts/podar-dependencias.mjs` apaga do `node_modules` da imagem o que o serviço não alcança
      ([dependências](../seguranca/dependencias.md#imagens-de-produção-só-o-que-o-serviço-alcança),
      [ADR 0011](../adr/0011-containers.md#atualização-de-19122026-dependências-de-produção-são-só-as-que-o-serviço-alcança)).
- [ ] Backup por banco e **teste de restauração** periódico. Bloqueia a importação de dados reais.
- [ ] Domínio definitivo e identificadores do app (hoje `br.com.centraldodiretorado.app`, provisório); publicação nas lojas.
- [x] Repositório remoto no GitHub, criado em 02/12/2026. Desde 03/12/2026 fica na organização
      `central-diretorado`, no plano Free; **público desde 17/12/2026**, sem licença de uso
      ([ADR 0022](../adr/0022-seguranca-da-ci.md#repositório-público-atualização-de-17122026)).
- [x] Configurações do GitHub para o repositório público, ligadas em 17/12/2026
      ([ADR 0022](../adr/0022-seguranca-da-ci.md#repositório-público-atualização-de-17122026)): ruleset na `main`
      (PR obrigatório, CI, Semgrep e gitleaks verdes, sem push forçado nem exclusão); secret scanning com push
      protection; aprovação de toda execução de workflow vinda de fork; relato privado de vulnerabilidade.
- [ ] Prazos de resposta a relatos de vulnerabilidade ([SECURITY.md](../../SECURITY.md)).
- [x] **Fuso escrito direto em telas da web.** Feito em 24/12/2026: o `formatarMomento` de
      `apps/web/src/lib/momento.ts` é o único lugar da web que monta data e hora no fuso da unidade, e usa o
      `FUSO_HORARIO_DA_UNIDADE` de `@central/contratos`. Trocaram de uma vez as telas de `consultoras/[id]`,
      `equipe`, `potenciais/[id]`, `tarefas/[id]`, `agenda/[id]`, `clientes/[id]` e a exportação de titulares
      (`lib/titulares.ts`), que repetiam o formatador com o fuso escrito à mão. A agenda segue formatando o dia e a
      hora do compromisso em UTC de propósito ([ADR 0024](../adr/0024-dia-e-hora-no-relogio-da-unidade.md)).
      Apontado na revisão de 04/12/2026.
- [x] **Guarda de consultas simultâneas também no `afterAll`.** Feito em 19/12/2026: o
      `test/recusar-consultas-simultaneas.ts` dos quatro serviços com banco confere também no fim do arquivo,
      depois da limpeza do teste ([testes](../guias/testes.md)). Apontado na revisão de 04/12/2026.
- [ ] **Teste do painel com um serviço fora do ar.** O aviso no lugar dos cartões (PR #29) não tem teste
      automatizado, porque a web ainda não testa páginas. Extrair a decisão de cada resumo (`null` = serviço fora do
      ar, `undefined` = sem permissão) para uma função pura em `apps/web/src/lib/` e testá-la. Apontado na revisão
      de 04/12/2026.
- [x] **Guia do Dependabot e os PRs de segurança**, feito em 19/12/2026 na seção
      [Pacotes que seguem o Expo SDK](../seguranca/dependencias.md#pacotes-que-seguem-o-expo-sdk) e no "Alerta sem
      PR" das correções de segurança. Apontado na revisão de 04/12/2026 (PR #28). A premissa de que a regra só por
      nome barrava o PR de segurança do `react`, `react-dom` e `react-native` não se confirmou no código do
      dependabot-core: o `ignore` sem `versions` não vale para correções de segurança. O guia diz para não fazer o
      merge desse PR.
