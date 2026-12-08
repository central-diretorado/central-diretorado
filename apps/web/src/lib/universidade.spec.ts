import { CURSOS_OFICIAIS, type Curso, type RegistroDeCurso } from '@central/contratos';
import { describe, expect, it } from 'vitest';
import {
  filtrarCatalogo,
  lerFiltroDeStatus,
  lerFiltrosDoCatalogo,
  oficiaisQueFaltam,
  progressoDaConsultora,
  registrosPor,
  statusDe,
} from './universidade';

function curso(dados: Partial<Curso>): Curso {
  return {
    id: crypto.randomUUID(),
    titulo: 'Curso',
    categoria: 'digital',
    arquivadoEm: null,
    concluidos: 0,
    naoRealizados: 0,
    criadoEm: '2026-12-01T12:00:00.000Z',
    atualizadoEm: '2026-12-01T12:00:00.000Z',
    ...dados,
  };
}

function registro(dados: Partial<RegistroDeCurso>): RegistroDeCurso {
  return {
    id: crypto.randomUUID(),
    cursoId: crypto.randomUUID(),
    consultoraId: crypto.randomUUID(),
    status: 'sem_registro',
    concluidoEm: null,
    observacoes: null,
    atualizadoEm: '2026-12-01T12:00:00.000Z',
    ...dados,
  };
}

describe('filtros do catálogo', () => {
  it('aceita categoria e situação conhecidas; o resto vira o padrão', () => {
    expect(lerFiltrosDoCatalogo({ categoria: 'produtos', situacao: 'arquivados' })).toEqual({
      categoria: 'produtos',
      situacao: 'arquivados',
    });
    expect(lerFiltrosDoCatalogo({ categoria: 'outra', situacao: 'ativas' })).toEqual({
      categoria: '',
      situacao: 'ativos',
    });
    expect(lerFiltroDeStatus('concluido')).toBe('concluido');
    expect(lerFiltroDeStatus('concluida')).toBe('');
  });

  it('filtra por categoria e por arquivamento', () => {
    const digital = curso({ titulo: 'Digital' });
    const carreira = curso({ titulo: 'Carreira', categoria: 'carreira' });
    const arquivado = curso({ titulo: 'Arquivado', arquivadoEm: '2026-12-02T12:00:00.000Z' });
    const todos = [digital, carreira, arquivado];
    expect(filtrarCatalogo(todos, { categoria: '', situacao: 'ativos' })).toEqual([digital, carreira]);
    expect(filtrarCatalogo(todos, { categoria: '', situacao: 'arquivados' })).toEqual([arquivado]);
    expect(filtrarCatalogo(todos, { categoria: 'digital', situacao: 'todos' })).toEqual([digital, arquivado]);
  });
});

describe('oficiaisQueFaltam', () => {
  it('conta os 7 num catálogo vazio e ignora maiúsculas e arquivamento, como a API', () => {
    expect(oficiaisQueFaltam([])).toBe(7);
    const presentes = [
      curso({ titulo: CURSOS_OFICIAIS[0]!.titulo.toUpperCase() }),
      curso({ titulo: CURSOS_OFICIAIS[1]!.titulo, arquivadoEm: '2026-12-02T12:00:00.000Z' }),
      curso({ titulo: 'Curso novo da unidade' }),
    ];
    expect(oficiaisQueFaltam(presentes)).toBe(5);
    expect(oficiaisQueFaltam(CURSOS_OFICIAIS.map((oficial) => curso(oficial)))).toBe(0);
  });
});

describe('progresso da consultora', () => {
  it('sem registro é o padrão; conta só os concluídos entre os cursos ativos', () => {
    const [a, b, c] = [curso({ titulo: 'A' }), curso({ titulo: 'B' }), curso({ titulo: 'C' })];
    const registros = [
      registro({ cursoId: a.id, status: 'concluido', concluidoEm: '2026-12-01' }),
      registro({ cursoId: b.id, status: 'nao_realizado' }),
      // Curso arquivado (fora da lista de ativos) não conta.
      registro({ cursoId: crypto.randomUUID(), status: 'concluido', concluidoEm: '2026-11-01' }),
    ];
    expect(progressoDaConsultora([a, b, c], registros)).toEqual({ concluidos: 1, total: 3 });
    const porCurso = registrosPor(registros, 'cursoId');
    expect([a, b, c].map((item) => statusDe(porCurso.get(item.id)))).toEqual([
      'concluido',
      'nao_realizado',
      'sem_registro',
    ]);
    expect(progressoDaConsultora([], [])).toEqual({ concluidos: 0, total: 0 });
  });
});
