/**
 * Dados do formulário de potencial (cadastrar e editar), montados a partir dos campos lidos com
 * `camposDoFormulario`. Fica separado do componente para ser testado sem navegador.
 *
 * O checkbox de maioridade chega como "on" quando marcado e não chega quando desmarcado (é assim que o
 * FormData funciona). Por isso ele é convertido em booleano AQUI, antes da validação: o contrato exige
 * `true` (LGPD: menores de 18 anos não entram no sistema). Na edição o campo não vai, porque a confirmação
 * só existe no cadastro e o PATCH recusa campo desconhecido.
 */
export interface DadosDoFormularioDePotencial {
  nome: string;
  telefone: string;
  email: string;
  iniciadoraId: string | null;
  etapa: string | undefined;
  proximaAcao: string;
  proximoContatoEm: string | null;
  observacoes: string;
  maioridadeConfirmada?: boolean;
}

export function dadosDoFormularioDePotencial(
  bruto: Readonly<Record<string, string>>,
  editando: boolean,
): DadosDoFormularioDePotencial {
  const dados: DadosDoFormularioDePotencial = {
    nome: bruto['nome'] ?? '',
    telefone: bruto['telefone'] ?? '',
    email: bruto['email'] ?? '',
    iniciadoraId: bruto['iniciadoraId'] || null,
    etapa: bruto['etapa'] || undefined,
    proximaAcao: bruto['proximaAcao'] ?? '',
    proximoContatoEm: bruto['proximoContatoEm'] || null,
    observacoes: bruto['observacoes'] ?? '',
  };
  if (!editando) dados.maioridadeConfirmada = bruto['maioridadeConfirmada'] === 'on';
  return dados;
}
