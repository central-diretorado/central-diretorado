/**
 * Formulário da ficha da cliente: caixas de várias opções viram listas, o checkbox de maioridade ("on") vira `true`
 * antes da validação e a confirmação só vai no cadastro. O consentimento tem a ação definida pela situação atual.
 */
import {
  atualizarClienteSchema,
  criarClienteSchema,
  registrarConsentimentoDeOfertasSchema,
  type ConsentimentoDeOfertas,
} from '@central/contratos';
import { describe, expect, it } from 'vitest';
import { dadosDoFormularioDeCliente, dadosDoRegistroDeConsentimento, situacaoDoConsentimento } from './clientes';

function formulario(pares: [string, string][]): FormData {
  const dados = new FormData();
  for (const [nome, valor] of pares) dados.append(nome, valor);
  return dados;
}

describe('dadosDoFormularioDeCliente', () => {
  it('no cadastro, junta as caixas marcadas e converte a confirmação de idade', () => {
    const dados = dadosDoFormularioDeCliente(
      formulario([
        ['nome', 'Cliente Exemplo'],
        ['tipoDePele', 'mista'],
        ['necessidades', 'hidratacao'],
        ['necessidades', 'area_dos_olhos'],
        ['interesses', 'maquiagem'],
        ['canalPreferido', ''],
        ['maioridadeConfirmada', 'on'],
      ]),
      false,
    );
    expect(dados).toMatchObject({
      necessidades: ['hidratacao', 'area_dos_olhos'],
      interesses: ['maquiagem'],
      maioridadeConfirmada: true,
    });
    expect(criarClienteSchema.parse(dados)).toMatchObject({ tipoDePele: 'mista', canalPreferido: null });
  });

  it('no cadastro, sem a confirmação, o contrato recusa com o erro no campo', () => {
    const dados = dadosDoFormularioDeCliente(formulario([['nome', 'Cliente Exemplo']]), false);
    expect(dados.maioridadeConfirmada).toBe(false);
    const validacao = criarClienteSchema.safeParse(dados);
    expect(validacao.error?.issues.map((problema) => problema.path[0])).toContain('maioridadeConfirmada');
  });

  it('na edição, nenhuma caixa marcada apaga as opções e a confirmação não vai no corpo', () => {
    const dados = dadosDoFormularioDeCliente(
      formulario([
        ['nome', 'Cliente Exemplo'],
        ['maioridadeConfirmada', 'on'],
      ]),
      true,
    );
    expect(dados).not.toHaveProperty('maioridadeConfirmada');
    expect(atualizarClienteSchema.parse(dados)).toMatchObject({ necessidades: [], interesses: [] });
  });
});

describe('consentimento de ofertas', () => {
  it('a ação vem da situação atual; data e canal vêm do formulário', () => {
    const corpo = dadosDoRegistroDeConsentimento(
      formulario([
        ['data', '2026-12-09'],
        ['canal', 'whatsapp'],
        ['consente', 'false'],
      ]),
      true,
    );
    expect(corpo).toEqual({ consente: true, data: '2026-12-09', canal: 'whatsapp' });
    expect(registrarConsentimentoDeOfertasSchema.safeParse(corpo).success).toBe(true);
  });

  it('descreve a situação: sem registro, aceita ou revogado', () => {
    const registro: ConsentimentoDeOfertas = {
      id: '0190a7c4-0000-7000-8000-000000000001',
      consente: true,
      data: '2026-12-09',
      canal: 'whatsapp',
      texto: 'Aceito receber ofertas.',
      registradoEm: '2026-12-09T15:00:00.000Z',
      registradoPor: '0190a7c4-0000-7000-8000-000000000002',
      registradoPorNome: 'Diretora Exemplo',
    };
    expect(situacaoDoConsentimento({ consentimentoDeOfertas: null })).toBe('Não aceita (sem registro)');
    expect(situacaoDoConsentimento({ consentimentoDeOfertas: registro })).toBe('Aceita desde 09/12/2026 (WhatsApp)');
    expect(
      situacaoDoConsentimento({
        consentimentoDeOfertas: { ...registro, consente: false, texto: null, canal: 'ligacao' },
      }),
    ).toBe('Não aceita: pediu para parar em 09/12/2026 (Ligação)');
  });
});
