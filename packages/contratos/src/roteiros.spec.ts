import { describe, expect, it } from 'vitest';
import {
  aplicarRoteiroSchema,
  cancelarAplicacaoSchema,
  criarRoteiroSchema,
  etapaDoRoteiroSchema,
  listarAplicacoesQuerySchema,
  MAXIMO_DE_DIAS_DO_PRAZO,
  porcentagemConcluida,
} from './roteiros.js';

describe('roteiro', () => {
  it('normaliza o nome e a descrição vazia', () => {
    expect(criarRoteiroSchema.parse({ nome: '  Nova consultora  ', descricao: '  ' })).toEqual({
      nome: 'Nova consultora',
      descricao: null,
    });
    expect(criarRoteiroSchema.safeParse({ nome: 'N' }).success).toBe(false);
  });
});

describe('etapa do roteiro', () => {
  it('aceita quem faz e o prazo de 0 ("hoje") até um ano', () => {
    expect(etapaDoRoteiroSchema.parse({ titulo: ' Boas-vindas ', quemFaz: 'diretora', prazoEmDias: 0 })).toEqual({
      titulo: 'Boas-vindas',
      quemFaz: 'diretora',
      prazoEmDias: 0,
    });
    expect(
      etapaDoRoteiroSchema.safeParse({ titulo: 'Etapa', quemFaz: 'as_duas', prazoEmDias: MAXIMO_DE_DIAS_DO_PRAZO })
        .success,
    ).toBe(true);
  });

  it('recusa prazo negativo, fracionado ou além de um ano, e quem faz desconhecido', () => {
    const etapa = { titulo: 'Etapa', quemFaz: 'consultora', prazoEmDias: 1 };
    expect(etapaDoRoteiroSchema.safeParse({ ...etapa, prazoEmDias: -1 }).success).toBe(false);
    expect(etapaDoRoteiroSchema.safeParse({ ...etapa, prazoEmDias: 1.5 }).success).toBe(false);
    expect(etapaDoRoteiroSchema.safeParse({ ...etapa, prazoEmDias: MAXIMO_DE_DIAS_DO_PRAZO + 1 }).success).toBe(false);
    expect(etapaDoRoteiroSchema.safeParse({ ...etapa, quemFaz: 'iniciadora' }).success).toBe(false);
    expect(etapaDoRoteiroSchema.safeParse({ ...etapa, id: crypto.randomUUID() }).success).toBe(false);
  });
});

describe('aplicar o roteiro', () => {
  it('pede a pessoa explícita, ou null para a unidade', () => {
    const id = crypto.randomUUID();
    expect(aplicarRoteiroSchema.parse({ vinculo: { tipo: 'consultora', id } })).toEqual({
      vinculo: { tipo: 'consultora', id },
    });
    expect(aplicarRoteiroSchema.parse({ vinculo: null, inicio: '2026-12-26' })).toEqual({
      vinculo: null,
      inicio: '2026-12-26',
    });
    expect(aplicarRoteiroSchema.safeParse({}).success).toBe(false);
    expect(aplicarRoteiroSchema.safeParse({ vinculo: null, inicio: '26/12/2026' }).success).toBe(false);
  });

  it('cancela só com um motivo da lista', () => {
    expect(cancelarAplicacaoSchema.parse({ motivo: 'aplicado_por_engano' })).toEqual({ motivo: 'aplicado_por_engano' });
    expect(cancelarAplicacaoSchema.safeParse({ motivo: 'outro' }).success).toBe(false);
    expect(cancelarAplicacaoSchema.safeParse({}).success).toBe(false);
  });
});

describe('lista de aplicações', () => {
  it('mostra as ativas por padrão e filtra pela pessoa ou pela unidade', () => {
    const id = crypto.randomUUID();
    expect(listarAplicacoesQuerySchema.parse({})).toEqual({ estado: 'ativa' });
    expect(listarAplicacoesQuerySchema.safeParse({ vinculoTipo: 'consultora', vinculoId: id }).success).toBe(true);
    expect(listarAplicacoesQuerySchema.safeParse({ vinculoTipo: 'unidade' }).success).toBe(true);
    expect(listarAplicacoesQuerySchema.safeParse({ vinculoTipo: 'consultora' }).success).toBe(false);
    expect(listarAplicacoesQuerySchema.safeParse({ vinculoId: id }).success).toBe(false);
    expect(listarAplicacoesQuerySchema.safeParse({ vinculoTipo: 'unidade', vinculoId: id }).success).toBe(false);
  });
});

describe('porcentagemConcluida', () => {
  it('arredonda para baixo e dá 0 sem etapas', () => {
    expect(porcentagemConcluida({ total: 5, concluidas: 3 })).toBe(60);
    expect(porcentagemConcluida({ total: 3, concluidas: 2 })).toBe(66);
    expect(porcentagemConcluida({ total: 0, concluidas: 0 })).toBe(0);
  });
});
