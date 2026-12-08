import { describe, expect, it } from 'vitest';
import {
  atualizarCursoSchema,
  CATEGORIAS_DE_CURSO,
  criarCursoSchema,
  CURSOS_OFICIAIS,
  listarCursosQuerySchema,
  listarRegistrosDoCursoQuerySchema,
  registrarCursoSchema,
} from './cursos.js';

describe('CURSOS_OFICIAIS', () => {
  it('são os 7 do PDF, com títulos distintos e categoria conhecida', () => {
    expect(CURSOS_OFICIAIS).toHaveLength(7);
    expect(new Set(CURSOS_OFICIAIS.map((curso) => curso.titulo.toLowerCase())).size).toBe(7);
    for (const curso of CURSOS_OFICIAIS) {
      expect(criarCursoSchema.parse(curso)).toEqual(curso);
    }
  });

  it('seguem as categorias confirmadas pela diretora (Produtos com dois cursos)', () => {
    const porCategoria = Object.fromEntries(
      CATEGORIAS_DE_CURSO.map((categoria) => [
        categoria,
        CURSOS_OFICIAIS.filter((curso) => curso.categoria === categoria).length,
      ]),
    );
    expect(porCategoria).toEqual({ negocio: 1, produtos: 2, carreira: 1, digital: 1, lideranca: 1, inicio: 1 });
  });
});

describe('criarCursoSchema e atualizarCursoSchema', () => {
  it('normaliza o título e recusa categoria desconhecida, campo a mais e edição vazia', () => {
    expect(criarCursoSchema.parse({ titulo: '  Atendimento pelo celular ', categoria: 'digital' })).toEqual({
      titulo: 'Atendimento pelo celular',
      categoria: 'digital',
    });
    expect(criarCursoSchema.safeParse({ titulo: 'Curso', categoria: 'outra' }).success).toBe(false);
    expect(criarCursoSchema.safeParse({ titulo: 'C', categoria: 'digital' }).success).toBe(false);
    expect(criarCursoSchema.safeParse({ titulo: 'Curso', categoria: 'digital', unidadeId: 'x' }).success).toBe(false);
    expect(atualizarCursoSchema.parse({ categoria: 'carreira' })).toEqual({ categoria: 'carreira' });
    expect(atualizarCursoSchema.safeParse({}).success).toBe(false);
  });

  it('lista os ativos por padrão', () => {
    expect(listarCursosQuerySchema.parse({})).toEqual({ situacao: 'ativos' });
    expect(listarCursosQuerySchema.safeParse({ categoria: 'outra' }).success).toBe(false);
  });
});

describe('registrarCursoSchema', () => {
  it('aceita os três status; observação vazia vira null', () => {
    expect(registrarCursoSchema.parse({ status: 'sem_registro' })).toEqual({ status: 'sem_registro' });
    expect(registrarCursoSchema.parse({ status: 'nao_realizado', observacoes: '  ' })).toEqual({
      status: 'nao_realizado',
      observacoes: null,
    });
    expect(registrarCursoSchema.parse({ status: 'concluido', concluidoEm: '2026-12-01' })).toEqual({
      status: 'concluido',
      concluidoEm: '2026-12-01',
    });
    expect(registrarCursoSchema.safeParse({ status: 'em_andamento' }).success).toBe(false);
  });

  it('só o concluído tem data, e a data precisa ser válida', () => {
    expect(registrarCursoSchema.safeParse({ status: 'nao_realizado', concluidoEm: '2026-12-01' }).success).toBe(false);
    expect(registrarCursoSchema.safeParse({ status: 'concluido', concluidoEm: '2026-02-30' }).success).toBe(false);
  });
});

describe('listarRegistrosDoCursoQuerySchema', () => {
  it('exige de 1 a 100 IDs de consultoras', () => {
    const id = crypto.randomUUID();
    expect(listarRegistrosDoCursoQuerySchema.parse({ consultoraIds: id })).toEqual({ consultoraIds: [id] });
    expect(listarRegistrosDoCursoQuerySchema.safeParse({}).success).toBe(false);
    expect(listarRegistrosDoCursoQuerySchema.safeParse({ consultoraIds: 'x' }).success).toBe(false);
    const muitos = Array.from({ length: 101 }, () => crypto.randomUUID()).join(',');
    expect(listarRegistrosDoCursoQuerySchema.safeParse({ consultoraIds: muitos }).success).toBe(false);
  });
});
