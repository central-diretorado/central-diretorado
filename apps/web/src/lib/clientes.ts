/**
 * Funções da tela de clientes (tela 05), separadas dos componentes para serem testadas sem navegador.
 */
import { ROTULOS_DOS_CANAIS_DA_CLIENTE, formatarDia, type Cliente } from '@central/contratos';

/**
 * Dados do formulário da ficha (cadastrar e editar), lidos do FormData.
 *
 * - Necessidades e produtos de interesse são várias caixas com o mesmo nome: `getAll` traz todas as marcadas
 *   (nenhuma marcada = lista vazia, que apaga as opções na edição).
 * - O checkbox de maioridade chega como "on" quando marcado e não chega quando desmarcado. Vira booleano AQUI, antes
 *   da validação: o contrato exige `true`. Na edição não vai, porque a confirmação só existe no cadastro e o PATCH
 *   recusa campo desconhecido.
 */
export interface DadosDoFormularioDeCliente {
  nome: string;
  telefone: string;
  email: string;
  tipoDePele: string;
  necessidades: string[];
  interesses: string[];
  canalPreferido: string;
  maioridadeConfirmada?: boolean;
}

function texto(dados: FormData, nome: string): string {
  const valor = dados.get(nome);
  return typeof valor === 'string' ? valor : '';
}

function textos(dados: FormData, nome: string): string[] {
  return dados.getAll(nome).filter((valor): valor is string => typeof valor === 'string');
}

export function dadosDoFormularioDeCliente(dados: FormData, editando: boolean): DadosDoFormularioDeCliente {
  const lidos: DadosDoFormularioDeCliente = {
    nome: texto(dados, 'nome'),
    telefone: texto(dados, 'telefone'),
    email: texto(dados, 'email'),
    tipoDePele: texto(dados, 'tipoDePele'),
    necessidades: textos(dados, 'necessidades'),
    interesses: textos(dados, 'interesses'),
    canalPreferido: texto(dados, 'canalPreferido'),
  };
  if (!editando) lidos.maioridadeConfirmada = texto(dados, 'maioridadeConfirmada') === 'on';
  return lidos;
}

/** Corpo do registro de consentimento. A ação (dar ou revogar) vem da situação atual, nunca de um campo livre. */
export function dadosDoRegistroDeConsentimento(dados: FormData, consente: boolean) {
  return { consente, data: texto(dados, 'data'), canal: texto(dados, 'canal') };
}

/** Situação do consentimento de ofertas em uma linha, para a lista e a ficha. */
export function situacaoDoConsentimento(cliente: Pick<Cliente, 'consentimentoDeOfertas'>): string {
  const registro = cliente.consentimentoDeOfertas;
  if (!registro) return 'Não aceita (sem registro)';
  const canal = ROTULOS_DOS_CANAIS_DA_CLIENTE[registro.canal];
  return registro.consente
    ? `Aceita desde ${formatarDia(registro.data)} (${canal})`
    : `Não aceita: pediu para parar em ${formatarDia(registro.data)} (${canal})`;
}
