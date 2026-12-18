/**
 * Exportação dos dados de uma titular: consulta pelos IDs, potencial de origem da consultora, nome, ordem das
 * seções, rótulos, valores legíveis, mudanças do histórico e o arquivo JSON.
 */
import type { AlteracaoExportada, ExportacaoDoServico, RegistroExportado } from '@central/contratos';
import { describe, expect, it } from 'vitest';
import {
  arquivoDaExportacao,
  camposDaDeclaracao,
  comContaDaConsultora,
  comPotencialDeOrigem,
  consultaDaPessoa,
  mudancasDaAlteracao,
  nomeDaTitular,
  nomeDoArquivo,
  pessoaDosParametros,
  rotuloDoAutor,
  rotuloDoCampo,
  secoesEmOrdem,
  valorLegivel,
} from './titulares';

const consultoraId = '0190a7c4-0000-7000-8000-000000000001';
const potencialId = '0190a7c4-0000-7000-8000-000000000002';

function registro(id: string, dados: RegistroExportado['dados'] = {}): RegistroExportado {
  return { id, dados: { id, ...dados }, historico: [] };
}

const equipe: ExportacaoDoServico = {
  servico: 'equipe',
  geradoEm: '2026-12-10T12:00:00.000Z',
  secoes: [
    { assunto: 'cadastro_de_consultora', registros: [registro(consultoraId, { nome: 'Consultora Exemplo' })] },
    { assunto: 'reativacao', registros: [] },
    { assunto: 'cadastro_de_potencial', registros: [registro(potencialId, { nome: 'Consultora Exemplo' })] },
    { assunto: 'contatos_de_potencial', registros: [] },
  ],
};

const desenvolvimento: ExportacaoDoServico = {
  servico: 'desenvolvimento',
  geradoEm: '2026-12-10T12:00:00.000Z',
  secoes: [
    { assunto: 'registros_de_curso', registros: [] },
    { assunto: 'planos_individuais', registros: [] },
  ],
};

describe('pessoaDosParametros', () => {
  it('lê os IDs preenchidos e ignora os vazios', () => {
    expect(pessoaDosParametros({ consultoraId, potencialId: '' })).toEqual({ consultoraId });
  });

  it('sem ID, com ID inválido ou repetido na URL: null', () => {
    expect(pessoaDosParametros({})).toBeNull();
    expect(pessoaDosParametros({ clienteId: 'abc' })).toBeNull();
    expect(pessoaDosParametros({ consultoraId: [consultoraId, consultoraId] })).toBeNull();
  });

  it('parâmetros que não são IDs da pessoa não passam adiante', () => {
    expect(pessoaDosParametros({ consultoraId, nome: 'Fulana' })).toEqual({ consultoraId });
  });
});

describe('consulta e potencial de origem', () => {
  it('a consulta leva só os IDs preenchidos', () => {
    expect(consultaDaPessoa({ consultoraId, potencialId })).toBe(
      `consultoraId=${consultoraId}&potencialId=${potencialId}`,
    );
  });

  it('a consultora que veio de um potencial leva o ID dele para a execução', () => {
    expect(comPotencialDeOrigem({ consultoraId }, equipe)).toEqual({ consultoraId, potencialId });
  });

  it('a conta ligada à consultora vai para a identidade; a escolhida na URL não é trocada', () => {
    const contaId = '0190a7c4-0000-7000-8000-000000000009';
    const comConta: ExportacaoDoServico = {
      ...equipe,
      secoes: [{ assunto: 'cadastro_de_consultora', registros: [registro(consultoraId, { usuarioId: contaId })] }],
    };
    expect(comContaDaConsultora({ consultoraId }, comConta)).toEqual({ consultoraId, contaId });
    const outra = '0190a7c4-0000-7000-8000-00000000000a';
    expect(comContaDaConsultora({ contaId: outra }, comConta)).toEqual({ contaId: outra });
    expect(comContaDaConsultora({ consultoraId }, equipe)).toEqual({ consultoraId });
  });

  it('com duas consultoras achadas, nenhuma conta é juntada', () => {
    const duas: ExportacaoDoServico = {
      ...equipe,
      secoes: [
        {
          assunto: 'cadastro_de_consultora',
          registros: [
            registro(consultoraId, { usuarioId: '0190a7c4-0000-7000-8000-00000000000b' }),
            registro(potencialId, { usuarioId: '0190a7c4-0000-7000-8000-00000000000c' }),
          ],
        },
      ],
    };
    expect(comContaDaConsultora({ consultoraId }, duas)).toEqual({ consultoraId });
  });

  it('o potencial pedido na URL não é trocado', () => {
    const outro = '0190a7c4-0000-7000-8000-000000000003';
    expect(comPotencialDeOrigem({ potencialId: outro }, equipe)).toEqual({ potencialId: outro });
  });
});

describe('nome e seções', () => {
  it('o nome vem do primeiro cadastro que tiver um', () => {
    expect(nomeDaTitular([equipe])).toBe('Consultora Exemplo');
    expect(nomeDaTitular([desenvolvimento])).toBeNull();
    const identidade: ExportacaoDoServico = {
      servico: 'identidade',
      geradoEm: '2026-12-10T12:00:00.000Z',
      secoes: [{ assunto: 'conta_de_acesso', registros: [registro(consultoraId, { nome: 'Pessoa da Conta' })] }],
    };
    expect(nomeDaTitular([desenvolvimento, identidade])).toBe('Pessoa da Conta');
    expect(nomeDaTitular([identidade, equipe])).toBe('Consultora Exemplo');
  });

  it('as seções seguem a ordem da declaração, juntando os serviços', () => {
    expect(secoesEmOrdem([desenvolvimento, equipe]).map((secao) => secao.assunto)).toEqual([
      'cadastro_de_consultora',
      'reativacao',
      'cadastro_de_potencial',
      'contatos_de_potencial',
      'registros_de_curso',
      'planos_individuais',
    ]);
  });
});

describe('rótulos e valores', () => {
  it('campo conhecido tem rótulo; desconhecido vira palavras', () => {
    expect(rotuloDoCampo('codigoMk')).toBe('Código Mary Kay');
    expect(rotuloDoCampo('motivoQualquer')).toBe('Motivo qualquer');
  });

  it('a declaração impressa deixa de fora os IDs e quem registrou, pelo ID ou pelo nome', () => {
    const campos = camposDaDeclaracao({
      id: consultoraId,
      nome: 'Consultora Exemplo',
      vinculoId: potencialId,
      registradoPor: consultoraId,
      registradoPorNome: 'Diretora Teste',
    }).map(([campo]) => campo);
    expect(campos).toEqual(['nome']);
  });

  it('quem alterou aparece pelo papel, nunca pelo nome', () => {
    expect(rotuloDoAutor('diretora')).toBe('Diretora');
    expect(rotuloDoAutor('administrador')).toBe('Administrador(a)');
    expect(rotuloDoAutor(null)).toBe('Não registrado');
  });

  it('valores legíveis: vazio, sim e não, dia, momento, listas e objetos', () => {
    expect(valorLegivel(null)).toBe('—');
    expect(valorLegivel(true)).toBe('Sim');
    expect(valorLegivel('2026-12-10')).toBe('10/12/2026');
    expect(valorLegivel('2026-12-10T15:30:00.000Z')).toBe('10/12/2026, 12:30');
    expect(valorLegivel(['oleosidade', 'manchas'])).toBe('oleosidade, manchas');
    expect(valorLegivel([])).toBe('—');
    expect(valorLegivel([{ tema: 'Dia 1' }])).toBe('[{"tema":"Dia 1"}]');
  });
});

describe('mudancasDaAlteracao', () => {
  const alteracao = (operacao: AlteracaoExportada['operacao']): AlteracaoExportada => ({
    operacao,
    ocorridoEm: '2026-12-10T12:00:00.000Z',
    autorPapel: 'diretora',
    dadosAnteriores: { id: consultoraId, nome: 'Antes', telefone: null, atualizadoEm: '2026-12-01T00:00:00.000Z' },
    dadosNovos: { id: consultoraId, nome: 'Depois', telefone: null, atualizadoEm: '2026-12-10T00:00:00.000Z' },
  });

  it('mostra só o que mudou, sem IDs nem a data de atualização', () => {
    expect(mudancasDaAlteracao(alteracao('UPDATE'))).toEqual([{ campo: 'Nome', antes: 'Antes', depois: 'Depois' }]);
  });

  it('cadastro e remoção não listam mudanças', () => {
    expect(mudancasDaAlteracao(alteracao('INSERT'))).toEqual([]);
  });
});

describe('arquivo JSON', () => {
  it('leva tudo o que os serviços devolveram, com a pessoa e a data', () => {
    const conteudo = JSON.parse(arquivoDaExportacao({ consultoraId }, [equipe], '2026-12-10T12:00:00.000Z')) as {
      pessoa: unknown;
      servicos: unknown;
    };
    expect(conteudo.pessoa).toEqual({ consultoraId });
    expect(conteudo.servicos).toEqual([equipe]);
  });

  it('o nome do arquivo não leva o nome da pessoa', () => {
    expect(nomeDoArquivo('2026-12-10T12:00:00.000Z')).toBe('dados-2026-12-10.json');
  });
});
