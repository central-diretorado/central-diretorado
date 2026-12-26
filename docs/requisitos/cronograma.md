# Cronograma

Referência do PDF: seis semanas (o time estima prazo e custo reais). Ajustado à arquitetura de microsserviços.

| Semana | Fase (PDF)            | Serviços                    | Entregas                                             | Situação                                                                                                                  |
| ------ | --------------------- | --------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 01     | Base e migração       | gateway, identidade, equipe | Login, bancos, cadastro único, segurança de base, CI | **Base entregue** (falta importação: depende do formato do Em Sintonia)                                                   |
| 02     | Gestão da equipe      | equipe                      | Painel, potenciais, reativação                       | Em andamento: potenciais e reativação feitos (base da reativação confirmada pela diretora em 05/12/2026); painel parcial  |
| 03     | Execução diária       | **execução** (novo)         | Clientes, vendas, passo a passo, tarefas, agenda     | Em andamento: tarefas, agenda, clientes e vendas feitas (falta importar as 51 tarefas); pós-venda e passo a passo a fazer |
| 04     | Universidade MK       | **desenvolvimento** (novo)  | Catálogo, vínculo individual, status, filtros        | **Entregue** na web (catálogo, vínculo individual, status, progresso e filtros); app a seguir                             |
| 05     | Trilhas e metas       | desenvolvimento             | Planos individuais, indicadores, histórico           | **Entregue** na web (metas do mês, fechamento, histórico e marcos; trilha padrão e planos individuais); app a seguir      |
| 06     | Homologação e entrega | todos                       | Testes mobile, importação final, segurança, backup   | A fazer                                                                                                                   |

"Antes de começar" (PDF): confirmar acesso e exportação da Central atual; validar regras oficiais, os três
grupos de vendas do passo a passo e a lista de consultoras; definir quem pode editar; combinar orçamento, prazo e
suporte. Ver [pendencias.md](pendencias.md), que já tem as respostas da diretora de 05/12/2026.

## Depois do relatório de 19/12/2026

O [relatório de 19/12/2026](relatorio-de-19-12.md) traz 8 pontos a melhorar, a busca global e o que falta
implementar. Ordem combinada em 26/12/2026:

| Fase     | O que entra                                                                                                                             | Situação                                                             |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Etapa 0  | O relatório nos requisitos, com o que já existe, a tabela de status como fonte e as pendências                                          | Documentação                                                         |
| Fase 1   | Pontos 1 a 5 (ordenação, visões salvas, ações em lote, painel com o mês anterior, metas com ritmo) e a busca global (Ctrl+K), só na web | Roteiro aguardando aprovação                                         |
| Ponto 8  | Passo a passo com roteiros guiados                                                                                                      | API na main (#127); telas no PR 2 (`funcionalidade/passo-a-passo-2`) |
| Sem fase | Pontos 6 e 7, o resto da Parte 2 e os avisos automáticos de status                                                                      | A decidir ([pendências](pendencias.md#relatório-de-19122026))        |
