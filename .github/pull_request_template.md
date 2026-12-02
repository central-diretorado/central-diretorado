## O que muda

<!-- Descreva a mudança e o MOTIVO (o "porquê" é obrigatório neste projeto). -->

## Checklist de segurança e documentação

- [ ] Toda rota nova tem `@ExigePermissao` (ou `@Publico` com justificativa no código) e está na tabela de rotas do gateway, se for pública.
- [ ] Dados de entrada validados com schema do `@central/contratos` (objeto estrito: campo desconhecido é recusado).
- [ ] Tabela nova com dados de unidade tem `unidade_id`, RLS (política + `FORCE`) e `GRANT` mínimo na migração.
- [ ] Nenhum segredo, dado pessoal real ou token em código, teste, log ou print.
- [ ] Logs usam objeto (segundo argumento), nunca dado variável interpolado na mensagem.
- [ ] Testes cobrem o caminho feliz E as recusas (401, 403, 404 de outra unidade, validação).
- [ ] Decisão nova ou mudada? ADR em `docs/adr/`. Documentação do serviço/API/dados atualizada.
- [ ] `CHANGELOG.md` atualizado na seção "Não lançado".

## Como testar

<!-- Passos para quem revisa reproduzir. -->
