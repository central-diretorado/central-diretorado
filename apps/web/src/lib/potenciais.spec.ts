/**
 * Formulário de potencial: o checkbox de maioridade ("on" no FormData) vira `true` antes da validação, e a
 * confirmação só vai no cadastro (o PATCH recusa campo desconhecido).
 */
import { atualizarPotencialSchema, criarPotencialSchema } from '@central/contratos';
import { describe, expect, it } from 'vitest';
import { dadosDoFormularioDePotencial } from './potenciais';

describe('dadosDoFormularioDePotencial', () => {
  it('no cadastro, o checkbox marcado ("on") vira true e passa no contrato', () => {
    const dados = dadosDoFormularioDePotencial({ nome: 'Bruna Lima', maioridadeConfirmada: 'on' }, false);
    expect(dados.maioridadeConfirmada).toBe(true);
    expect(criarPotencialSchema.safeParse(dados).success).toBe(true);
  });

  it('no cadastro, o checkbox desmarcado (campo ausente) vira false e o contrato recusa com o erro no campo', () => {
    const dados = dadosDoFormularioDePotencial({ nome: 'Bruna Lima' }, false);
    expect(dados.maioridadeConfirmada).toBe(false);
    const validacao = criarPotencialSchema.safeParse(dados);
    expect(validacao.success).toBe(false);
    expect(validacao.error?.issues.map((i) => i.path[0])).toContain('maioridadeConfirmada');
  });

  it('na edição, a confirmação não vai no corpo e o contrato da edição aceita', () => {
    const dados = dadosDoFormularioDePotencial({ nome: 'Bruna Lima', maioridadeConfirmada: 'on' }, true);
    expect(dados).not.toHaveProperty('maioridadeConfirmada');
    expect(atualizarPotencialSchema.safeParse(dados).success).toBe(true);
  });

  it('mantém a leitura dos outros campos: vazios viram null onde o contrato espera', () => {
    const dados = dadosDoFormularioDePotencial(
      { nome: 'Bruna Lima', iniciadoraId: '', proximoContatoEm: '', etapa: '', maioridadeConfirmada: 'on' },
      false,
    );
    expect(dados).toMatchObject({ iniciadoraId: null, proximoContatoEm: null, etapa: undefined });
  });
});
