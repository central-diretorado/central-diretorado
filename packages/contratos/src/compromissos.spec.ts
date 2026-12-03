import { describe, expect, it } from 'vitest';
import { atualizarCompromissoSchema, criarCompromissoSchema, listarCompromissosQuerySchema } from './compromissos.js';

const basico = { titulo: 'Entrevista com a Bruna', tipo: 'entrevista_de_inicio', data: '2026-12-10' };

/** Campo de cada problema encontrado (para conferir onde a tela mostra o erro). */
function camposComErro(resultado: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) {
  return resultado.error?.issues.map((problema) => String(problema.path[0])) ?? [];
}

describe('criarCompromissoSchema', () => {
  it('normaliza textos e aceita compromisso sem horário', () => {
    expect(criarCompromissoSchema.parse({ ...basico, titulo: '  Entrevista  ', local: '  ', descricao: '' })).toEqual({
      titulo: 'Entrevista',
      tipo: 'entrevista_de_inicio',
      data: '2026-12-10',
      local: null,
      descricao: null,
    });
  });

  it('horário em HH:MM; término só com início e depois dele', () => {
    expect(criarCompromissoSchema.parse({ ...basico, horaInicio: '14:00', horaFim: '15:30' })).toMatchObject({
      horaInicio: '14:00',
      horaFim: '15:30',
    });
    expect(criarCompromissoSchema.parse({ ...basico, horaInicio: '09:00' })).toMatchObject({ horaInicio: '09:00' });
    for (const hora of ['9:00', '14:00:00', '24:00', '14:60', '2 da tarde']) {
      expect(criarCompromissoSchema.safeParse({ ...basico, horaInicio: hora }).success, hora).toBe(false);
    }
    expect(camposComErro(criarCompromissoSchema.safeParse({ ...basico, horaFim: '15:00' }))).toEqual(['horaInicio']);
    expect(
      camposComErro(criarCompromissoSchema.safeParse({ ...basico, horaInicio: '15:00', horaFim: '15:00' })),
    ).toEqual(['horaFim']);
    expect(
      camposComErro(criarCompromissoSchema.safeParse({ ...basico, horaInicio: '15:00', horaFim: '09:00' })),
    ).toEqual(['horaFim']);
  });

  it('exige título, tipo do PDF e data válida; não aceita estado nem campos desconhecidos', () => {
    expect(criarCompromissoSchema.safeParse({ ...basico, tipo: 'festa' }).error?.issues[0]?.message).toBe(
      'Tipo inválido.',
    );
    expect(criarCompromissoSchema.safeParse({ ...basico, tipo: undefined }).error?.issues[0]?.message).toBe(
      'Escolha o tipo.',
    );
    expect(criarCompromissoSchema.safeParse({ ...basico, data: '10/12/2026' }).success).toBe(false);
    expect(criarCompromissoSchema.safeParse({ ...basico, data: '2026-02-30' }).success).toBe(false);
    expect(criarCompromissoSchema.safeParse({ ...basico, titulo: 'x' }).success).toBe(false);
    expect(criarCompromissoSchema.safeParse({ ...basico, estado: 'cancelado' }).success).toBe(false);
    expect(criarCompromissoSchema.safeParse({ ...basico, unidadeId: crypto.randomUUID() }).success).toBe(false);
    expect(criarCompromissoSchema.safeParse({ titulo: 'Sem tipo nem data' }).success).toBe(false);
  });

  it('data entre 2000 e 2099: pega o ano digitado errado', () => {
    expect(criarCompromissoSchema.safeParse({ ...basico, data: '2000-01-01' }).success).toBe(true);
    expect(criarCompromissoSchema.safeParse({ ...basico, data: '2099-12-31' }).success).toBe(true);
    for (const data of ['0202-12-10', '1999-12-31', '2100-01-01', '0000-01-01']) {
      expect(criarCompromissoSchema.safeParse({ ...basico, data }).error?.issues[0]?.message, data).toBe(
        'Use uma data entre 2000 e 2099.',
      );
    }
  });
});

describe('atualizarCompromissoSchema', () => {
  it('cancela pelo PATCH e muda só o que veio', () => {
    expect(atualizarCompromissoSchema.parse({ estado: 'cancelado' })).toEqual({ estado: 'cancelado' });
    expect(atualizarCompromissoSchema.parse({ data: '2026-12-11' })).toEqual({ data: '2026-12-11' });
    expect(atualizarCompromissoSchema.safeParse({}).success).toBe(false);
  });

  it('início e término vão juntos, para o término nunca ficar antes do início guardado', () => {
    expect(atualizarCompromissoSchema.parse({ horaInicio: '10:00', horaFim: null })).toEqual({
      horaInicio: '10:00',
      horaFim: null,
    });
    expect(atualizarCompromissoSchema.parse({ horaInicio: null, horaFim: null })).toEqual({
      horaInicio: null,
      horaFim: null,
    });
    expect(camposComErro(atualizarCompromissoSchema.safeParse({ horaInicio: '10:00' }))).toEqual(['horaFim']);
    expect(camposComErro(atualizarCompromissoSchema.safeParse({ horaFim: '10:00' }))).toContain('horaFim');
    expect(camposComErro(atualizarCompromissoSchema.safeParse({ horaInicio: '10:00', horaFim: '09:00' }))).toEqual([
      'horaFim',
    ]);
  });
});

describe('listarCompromissosQuerySchema', () => {
  it('padrão: agendados, do mais cedo para o mais tarde', () => {
    expect(listarCompromissosQuerySchema.parse({})).toMatchObject({
      estado: 'agendado',
      ordem: 'crescente',
      pagina: 1,
    });
    expect(
      listarCompromissosQuerySchema.parse({ de: '2026-12-01', ate: '2026-12-31', responsavel: 'eu', tipo: 'retorno' }),
    ).toMatchObject({ de: '2026-12-01', ate: '2026-12-31', responsavel: 'eu', tipo: 'retorno' });
  });

  it('recusa período invertido, vínculo pela metade e página grande demais', () => {
    expect(listarCompromissosQuerySchema.safeParse({ de: '2026-12-31', ate: '2026-12-01' }).success).toBe(false);
    expect(listarCompromissosQuerySchema.safeParse({ de: '2026-12-01', ate: '2026-12-01' }).success).toBe(true);
    expect(listarCompromissosQuerySchema.safeParse({ vinculoTipo: 'consultora' }).success).toBe(false);
    expect(listarCompromissosQuerySchema.safeParse({ tamanhoPagina: '101' }).success).toBe(false);
    expect(listarCompromissosQuerySchema.safeParse({ estado: 'perdido' }).success).toBe(false);
    expect(listarCompromissosQuerySchema.safeParse({ de: '0000-12-31' }).success).toBe(false);
    expect(listarCompromissosQuerySchema.safeParse({ ate: '2100-01-01' }).success).toBe(false);
  });
});
