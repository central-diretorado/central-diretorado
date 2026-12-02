# 0020 — Zod sem compilação em tempo de execução, configurado no pacote de contratos

- Situação: Aceita
- Data: 2026-12-02

## Contexto

O teste da web em produção local (compose completo, atrás do Caddy) mostrou duas falhas com a mesma origem.

1. **Violação de CSP nas telas com formulário.** A CSP bloqueou um `eval` (`script-src`). O Zod 4 compila
   os validadores de objeto com `new Function`. Para saber se pode, ele testa `new Function("")` no momento
   em que **cria** cada schema de objeto. A CSP da web proíbe `eval` ([0010](0010-web-nextjs-mesmo-dominio.md)),
   então o teste falha e o Zod segue no modo interpretado, que valida igual. Mesmo assim, o navegador
   registra a violação. Esse ruído esconderia uma violação de verdade (um XSS tentando executar código) e,
   com relatórios de CSP ligados, encheria o canal de alarmes falsos.
2. **Mensagens de validação em inglês no navegador.** A configuração em português era uma função
   (`configurarZodEmPortugues`) chamada no ponto de entrada de cada aplicação. Na web, esse ponto era o
   layout raiz, que é componente de **servidor**, então o navegador nunca executava a chamada.

A configuração do Zod é global. No caso da compilação, ela precisa valer **antes** de o schema ser criado,
e uma chamada no ponto de entrada não garante essa ordem: os schemas dos contratos são criados quando o
pacote é importado, antes de o corpo do ponto de entrada rodar.

## Decisão

- O pacote `@central/contratos` ganha o módulo `src/zod.ts`. Ao ser carregado, ele configura o Zod
  (`jitless: true` e mensagens `pt-BR`) e exporta o `z`. Todo arquivo de contrato importa o `z` dele, e
  módulos importados executam antes de quem os importa. Assim, a configuração vale antes do primeiro
  schema em todo lugar onde os contratos rodam (serviços, web, app e testes), sem chamada a lembrar.
- O resto do código importa o `z` de `@central/contratos`, nunca de `zod`. O lint recusa o import direto
  (`no-restricted-imports`); import só de tipo continua permitido.
- No `package.json` dos contratos, `"sideEffects": ["./dist/zod.js"]`. O pacote continua declarado sem
  efeitos colaterais, exceto esse arquivo, para o empacotador da web não descartá-lo.

## Alternativas consideradas

- **Liberar `unsafe-eval` na CSP**: reabre, para qualquer XSS, o caminho de executar texto como código.
  Descartada.
- **Ignorar a violação**, já que o Zod cai sozinho no modo interpretado: mantém o ruído e não resolve as
  mensagens em inglês.
- **Configurar só na web**, com um módulo cliente carregado primeiro (`instrumentation-client.ts`): resolve a
  web, mas mantém duas formas de configurar e deixa os outros pontos de entrada dependendo de uma chamada.
- **Manter a compilação nos servidores**, onde não há CSP: o ganho de desempenho é desprezível no tamanho
  das nossas requisições, e um comportamento único é mais simples de entender. De quebra, os servidores não
  geram código a partir de texto.

## Consequências

- Mensagens padrão do Zod em português também no navegador e no app.
- Nenhuma violação de CSP nas telas com formulário.
- A validação fica um pouco mais lenta (modo interpretado), o que é irrelevante hoje. Se um dia pesar, meça
  antes de mudar.
- Importar `zod` direto falha no lint. O teste `packages/contratos/src/zod.spec.ts` garante as mensagens em
  português e que validar não constrói `Function`.
