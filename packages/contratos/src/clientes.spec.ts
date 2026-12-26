import { describe, expect, it } from 'vitest';
import {
  NECESSIDADES_DA_PELE,
  ROTULOS_DAS_NECESSIDADES_DA_PELE,
  ROTULOS_DOS_PRODUTOS_DE_INTERESSE,
  ROTULOS_DOS_TIPOS_DE_PELE,
  aceitaOfertas,
  atualizarClienteSchema,
  criarClienteSchema,
  listarClientesQuerySchema,
  registrarConsentimentoDeOfertasSchema,
  salvarConfiguracaoDeClientesSchema,
  textoDoConsentimentoDeOfertas,
} from './clientes.js';

const basico = { nome: 'Cliente Exemplo', maioridadeConfirmada: true };

/** Campo de cada problema encontrado (para conferir onde a tela mostra o erro). */
function camposComErro(resultado: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) {
  return resultado.error?.issues.map((problema) => String(problema.path[0])) ?? [];
}

describe('criarClienteSchema', () => {
  it('normaliza contatos e opções vazias', () => {
    expect(
      criarClienteSchema.parse({
        ...basico,
        nome: '  Cliente Exemplo  ',
        telefone: '(11) 98888-7777',
        email: 'Cliente@Exemplo.COM',
        tipoDePele: '',
        canalPreferido: '',
      }),
    ).toEqual({
      nome: 'Cliente Exemplo',
      telefone: '11988887777',
      email: 'cliente@exemplo.com',
      tipoDePele: null,
      canalPreferido: null,
      maioridadeConfirmada: true,
    });
  });

  it('guarda as opções sem repetição e na ordem da lista', () => {
    expect(
      criarClienteSchema.parse({
        ...basico,
        tipoDePele: 'mista',
        necessidades: ['manchas', 'hidratacao', 'manchas'],
        interesses: ['maquiagem', 'cuidados_com_a_pele'],
        canalPreferido: 'whatsapp',
      }),
    ).toMatchObject({
      tipoDePele: 'mista',
      necessidades: ['hidratacao', 'manchas'],
      interesses: ['cuidados_com_a_pele', 'maquiagem'],
      canalPreferido: 'whatsapp',
    });
  });

  it('exige a confirmação de 18 anos ou mais', () => {
    expect(camposComErro(criarClienteSchema.safeParse({ nome: 'Cliente Exemplo' }))).toEqual(['maioridadeConfirmada']);
    expect(camposComErro(criarClienteSchema.safeParse({ ...basico, maioridadeConfirmada: false }))).toEqual([
      'maioridadeConfirmada',
    ]);
    expect(camposComErro(criarClienteSchema.safeParse({ ...basico, maioridadeConfirmada: 'on' }))).toEqual([
      'maioridadeConfirmada',
    ]);
  });

  it('recusa opção fora das listas, campo desconhecido e texto livre', () => {
    expect(camposComErro(criarClienteSchema.safeParse({ ...basico, tipoDePele: 'sensivel' }))).toEqual(['tipoDePele']);
    expect(camposComErro(criarClienteSchema.safeParse({ ...basico, necessidades: ['acne'] }))).toEqual([
      'necessidades',
    ]);
    expect(camposComErro(criarClienteSchema.safeParse({ ...basico, interesses: ['remedios'] }))).toEqual([
      'interesses',
    ]);
    expect(camposComErro(criarClienteSchema.safeParse({ ...basico, canalPreferido: 'carta' }))).toEqual([
      'canalPreferido',
    ]);
    // A ficha não tem campo de texto livre (LGPD, D5), nem o consentimento entra pelo cadastro.
    for (const campo of ['observacoes', 'consentimentoDeOfertas', 'maioridadeConfirmadaPor']) {
      expect(criarClienteSchema.safeParse({ ...basico, [campo]: 'x' }).success, campo).toBe(false);
    }
    expect(camposComErro(criarClienteSchema.safeParse({ ...basico, nome: 'A' }))).toEqual(['nome']);
    expect(camposComErro(criarClienteSchema.safeParse({ ...basico, telefone: '1234' }))).toEqual(['telefone']);
  });

  it('nenhuma opção soa como condição de saúde (LGPD, D5)', () => {
    const rotulos = [
      ...Object.values(ROTULOS_DOS_TIPOS_DE_PELE),
      ...Object.values(ROTULOS_DAS_NECESSIDADES_DA_PELE),
      ...Object.values(ROTULOS_DOS_PRODUTOS_DE_INTERESSE),
    ].map((rotulo) => rotulo.toLowerCase());
    const termosDeSaude = [
      'alergi',
      'acne',
      'rosácea',
      'dermatite',
      'melasma',
      'sensível',
      'gesta',
      'amamenta',
      'medica',
      'tratamento',
    ];
    for (const termo of termosDeSaude) {
      expect(
        rotulos.filter((rotulo) => rotulo.includes(termo)),
        termo,
      ).toEqual([]);
    }
    expect(NECESSIDADES_DA_PELE).toContain('area_dos_olhos');
  });
});

describe('atualizarClienteSchema', () => {
  it('edição parcial, sem a confirmação de idade', () => {
    expect(atualizarClienteSchema.parse({ necessidades: [] })).toEqual({ necessidades: [] });
    expect(atualizarClienteSchema.safeParse({}).success).toBe(false);
    expect(atualizarClienteSchema.safeParse({ maioridadeConfirmada: true }).success).toBe(false);
  });
});

describe('registrarConsentimentoDeOfertasSchema', () => {
  it('pede situação, data e canal; o texto nunca vem do corpo', () => {
    expect(
      registrarConsentimentoDeOfertasSchema.parse({ consente: true, data: '2026-12-09', canal: 'whatsapp' }),
    ).toEqual({ consente: true, data: '2026-12-09', canal: 'whatsapp' });
    expect(
      registrarConsentimentoDeOfertasSchema.safeParse({
        consente: true,
        data: '2026-12-09',
        canal: 'whatsapp',
        texto: 'Aceito tudo',
      }).success,
    ).toBe(false);
    expect(camposComErro(registrarConsentimentoDeOfertasSchema.safeParse({ data: '2026-12-09' }))).toEqual([
      'consente',
      'canal',
    ]);
    expect(
      camposComErro(
        registrarConsentimentoDeOfertasSchema.safeParse({ consente: false, data: '0202-12-09', canal: 'email' }),
      ),
    ).toEqual(['data']);
  });
});

describe('configuração e texto do consentimento', () => {
  it('monta o texto com o nome configurado', () => {
    expect(textoDoConsentimentoDeOfertas('Consultora Exemplo')).toBe(
      'Aceito receber de Consultora Exemplo, minha consultora de beleza independente, ofertas, promoções e ' +
        'lançamentos por WhatsApp, ligação ou e-mail. Posso cancelar quando quiser, é só avisar.',
    );
  });

  it('o nome tem uma linha só', () => {
    expect(salvarConfiguracaoDeClientesSchema.parse({ nomeDaConsultora: '  Consultora Exemplo ' })).toEqual({
      nomeDaConsultora: 'Consultora Exemplo',
    });
    expect(salvarConfiguracaoDeClientesSchema.safeParse({ nomeDaConsultora: 'Consultora\nExemplo' }).success).toBe(
      false,
    );
    expect(salvarConfiguracaoDeClientesSchema.safeParse({ nomeDaConsultora: 'C' }).success).toBe(false);
  });

  it('sem registro, a cliente não aceita ofertas', () => {
    expect(aceitaOfertas({ consentimentoDeOfertas: null })).toBe(false);
  });
});

describe('listarClientesQuerySchema', () => {
  it('ordena pela coluna da tabela: o nome', () => {
    expect(listarClientesQuerySchema.parse({ ordenarPor: 'nome', sentido: 'decrescente' }).sentido).toBe('decrescente');
    expect(listarClientesQuerySchema.safeParse({ ordenarPor: 'criadoEm' }).success).toBe(false);
  });

  it('padrão: ativas, primeira página', () => {
    expect(listarClientesQuerySchema.parse({})).toMatchObject({ situacao: 'ativas', pagina: 1 });
    expect(listarClientesQuerySchema.safeParse({ situacao: 'excluidas' }).success).toBe(false);
  });
});
