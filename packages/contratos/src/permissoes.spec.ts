import { describe, expect, it } from 'vitest';
import { papelTemPermissao } from './permissoes.js';

describe('papelTemPermissao', () => {
  it('concede à diretora e ao administrador a gestão de consultoras', () => {
    for (const papel of ['diretora', 'administrador']) {
      expect(papelTemPermissao(papel, { consultora: ['ler', 'criar', 'editar', 'arquivar'] })).toBe(true);
      expect(papelTemPermissao(papel, { auditoria: ['ler'] })).toBe(true);
    }
  });

  it('concede à diretora e ao administrador o funil de potenciais, inclusive a conversão', () => {
    for (const papel of ['diretora', 'administrador']) {
      expect(papelTemPermissao(papel, { potencial: ['ler', 'criar', 'editar', 'converter'] })).toBe(true);
    }
  });

  it('não concede à consultora acesso aos dados da equipe', () => {
    expect(papelTemPermissao('consultora', { consultora: ['ler'] })).toBe(false);
    expect(papelTemPermissao('consultora', { potencial: ['ler'] })).toBe(false);
    expect(papelTemPermissao('consultora', { equipe: ['ler'] })).toBe(false);
    expect(papelTemPermissao('consultora', { auditoria: ['ler'] })).toBe(false);
  });

  it('só a diretora pode atualizar a unidade e ninguém além dela pode excluí-la', () => {
    expect(papelTemPermissao('diretora', { organization: ['update'] })).toBe(true);
    expect(papelTemPermissao('administrador', { organization: ['delete'] })).toBe(false);
    expect(papelTemPermissao('consultora', { organization: ['update'] })).toBe(false);
  });

  it('aceita vários papéis separados por vírgula (formato do Better Auth)', () => {
    expect(papelTemPermissao('consultora, administrador', { consultora: ['editar'] })).toBe(true);
  });

  it('falha fechada: papel vazio, desconhecido ou com nome de propriedade herdada não concede nada', () => {
    expect(papelTemPermissao(null, { consultora: ['ler'] })).toBe(false);
    expect(papelTemPermissao('', { consultora: ['ler'] })).toBe(false);
    expect(papelTemPermissao('owner', { consultora: ['ler'] })).toBe(false);
    expect(papelTemPermissao('__proto__', { consultora: ['ler'] })).toBe(false);
    expect(papelTemPermissao('toString', { consultora: ['ler'] })).toBe(false);
  });
});
