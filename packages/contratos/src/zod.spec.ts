import { describe, expect, it } from 'vitest';
import { z } from './index.js';

// Este arquivo NÃO chama nenhuma configuração: importar os contratos já basta (ver zod.ts e ADR 0020).
describe('z do projeto', () => {
  it('mostra as mensagens padrão em português do Brasil', () => {
    const resultado = z.strictObject({ idade: z.number(), nome: z.string().min(2) }).safeParse({
      idade: 'x',
      nome: 'A',
      extra: 1,
    });
    expect(resultado.error?.issues.map((problema) => problema.message)).toEqual([
      'Entrada inválida: esperava um número, recebeu um texto',
      'Pequeno demais: esperava que o texto tivesse >= 2 caracteres',
      'Chave inválida: "extra"',
    ]);
  });

  it('não gera código em tempo de execução (a CSP da web proíbe eval)', () => {
    expect(z.config().jitless).toBe(true);

    // Sem `jitless`, o Zod compilaria este schema com `new Function` na primeira validação.
    const FunctionOriginal = globalThis.Function;
    let construcoes = 0;
    globalThis.Function = new Proxy(FunctionOriginal, {
      construct(alvo, argumentos, novoAlvo) {
        construcoes += 1;
        return Reflect.construct(alvo, argumentos, novoAlvo) as object;
      },
    });
    try {
      const schema = z.strictObject({ nome: z.string(), codigo: z.string().optional() });
      expect(schema.safeParse({ nome: 'Ana' }).success).toBe(true);
      expect(schema.safeParse({ nome: 'Bia', codigo: 'X1' }).success).toBe(true);
    } finally {
      globalThis.Function = FunctionOriginal;
    }
    expect(construcoes).toBe(0);
  });
});
