# Pendências (decisões em aberto)

Itens que dependem do negócio ou da operação. Quando decidir, registre aqui (e em ADR, se for técnico).

## Negócio (validar com a diretora / regulamento oficial)

- [ ] **Lista oficial de status** das consultoras (A1/A2/A3, APN, inativas...) e o significado de cada um.
      Hoje o campo aceita o código curto oficial e mostra "A confirmar" quando vazio.
- [ ] **Formato do código MK** (hoje: 3–20 letras/números).
- [ ] **Papéis**: nomes e escopo de diretora, administrador(a) e consultora; o que a consultora verá no acesso
      individual (trilha, cursos, agenda próprios?).
- [ ] Os **três grupos do 2 + 2 + 2** (passo a passo) — o PDF pede para definir antes da implantação.
- [ ] Critérios oficiais de **Qualificação, Diretoria e Carro Rosa** (regulamento vigente).
- [ ] Os **7 cursos** oficiais com categorias; conteúdo e links da **trilha de 30 dias**.
- [ ] **Importação do "Em Sintonia"**: formato do arquivo exportado, campos, regra de conflito ao mesclar.
- [ ] Migração das **77 tarefas históricas** e dos cadastros da Central atual: acesso e exportação.

## LGPD

- [ ] Base legal e consentimentos (consultoras, potenciais, clientes); encarregado (DPO) e canal de contato.
- [ ] Prazo de retenção de arquivados, do histórico de alterações e dos logs.
- [ ] Procedimento de atendimento a titulares (inclusive eliminação definitiva).

## Técnicas / operação

- [ ] **Fuso horário por unidade**: hoje todas usam `America/Sao_Paulo` para "hoje" e "mês" (contatos do dia,
      inícios do mês, retornos atrasados). Unidade em outro fuso precisaria do próprio.
- [ ] **Plataforma de produção** (Kubernetes, PaaS ou servidor próprio) — decidida "para depois".
- [ ] **Provedor de e-mail** (convites e "esqueci minha senha" self-service).
- [ ] **MFA** (TOTP) para diretora e administração.
- [ ] mTLS entre serviços (substituir a chave do gateway) — junto com a plataforma.
- [ ] Rastreamento distribuído (OpenTelemetry) e painel de métricas/alertas.
- [ ] Varredura de vulnerabilidades das imagens na CI (Trivy ou equivalente).
- [ ] Backup por banco e **teste de restauração** periódico.
- [ ] Domínio definitivo e identificadores do app (hoje `br.com.centraldodiretorado.app`, provisório); publicação nas lojas.
- [ ] Repositório remoto (GitHub) e proteção da branch `main` (PR obrigatório + CI verde).
- [ ] Canal privado para reporte de vulnerabilidades (e-mail de segurança) e prazos de resposta
      ([SECURITY.md](../../SECURITY.md)).
