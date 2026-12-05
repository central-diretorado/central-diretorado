# Telas (resumo do protótipo visual em PDF)

Origem: "Central do Diretorado — Projeto Visual v1.0" (28/11/2026). As imagens do PDF são **propostas de
interface**, não capturas do sistema antigo; a migração deve preservar os cadastros e confirmar as regras
oficiais. Situação em 04/12/2026.

| #   | Tela                | Área / serviço           | Situação                                                                                             | Critério de aceite (PDF)                                                 |
| --- | ------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| 01  | Painel              | composição (gateway/web) | Parcial: consultoras, funil e tarefas                                                                | Totais refletem cadastros reais, sem duplicidade                         |
| 02  | Consultoras         | equipe                   | **Feito** (cadastro, busca, arquivar, histórico)                                                     | ID único; alterar nome não apaga histórico                               |
| 03  | Potenciais          | equipe                   | **Feito** na web e no app (funil, contatos, atrasados, conversão)                                    | Início confirmado entra no cadastro e nas metas do mês                   |
| 04  | Reativação          | equipe                   | **Feito** na web (base configurável, plano, contatos, confirmação pelo status oficial); app a seguir | Reativação confirmada por dados oficiais                                 |
| 05  | Clientes e vendas   | execução                 | A fazer                                                                                              | Venda atualiza indicadores sem confundir receita com pontos              |
| 06  | Passo a passo       | execução                 | A fazer                                                                                              | Progresso calculado das ações registradas; definir os 3 grupos de vendas |
| 07  | Tarefas             | execução                 | **Feito** (falta importar as 77 históricas)                                                          | Concluída sai das pendentes, fica no histórico, atualiza o painel        |
| 08  | Agenda              | execução                 | A fazer                                                                                              | Abrir uma consultora mostra seus eventos                                 |
| 09  | Universidade MK     | desenvolvimento          | A fazer                                                                                              | Marcar curso de uma consultora não altera as outras                      |
| 10  | Trilhas individuais | desenvolvimento          | A fazer                                                                                              | Plano individual sem alterar a trilha padrão                             |
| 11  | Metas               | desenvolvimento          | A fazer                                                                                              | Não apresentar elegibilidade oficial com dados incompletos               |

Além do PDF (necessárias para operar): entrar, definir senha, aceitar convite, escolher unidade e
**Equipe e acessos** (convidar, listar e remover pessoas).

## O que cada tela precisa (do PDF)

- **01 Painel**: indicadores (pontos, inícios, ativas, A3, tarefas vencidas, cursos concluídos); seleção de mês;
  data e fonte de cada número; clique abre a lista filtrada; meta mensal e evolução para Diretoria e Carro Rosa.
- **02 Consultoras**: nome, código MK, contato, data de início, iniciadora, status oficial; histórico de pedidos,
  pontos por mês, reativações, observações; perfil ligado a treinamentos, tarefas, agenda e plano; importação
  conciliando nomes e códigos (revisar conflitos antes de mesclar).
- **03 Potenciais**: funil (novo contato, abordado, interessado, apresentação, follow-up, início, arquivado);
  interações (data, canal, resposta, interesse, próximo contato, responsável); conversão sem repetir cadastro;
  retornos atrasados. Mínimo: 10 abordagens/dia, 10 inícios/mês (meta interna).
- **04 Reativação**: elegibilidade APN pela classificação oficial; plano de ação; resultados; tarefas e agenda
  sem novo cadastro.
- **05 Clientes e vendas**: ficha (necessidades, produtos, consentimentos); atendimento, itens, valores,
  recebimentos, custo; indicações, pós-venda, reposição; vínculo com o passo a passo 2+2+2.
- **06 Passo a passo**: rotina por data; mínimos (vendas 2+2+2, 10 potenciais/dia); evidências; integração.
- **07 Tarefas**: título, descrição, prioridade, responsável, prazo, vínculo; estados (pendente, em andamento,
  concluída, em espera, cancelada); conclusão com resultado; importar as 77 tarefas históricas.
- **08 Agenda**: dia/semana/mês; tipos (entrevista de início, apresentação, treinamento, retorno, reunião);
  vínculo com consultora/potencial/cliente; lembretes (integração de calendário opcional e autorizada).
- **09 Universidade MK**: 7 cursos oficiais com categoria (permitir novos); vínculo individual; status (sem
  registro, não realizado, concluído) com data e observações; progresso e filtros. Títulos no PDF:
  1. Reforma Tributária: como preparar o seu Negócio Independente
  2. Especialista na Nova Base TimeWise 3D®
  3. Conhecimento que Vende: Experiência e Produtos Mary Kay
  4. Carreira Mary Kay: de Consultora à Líder
  5. Elite Digital Mary Kay
  6. Iniciadoras: A Arte de Iniciar e Acompanhar
  7. Novas Consultoras: Minha Jornada como Consultora Mary Kay
- **10 Trilhas**: trilha de 30 dias (organização, produto, abordagem, demonstração, fechamento, pós-venda, gestão,
  continuidade); conteúdo por etapa; assistiu x executou; plano da Luandra (qualificação até dezembro).
- **11 Metas**: pontos, inícios, ativas, A3, qualificação, marcos; histórico mensal; Carro Rosa (data-alvo
  20/06/2027); validar critérios no regulamento antes de automatizar.

## Requisitos transversais (PDF)

Banco persistente com IDs estáveis, histórico e backup; autenticação com administrador e acesso individual
limitado (LGPD, consentimento, permissões); importação do "Em Sintonia" por arquivo validado (integração
automática só com acesso autorizado e interface oficial); responsivo (telefone e tablet), busca, filtros e
estados vazios; migração com deduplicação por código MK, validação de totais e teste de restauração.
