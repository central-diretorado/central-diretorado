# Pendências (decisões em aberto)

Itens que dependem do negócio ou da operação. Quando decidir, registre aqui (e em ADR, se for técnico).

## Negócio (validar com a diretora)

Em 02/12/2026 ficou decidido confirmar cada item com a diretora. As propostas abaixo vêm do PDF e de material
público da Mary Kay, que não é oficial e pode estar desatualizado. **Nenhuma proposta vira regra no código
antes da confirmação.** O "Enquanto isso" diz como o sistema se comporta até lá.

- [ ] **Status oficiais das consultoras.**
  - Proposta: A1, A2 e A3 = ativa (A1 é o mês do pedido mínimo, de cerca de 300 pontos num pedido só; A2 e
    A3 são os dois meses seguintes); P1, P2 e P3 = inativa (materiais antigos usam I1 a I3); T = terminada;
    N = nova. O painel contaria A1 a A3 como "ativas".
  - Enquanto isso: o campo aceita o código curto oficial (até 10 letras ou números) e mostra "A confirmar"
    quando vazio.
- [x] **APN e quem entra na base de reativação.** Decidido em 05/12/2026 pela diretora: entram na base as inativas
      (P1, P2 e P3) e as terminadas (T), que também podem voltar; as ativas (A1, A2 e A3) confirmam a reativação.
      "APN" fica só como rótulo interno dessa base, porque a sigla não tem definição oficial confirmada.
  - Como fica: a regra vem preenchida na configuração da reativação e vale depois que a unidade salva
    ([ADR 0025](../adr/0025-reativacao-confirmada-pelo-status-oficial.md)).
  - A confirmar: se o status das terminadas vem só como "T" ou com número (a resposta cita "T2" e "T7"). Com
    número, a lista da base precisa de cada código.
- [ ] **Formato do código MK.**
  - Proposta: exatamente 6 letras ou números, em maiúsculas; código só com números é completado com zeros à
    esquerda.
  - Enquanto isso: aceita de 3 a 20 letras ou números.
- [ ] **Os três grupos do 2 + 2 + 2** (passo a passo: meta de 2 por grupo, por dia). O PDF pede para definir
      antes da implantação.
  - Proposta: o pós-venda clássico da Mary Kay, com contato 2 dias, 2 semanas e 2 meses depois da compra. O
    sistema montaria as listas do dia a partir das vendas registradas.
  - Enquanto isso: os grupos serão configuráveis (nome e regra).
- [ ] **Papéis**: o que a consultora verá no acesso individual (trilha, cursos, agenda próprios?). Hoje ela não
      vê tarefas nem a agenda da unidade.
      Decidido em 02/12/2026: a administradora altera os dados da unidade e muda o papel das pessoas, exceto o
      de diretora ([servicos/identidade.md](../servicos/identidade.md#quem-pode-editar)).
- [ ] **Critérios de carreira** no regulamento vigente. Valores do PDF, todos marcados como "a validar":
      Qualificação = 10 ativas; Diretoria = 40 ativas e 40.000 pontos; Carro Rosa = 60.000 pontos por 6 meses,
      com data-alvo em 20/06/2027. Metas internas do PDF: 10.000 pontos e 10 inícios por mês; base-alvo de 50
      consultoras (preferência de 40 em A3).
  - Enquanto isso: metas editáveis; o sistema não calcula elegibilidade oficial (critério de aceite do PDF).
- [ ] **Cursos da Universidade MK**: os 7 títulos estão no PDF ([telas.md](telas.md)); faltam as categorias.
- [ ] **Trilha de 30 dias**: os temas estão no PDF; faltam o conteúdo, os links oficiais e a tarefa de cada dia.
- [ ] **Importação do "Em Sintonia"** (portal oficial da Mary Kay para consultoras e diretoras): qual relatório
      exportar, formato do arquivo (planilha, CSV ou PDF) e colunas. Peça um arquivo de exemplo só com o
      cabeçalho, ou com linhas fictícias: dado pessoal real não deve circular para isso.
- [ ] Migração das **77 tarefas históricas** e dos cadastros da Central atual: acesso e exportação.

Fontes do levantamento (material não oficial):
[caderno de carreira 2025](https://pt.scribd.com/document/879734060/Caderno-Carreira-2025),
[status de atividade](https://www.pinktruth.com/2011/02/28/decoding-your-mary-kay-activity-status/),
[código de consultora](https://www.revendedora.net/como-recuperar-ou-descobrir-codigo-consultora-mary-kay),
[número de consultor](https://www.ehow.com.br/encontrar-numero-consultor-mary-kay-como_13199/),
[Em Sintonia na revista da unidade](https://www.yumpu.com/pt/document/view/59586832/revista-da-unidade-poder-rosa-dezembro-2017).

## LGPD

- [ ] Base legal e consentimentos (consultoras, potenciais, clientes); encarregado (DPO) e canal de contato.
- [ ] Prazo de retenção de arquivados, do histórico de alterações e dos logs.
- [ ] Procedimento de atendimento a titulares (inclusive eliminação definitiva).

## Técnicas / operação

- [ ] **Fuso horário por unidade**: hoje todas usam `America/Sao_Paulo` para "hoje" e "mês" (contatos do dia,
      inícios do mês, retornos atrasados). Unidade em outro fuso precisaria do próprio.
- [ ] **Plataforma de produção** (Kubernetes, PaaS ou servidor próprio) — decidida "para depois".
- [ ] **Provedor de e-mail** (convites, "esqueci minha senha" self-service e lembretes da agenda).
- [ ] **Lembretes e integração de calendário da agenda** (Google, Outlook). O PDF pede a integração "opcional e
      autorizada": falta escolher o canal (e-mail, notificação do app), quem autoriza e o consentimento (LGPD). A
      decisão de guardar dia e hora sem fuso já prevê o cálculo do instante na hora do aviso
      ([ADR 0024](../adr/0024-dia-e-hora-no-relogio-da-unidade.md)).
- [ ] **Agenda e tarefas no app** (Expo): hoje só na web.
- [ ] **MFA** (TOTP) para diretora e administração.
- [ ] mTLS entre serviços (substituir a chave do gateway) — junto com a plataforma.
- [ ] Rastreamento distribuído (OpenTelemetry) e painel de métricas/alertas.
- [ ] Varredura de vulnerabilidades das imagens na CI (Trivy ou equivalente).
- [ ] **Tirar o drizzle-kit das imagens de produção dos serviços.** Ele entra como `devOptional` (dependência
      opcional do better-auth, que vem pelo `@central/contratos`), e o `npm ci --omit=dev` mantém esse tipo. Com ele
      vem o esbuild 0.18 do [risco aceito](../seguranca/dependencias.md#riscos-aceitos). Nada o executa em produção,
      mas é código vulnerável na imagem. Avaliar: apagar a pasta no estágio `dependencias-de-producao` do
      `servicos/Dockerfile` (o `--omit=optional` também tiraria dependências opcionais que podem ser necessárias,
      como binários por plataforma) e validar com `docker compose --profile completo up --build`.
- [ ] Backup por banco e **teste de restauração** periódico.
- [ ] Domínio definitivo e identificadores do app (hoje `br.com.centraldodiretorado.app`, provisório); publicação nas lojas.
- [x] Repositório remoto no GitHub (privado), criado em 02/12/2026. Desde 03/12/2026 fica na organização
      `central-diretorado`, no plano Free ([ADR 0022](../adr/0022-seguranca-da-ci.md)).
- [ ] Proteção da branch `main` (PR obrigatório + CI verde). No plano Free, repositório privado não tem proteção
      de branch nem rulesets; na organização, exige o plano Team. Decidir antes de dar escrita no repositório a
      outra pessoa.
- [ ] Canal privado para reporte de vulnerabilidades (e-mail de segurança) e prazos de resposta
      ([SECURITY.md](../../SECURITY.md)).
