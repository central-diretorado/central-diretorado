/**
 * Funções da exportação dos dados de uma titular (ADR 0032), separadas da página para serem testadas sem navegador.
 * A página junta as respostas dos serviços; aqui ficam a consulta, os rótulos e o arquivo JSON.
 */
import {
  ASSUNTOS_POR_SERVICO,
  type AlteracaoExportada,
  type AssuntoDaExportacao,
  type ExportacaoDoServico,
  exportarDadosDoTitularQuerySchema,
  type ExportarDadosDoTitularQueryValidada,
  ehPapel,
  formatarDia,
  ROTULOS_DOS_PAPEIS,
  type RegistroExportado,
} from '@central/contratos';

/** Os IDs da pessoa, lidos dos parâmetros da URL. Devolve `null` se faltar ID ou algum for inválido. */
export function pessoaDosParametros(
  parametros: Readonly<Record<string, string | string[] | undefined>>,
): ExportarDadosDoTitularQueryValidada | null {
  const ids: Record<string, string> = {};
  for (const chave of ['consultoraId', 'potencialId', 'clienteId', 'contaId']) {
    const valor = parametros[chave];
    if (typeof valor === 'string' && valor !== '') ids[chave] = valor;
  }
  const resultado = exportarDadosDoTitularQuerySchema.safeParse(ids);
  return resultado.success ? resultado.data : null;
}

/** A consulta da exportação, só com os IDs preenchidos. */
export function consultaDaPessoa(pessoa: ExportarDadosDoTitularQueryValidada): string {
  const consulta = new URLSearchParams();
  for (const [chave, valor] of Object.entries(pessoa)) {
    if (typeof valor === 'string') consulta.set(chave, valor);
  }
  return consulta.toString();
}

function registrosDe(exportacoes: readonly ExportacaoDoServico[], assunto: AssuntoDaExportacao): RegistroExportado[] {
  return exportacoes.flatMap((exportacao) =>
    exportacao.secoes.filter((secao) => secao.assunto === assunto).flatMap((secao) => secao.registros),
  );
}

/**
 * A consultora que veio de um potencial tem tarefas e compromissos ligados aos dois IDs. A equipe acha o potencial
 * de origem; a execução precisa receber o ID dele também.
 */
export function comPotencialDeOrigem(
  pessoa: ExportarDadosDoTitularQueryValidada,
  equipe: ExportacaoDoServico,
): ExportarDadosDoTitularQueryValidada {
  if (pessoa.potencialId) return pessoa;
  const [potencial, ...outros] = registrosDe([equipe], 'cadastro_de_potencial');
  return potencial && outros.length === 0 ? { ...pessoa, potencialId: potencial.id } : pessoa;
}

/**
 * A conta de acesso ligada ao cadastro da consultora, quando a diretora não a escolheu: é ela que a identidade exporta
 * (conta e registro de acesso). Só com uma consultora achada, para não juntar a conta de outra pessoa.
 */
export function comContaDaConsultora(
  pessoa: ExportarDadosDoTitularQueryValidada,
  equipe: ExportacaoDoServico,
): ExportarDadosDoTitularQueryValidada {
  if (pessoa.contaId) return pessoa;
  const [consultora, ...outras] = registrosDe([equipe], 'cadastro_de_consultora');
  const contaId = consultora?.dados['usuarioId'];
  return outras.length === 0 && typeof contaId === 'string' ? { ...pessoa, contaId } : pessoa;
}

/** O nome da titular, do primeiro cadastro que tiver um: consultora, cliente, potencial ou a conta de acesso. */
export function nomeDaTitular(exportacoes: readonly ExportacaoDoServico[]): string | null {
  for (const assunto of [
    'cadastro_de_consultora',
    'ficha_da_cliente',
    'cadastro_de_potencial',
    'conta_de_acesso',
  ] as const) {
    for (const registro of registrosDe(exportacoes, assunto)) {
      const nome = registro.dados['nome'];
      if (typeof nome === 'string' && nome !== '') return nome;
    }
  }
  return null;
}

/** As seções na ordem da declaração, juntando os serviços. Assunto sem resposta de nenhum serviço não aparece. */
export function secoesEmOrdem(
  exportacoes: readonly ExportacaoDoServico[],
): { assunto: AssuntoDaExportacao; registros: RegistroExportado[] }[] {
  const ordem: AssuntoDaExportacao[] = Object.values(ASSUNTOS_POR_SERVICO).flat();
  return ordem
    .filter((assunto) => exportacoes.some((exportacao) => exportacao.secoes.some((secao) => secao.assunto === assunto)))
    .map((assunto) => ({ assunto, registros: registrosDe(exportacoes, assunto) }));
}

const ROTULOS_DOS_CAMPOS: Readonly<Record<string, string>> = {
  nome: 'Nome',
  telefone: 'Telefone',
  email: 'E-mail',
  codigoMk: 'Código Mary Kay',
  dataInicio: 'Data de início',
  iniciadoraNome: 'Iniciadora',
  statusOficial: 'Status oficial',
  observacoes: 'Observações',
  arquivadaEm: 'Arquivada em',
  arquivadoEm: 'Arquivado em',
  criadoEm: 'Criado em',
  atualizadoEm: 'Atualizado em',
  etapa: 'Etapa',
  proximaAcao: 'Próxima ação',
  proximoContatoEm: 'Próximo contato',
  convertidoEm: 'Virou consultora em',
  maioridadeConfirmadaEm: '18 anos ou mais, confirmado em',
  canal: 'Canal',
  resposta: 'Resposta',
  interesse: 'Interesse',
  ocorridoEm: 'Data',
  resultado: 'Resultado',
  motivoDoEncerramento: 'Motivo do encerramento',
  titulo: 'Título',
  descricao: 'Descrição',
  prioridade: 'Prioridade',
  estado: 'Situação',
  prazo: 'Prazo',
  concluidaEm: 'Concluída em',
  data: 'Data',
  local: 'Local',
  tipo: 'Tipo',
  tipoDePele: 'Tipo de pele',
  necessidades: 'Necessidades da pele',
  interesses: 'Produtos de interesse',
  canalPreferido: 'Canal preferido',
  consente: 'Aceita ofertas',
  texto: 'Texto aceito',
  registradoEm: 'Registrado em',
  cursoTitulo: 'Curso',
  status: 'Status',
  trilhaNome: 'Trilha',
  objetivo: 'Objetivo',
  inicio: 'Início',
  etapas: 'Etapas',
  emailVerificado: 'E-mail confirmado',
  papelNaUnidade: 'Papel na unidade',
  naUnidadeDesde: 'Na unidade desde',
  enderecoIp: 'Endereço IP',
  navegador: 'Navegador',
  ultimaAtividade: 'Última atividade',
  expiraEm: 'Expira em',
};

/** Rótulo legível do campo. Sem rótulo conhecido, separa as palavras do nome em camelCase. */
export function rotuloDoCampo(campo: string): string {
  const rotulo = ROTULOS_DOS_CAMPOS[campo];
  if (rotulo) return rotulo;
  const palavras = campo.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return palavras.charAt(0).toUpperCase() + palavras.slice(1);
}

/**
 * IDs (`id`, `consultoraId`, `vinculoId`...) só ligam um registro a outro e ficam no arquivo JSON, fora da
 * declaração impressa. Quem registrou (`registradoPor`, `registradoPorNome`) já não vem da API: é outra pessoa.
 */
function ehCampoDeLigacao(campo: string): boolean {
  return campo === 'id' || campo.endsWith('Id') || campo.endsWith('Por') || campo.endsWith('PorNome');
}

/** Campos que entram na declaração impressa. */
export function camposDaDeclaracao(dados: RegistroExportado['dados']): [string, RegistroExportado['dados'][string]][] {
  return Object.entries(dados).filter(([campo]) => !ehCampoDeLigacao(campo));
}

const formatoDeMomento = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

/** Valor legível: datas no formato brasileiro, sim e não, listas separadas por vírgula. */
export function valorLegivel(valor: unknown): string {
  if (valor === null || valor === undefined || valor === '') return '—';
  if (typeof valor === 'boolean') return valor ? 'Sim' : 'Não';
  if (typeof valor === 'number') return String(valor);
  if (typeof valor === 'string') {
    if (/^\d{4}-\d{2}-\d{2}$/.test(valor)) return formatarDia(valor);
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(valor) && !Number.isNaN(Date.parse(valor))) {
      return formatoDeMomento.format(new Date(valor));
    }
    return valor;
  }
  if (Array.isArray(valor) && valor.every((item) => typeof item === 'string' || typeof item === 'number')) {
    return valor.length > 0 ? valor.join(', ') : '—';
  }
  return JSON.stringify(valor);
}

const ROTULOS_DAS_OPERACOES: Readonly<Record<AlteracaoExportada['operacao'], string>> = {
  INSERT: 'Cadastro',
  UPDATE: 'Alteração',
  DELETE: 'Remoção',
};

/** Quem alterou aparece pelo papel (Diretora, Administrador(a), Consultora), nunca pelo nome (ADR 0032). */
export function rotuloDoAutor(papel: string | null): string {
  if (!papel) return 'Não registrado';
  return ehPapel(papel) ? ROTULOS_DOS_PAPEIS[papel] : papel;
}

export function rotuloDaOperacao(operacao: AlteracaoExportada['operacao']): string {
  return ROTULOS_DAS_OPERACOES[operacao];
}

/** O que mudou numa alteração: campo, valor anterior e valor novo, só dos campos da declaração. */
export function mudancasDaAlteracao(alteracao: AlteracaoExportada): { campo: string; antes: string; depois: string }[] {
  if (alteracao.operacao !== 'UPDATE') return [];
  const objeto = (valor: unknown): Record<string, unknown> =>
    typeof valor === 'object' && valor !== null && !Array.isArray(valor) ? (valor as Record<string, unknown>) : {};
  const antes = objeto(alteracao.dadosAnteriores);
  const depois = objeto(alteracao.dadosNovos);
  const campos = new Set([...Object.keys(antes), ...Object.keys(depois)]);
  return [...campos]
    .filter((campo) => !ehCampoDeLigacao(campo) && campo !== 'atualizadoEm')
    .filter((campo) => JSON.stringify(antes[campo]) !== JSON.stringify(depois[campo]))
    .map((campo) => ({
      campo: rotuloDoCampo(campo),
      antes: valorLegivel(antes[campo]),
      depois: valorLegivel(depois[campo]),
    }));
}

/** O arquivo legível por máquina (portabilidade, art. 18, V): tudo o que os serviços devolveram, sem cortes. */
export function arquivoDaExportacao(
  pessoa: ExportarDadosDoTitularQueryValidada,
  exportacoes: readonly ExportacaoDoServico[],
  geradoEm: string,
): string {
  return JSON.stringify({ geradoEm, pessoa, servicos: exportacoes }, null, 2);
}

/** Nome do arquivo: `dados-AAAA-MM-DD.json`, sem nome da pessoa (o arquivo pode ficar numa pasta de downloads). */
export function nomeDoArquivo(geradoEm: string): string {
  return `dados-${geradoEm.slice(0, 10)}.json`;
}
