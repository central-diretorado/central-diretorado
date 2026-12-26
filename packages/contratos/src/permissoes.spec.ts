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

  it('concede à diretora e ao administrador as tarefas; a consultora ainda não as vê', () => {
    for (const papel of ['diretora', 'administrador']) {
      expect(papelTemPermissao(papel, { tarefa: ['ler', 'criar', 'editar'] })).toBe(true);
    }
    expect(papelTemPermissao('consultora', { tarefa: ['ler'] })).toBe(false);
  });

  it('concede à diretora e ao administrador a agenda; a consultora ainda não a vê', () => {
    for (const papel of ['diretora', 'administrador']) {
      expect(papelTemPermissao(papel, { compromisso: ['ler', 'criar', 'editar'] })).toBe(true);
    }
    expect(papelTemPermissao('consultora', { compromisso: ['ler'] })).toBe(false);
  });

  it('concede à diretora e ao administrador a reativação, inclusive a configuração; a consultora não a vê', () => {
    for (const papel of ['diretora', 'administrador']) {
      expect(papelTemPermissao(papel, { reativacao: ['ler', 'editar', 'configurar'] })).toBe(true);
    }
    expect(papelTemPermissao('consultora', { reativacao: ['ler'] })).toBe(false);
  });

  it('concede à diretora e ao administrador a Universidade MK; a consultora ainda não a vê', () => {
    for (const papel of ['diretora', 'administrador']) {
      expect(papelTemPermissao(papel, { curso: ['ler', 'criar', 'editar', 'registrar'] })).toBe(true);
    }
    expect(papelTemPermissao('consultora', { curso: ['ler'] })).toBe(false);
  });

  it('concede à diretora e ao administrador as metas; a consultora ainda não as vê', () => {
    for (const papel of ['diretora', 'administrador']) {
      expect(papelTemPermissao(papel, { meta: ['ler', 'editar'] })).toBe(true);
    }
    expect(papelTemPermissao('consultora', { meta: ['ler'] })).toBe(false);
  });

  it('concede à diretora e ao administrador as trilhas; a consultora ainda não as vê', () => {
    for (const papel of ['diretora', 'administrador']) {
      expect(papelTemPermissao(papel, { trilha: ['ler', 'criar', 'editar', 'registrar'] })).toBe(true);
    }
    expect(papelTemPermissao('consultora', { trilha: ['ler'] })).toBe(false);
  });

  it('concede à diretora e ao administrador os roteiros do passo a passo; a consultora ainda não os vê', () => {
    for (const papel of ['diretora', 'administrador']) {
      expect(papelTemPermissao(papel, { roteiro: ['ler', 'criar', 'editar', 'aplicar'] })).toBe(true);
    }
    expect(papelTemPermissao('consultora', { roteiro: ['ler'] })).toBe(false);
  });

  it('concede à diretora e ao administrador as clientes da unidade; a consultora não as vê', () => {
    for (const papel of ['diretora', 'administrador']) {
      expect(papelTemPermissao(papel, { cliente: ['ler', 'criar', 'editar', 'configurar'] })).toBe(true);
    }
    expect(papelTemPermissao('consultora', { cliente: ['ler'] })).toBe(false);
  });

  it('dá produto e venda aos mesmos papéis que têm as clientes', () => {
    for (const papel of ['diretora', 'administrador', 'consultora']) {
      const temClientes = papelTemPermissao(papel, { cliente: ['ler', 'criar', 'editar'] });
      expect(papelTemPermissao(papel, { produto: ['ler', 'criar', 'editar'] })).toBe(temClientes);
      expect(papelTemPermissao(papel, { venda: ['ler', 'criar', 'editar'] })).toBe(temClientes);
    }
    expect(papelTemPermissao('consultora', { venda: ['ler'] })).toBe(false);
  });

  it('só a diretora cuida dos pedidos de titulares; administradora e consultora não', () => {
    expect(papelTemPermissao('diretora', { titular: ['ler', 'registrar'] })).toBe(true);
    for (const papel of ['administrador', 'consultora']) {
      expect(papelTemPermissao(papel, { titular: ['ler'] })).toBe(false);
      expect(papelTemPermissao(papel, { titular: ['registrar'] })).toBe(false);
    }
  });

  it('não concede à consultora acesso aos dados da equipe', () => {
    expect(papelTemPermissao('consultora', { consultora: ['ler'] })).toBe(false);
    expect(papelTemPermissao('consultora', { potencial: ['ler'] })).toBe(false);
    expect(papelTemPermissao('consultora', { equipe: ['ler'] })).toBe(false);
    expect(papelTemPermissao('consultora', { auditoria: ['ler'] })).toBe(false);
  });

  it('diretora e administradora alteram a unidade e o papel das pessoas; a consultora não', () => {
    for (const papel of ['diretora', 'administrador']) {
      expect(papelTemPermissao(papel, { organization: ['update'] })).toBe(true);
      expect(papelTemPermissao(papel, { member: ['update', 'delete'] })).toBe(true);
    }
    expect(papelTemPermissao('consultora', { organization: ['update'] })).toBe(false);
    expect(papelTemPermissao('consultora', { member: ['update'] })).toBe(false);
  });

  it('administradora não exclui a unidade (e a rota de exclusão é desligada para todos)', () => {
    expect(papelTemPermissao('administrador', { organization: ['delete'] })).toBe(false);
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
