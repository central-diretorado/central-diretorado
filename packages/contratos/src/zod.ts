/**
 * O `z` do projeto, já configurado. API, web, app e os próprios contratos importam o Zod DAQUI
 * (`import { z } from '@central/contratos'`), nunca de 'zod' direto. O lint recusa o import direto.
 *
 * Por que um módulo só para isso ([ADR 0020](../../../docs/adr/0020-zod-sem-compilacao.md)): a configuração
 * do Zod é global e precisa valer ANTES de o primeiro schema ser criado. O Zod 4 decide no momento em que
 * CRIA um schema de objeto se vai compilá-lo com `new Function`. Quem importa o `z` daqui faz este arquivo
 * rodar primeiro, porque módulos importados executam antes de quem os importa. No `package.json`, o campo
 * `sideEffects` marca este arquivo para o empacotador da web não descartá-lo.
 *
 * - `jitless: true`: o Zod não gera código em tempo de execução. Para saber se pode compilar, ele testa
 *   `new Function("")`. Na web, a CSP proíbe `eval` (ADR 0010): o teste falhava e o Zod seguia no modo
 *   interpretado, que valida igual, mas o navegador registrava uma violação de CSP em toda tela com
 *   formulário. Esse ruído esconderia uma violação de verdade. Nos servidores, também deixa de existir
 *   geração de código a partir de texto. O custo é uma validação um pouco mais lenta, desprezível no
 *   tamanho das nossas requisições.
 * - Mensagens padrão em português do Brasil em todo lugar onde os contratos rodam. Antes, cada aplicação
 *   chamava uma função no seu ponto de entrada. Na web esse ponto (o layout raiz) roda só no servidor,
 *   então o navegador mostrava as mensagens padrão em inglês.
 */
import { z } from 'zod';
import { ptBR } from 'zod/locales';

z.config({ ...ptBR(), jitless: true });

export { z };
