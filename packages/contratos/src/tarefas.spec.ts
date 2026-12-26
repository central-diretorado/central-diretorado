import { describe, expect, it } from 'vitest';
import { atualizarTarefaSchema, concluirTarefaSchema, criarTarefaSchema, listarTarefasQuerySchema } from './tarefas.js';

describe('criarTarefaSchema', () => {
  it('normaliza e começa pendente, com prioridade média', () => {
    expect(
      criarTarefaSchema.parse({ titulo: '  Conferir produção oficial ', descricao: '  ', prazo: '2026-12-05' }),
    ).toEqual({
      titulo: 'Conferir produção oficial',
      descricao: null,
      prazo: '2026-12-05',
      prioridade: 'media',
      estado: 'pendente',
    });
  });

  it('não cria tarefa já concluída ou cancelada, nem com resultado', () => {
    expect(criarTarefaSchema.safeParse({ titulo: 'Tarefa', estado: 'concluida' }).success).toBe(false);
    expect(criarTarefaSchema.safeParse({ titulo: 'Tarefa', estado: 'cancelada' }).success).toBe(false);
    expect(criarTarefaSchema.safeParse({ titulo: 'Tarefa', resultado: 'feito' }).success).toBe(false);
  });

  it('vínculo precisa de tipo conhecido e ID válido', () => {
    const id = crypto.randomUUID();
    expect(criarTarefaSchema.parse({ titulo: 'Tarefa', vinculo: { tipo: 'consultora', id } }).vinculo).toEqual({
      tipo: 'consultora',
      id,
    });
    expect(criarTarefaSchema.safeParse({ titulo: 'Tarefa', vinculo: { tipo: 'cliente', id } }).success).toBe(false);
    expect(criarTarefaSchema.safeParse({ titulo: 'Tarefa', vinculo: { tipo: 'potencial', id: 'x' } }).success).toBe(
      false,
    );
  });

  it('a responsável é a pessoa com acesso ou a consultora, nunca as duas; o acompanhante é à parte', () => {
    const pessoa = crypto.randomUUID();
    const consultora = crypto.randomUUID();
    expect(
      criarTarefaSchema.parse({ titulo: 'Tarefa', responsavelConsultoraId: consultora, acompanhanteId: pessoa }),
    ).toMatchObject({ responsavelConsultoraId: consultora, acompanhanteId: pessoa });
    expect(
      criarTarefaSchema.safeParse({ titulo: 'Tarefa', responsavelId: pessoa, responsavelConsultoraId: consultora })
        .success,
    ).toBe(false);
    expect(
      criarTarefaSchema.safeParse({ titulo: 'Tarefa', responsavelId: null, responsavelConsultoraId: consultora })
        .success,
    ).toBe(true);
    expect(
      atualizarTarefaSchema.safeParse({ responsavelId: pessoa, responsavelConsultoraId: consultora }).success,
    ).toBe(false);
  });

  it('não aceita a tarefa já ligada a um roteiro pelo corpo', () => {
    expect(criarTarefaSchema.safeParse({ titulo: 'Tarefa', aplicacaoDeRoteiroId: crypto.randomUUID() }).success).toBe(
      false,
    );
  });
});

describe('atualizarTarefaSchema', () => {
  it('cancela pelo PATCH, mas conclui só pela rota própria', () => {
    expect(atualizarTarefaSchema.parse({ estado: 'cancelada' })).toEqual({ estado: 'cancelada' });
    expect(atualizarTarefaSchema.safeParse({ estado: 'concluida' }).success).toBe(false);
    expect(atualizarTarefaSchema.safeParse({}).success).toBe(false);
  });
});

describe('concluirTarefaSchema', () => {
  it('aceita só resultado e data', () => {
    expect(concluirTarefaSchema.parse({ resultado: ' Feito ', concluidaEm: '2026-12-02' })).toEqual({
      resultado: 'Feito',
      concluidaEm: '2026-12-02',
    });
    expect(concluirTarefaSchema.safeParse({ estado: 'pendente' }).success).toBe(false);
  });
});

describe('listarTarefasQuerySchema', () => {
  it('ordena por prazo, prioridade ou título', () => {
    expect(listarTarefasQuerySchema.parse({ ordenarPor: 'prioridade', sentido: 'decrescente' })).toMatchObject({
      ordenarPor: 'prioridade',
      sentido: 'decrescente',
    });
    expect(listarTarefasQuerySchema.safeParse({ ordenarPor: 'responsavelId' }).success).toBe(false);
  });

  it('padrão: abertas; vínculo só com tipo e ID juntos', () => {
    expect(listarTarefasQuerySchema.parse({})).toMatchObject({ estado: 'abertas', pagina: 1 });
    expect(listarTarefasQuerySchema.parse({ vencidas: 'true', responsavel: 'eu' })).toMatchObject({
      vencidas: true,
      responsavel: 'eu',
    });
    expect(listarTarefasQuerySchema.safeParse({ vinculoTipo: 'consultora' }).success).toBe(false);
    expect(
      listarTarefasQuerySchema.safeParse({ vinculoTipo: 'consultora', vinculoId: crypto.randomUUID() }).success,
    ).toBe(true);
  });
});
