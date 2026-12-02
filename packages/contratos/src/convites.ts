/**
 * Contrato do cadastro por convite.
 *
 * O cadastro aberto ("criar conta") é DESLIGADO na API. Só entra quem foi convidado:
 * a diretora/administração cria o convite e compartilha o link; quem tem o link
 * cria a própria senha. Ter o link (que é secreto e expira) é a prova de que a pessoa
 * recebeu o convite. Fluxo completo: docs/servicos/identidade.md.
 */
import { z } from './zod.js';

/** Política de senha (mesmos limites configurados no Better Auth; ver docs/seguranca/autenticacao.md). */
export const TAMANHO_MINIMO_DA_SENHA = 12;
export const TAMANHO_MAXIMO_DA_SENHA = 128;

export const senhaSchema = z
  .string()
  .min(TAMANHO_MINIMO_DA_SENHA, `A senha precisa ter pelo menos ${TAMANHO_MINIMO_DA_SENHA} caracteres.`)
  .max(TAMANHO_MAXIMO_DA_SENHA, `A senha pode ter no máximo ${TAMANHO_MAXIMO_DA_SENHA} caracteres.`);

export const cadastroPorConviteSchema = z.strictObject({
  nome: z.string().trim().min(2, 'Informe seu nome.').max(120),
  senha: senhaSchema,
});
export type CadastroPorConvite = z.input<typeof cadastroPorConviteSchema>;

export const resultadoCadastroPorConviteSchema = z.object({
  email: z.string(),
});
export type ResultadoCadastroPorConvite = z.infer<typeof resultadoCadastroPorConviteSchema>;
