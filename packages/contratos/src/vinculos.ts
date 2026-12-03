/**
 * Vínculo de um registro da execução (tarefa, compromisso da agenda) com uma consultora ou um potencial, que
 * são da equipe. Fica guardado só pelo ID, e o nome é montado na tela (ADR 0021).
 */
import { z } from './zod.js';
import { idSchema } from './comum.js';

/** Com o que o registro se relaciona. "cliente" entra quando o módulo de clientes existir. */
export const TIPOS_DE_VINCULO = ['consultora', 'potencial'] as const;
export type TipoDeVinculo = (typeof TIPOS_DE_VINCULO)[number];
export const ROTULOS_DOS_VINCULOS: Readonly<Record<TipoDeVinculo, string>> = {
  consultora: 'Consultora',
  potencial: 'Potencial',
};

export const vinculoSchema = z.strictObject({
  tipo: z.enum(TIPOS_DE_VINCULO, { error: 'Tipo de vínculo inválido.' }),
  id: idSchema,
});
export type Vinculo = z.infer<typeof vinculoSchema>;
