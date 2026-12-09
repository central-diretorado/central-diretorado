import type { EtapaDoPlano } from '@central/contratos';
import { describe, expect, it } from 'vitest';
import { prazoVencido, registroComHoje, situacaoDaEtapa, textoDoProgresso } from './trilhas';

const etapa = (assistidoEm: string | null, executadoEm: string | null): EtapaDoPlano => ({
  id: '0190a7c4-0000-7000-8000-000000000001',
  tema: 'Dia 1',
  conteudo: null,
  tarefa: null,
  link: null,
  assistidoEm,
  executadoEm,
  observacoes: null,
});

describe('situacaoDaEtapa', () => {
  it('executou vale mais que assistiu', () => {
    expect(situacaoDaEtapa(etapa(null, null))).toBe('pendente');
    expect(situacaoDaEtapa(etapa('2026-12-01', null))).toBe('assistida');
    expect(situacaoDaEtapa(etapa('2026-12-01', '2026-12-02'))).toBe('executada');
    expect(situacaoDaEtapa(etapa(null, '2026-12-02'))).toBe('executada');
  });
});

describe('textoDoProgresso', () => {
  it('conta executadas e assistidas, no singular e no plural', () => {
    expect(textoDoProgresso({ etapas: [] })).toBe('Sem etapas');
    expect(textoDoProgresso({ etapas: [etapa('2026-12-01', null)] })).toBe('0 de 1 etapa executada · 1 assistida');
    expect(
      textoDoProgresso({ etapas: [etapa('2026-12-01', '2026-12-02'), etapa('2026-12-03', null), etapa(null, null)] }),
    ).toBe('1 de 3 etapas executadas · 2 assistidas');
  });
});

describe('prazoVencido', () => {
  it('só quando o prazo passou e falta executar alguma etapa', () => {
    const pendente = [etapa(null, null)];
    expect(prazoVencido({ prazo: null, etapas: pendente }, '2026-12-08')).toBe(false);
    expect(prazoVencido({ prazo: '2026-12-08', etapas: pendente }, '2026-12-08')).toBe(false);
    expect(prazoVencido({ prazo: '2026-12-07', etapas: pendente }, '2026-12-08')).toBe(true);
    expect(prazoVencido({ prazo: '2026-12-07', etapas: [etapa(null, '2026-12-06')] }, '2026-12-08')).toBe(false);
  });
});

describe('registroComHoje', () => {
  it('marca hoje no campo pedido e repete o resto', () => {
    const atual = { ...etapa('2026-12-01', null), observacoes: 'Gostou' };
    expect(registroComHoje(atual, 'executadoEm', '2026-12-08')).toEqual({
      assistidoEm: '2026-12-01',
      executadoEm: '2026-12-08',
      observacoes: 'Gostou',
    });
    expect(registroComHoje(etapa(null, null), 'assistidoEm', '2026-12-08')).toEqual({
      assistidoEm: '2026-12-08',
      executadoEm: null,
      observacoes: null,
    });
  });
});
