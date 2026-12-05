/**
 * Regras da reativação (docs/servicos/equipe.md#reativação).
 *
 * - A base é configurada pela unidade (status que entram e status que confirmam). Começa vazia: nada é presumido
 *   enquanto a regra oficial não for confirmada com a diretora.
 * - Só abre acompanhamento quem está na base: consultora da unidade, não arquivada, com status elegível. No máximo
 *   um em andamento por consultora (o banco garante com índice único).
 * - Reativado ou encerrado é histórico: nada muda nele (409). O banco também recusa, com um gatilho.
 * - "Reativada" nunca vem de rota: só a mudança do status oficial confirma (ConfirmacaoDeReativacao).
 * - Contato não pode ter data no futuro; sem data, vale hoje no fuso da unidade.
 */
import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import {
  hojeNoFuso,
  type AcompanhamentoDeReativacao,
  type AtualizarAcompanhamentoValidado,
  type ConfiguracaoDaReativacao,
  type EncerrarAcompanhamentoValidado,
  type IniciarAcompanhamentoValidado,
  type InteracaoDeReativacao,
  type ItemDaBaseDaReativacao,
  type ListarAcompanhamentosQueryValidada,
  type ListarBaseDaReativacaoQueryValidada,
  type Pagina,
  type RegistrarContatoDeReativacaoValidado,
  type ResumoDaReativacao,
  type SalvarConfiguracaoDaReativacaoValidada,
  type SituacaoDaReativacao,
} from '@central/contratos';
import type { ContextoDaUnidade, Transacao } from '@central/nucleo/banco';
import { extrairErroDoBanco, SQLSTATE } from '@central/nucleo/erros';
import { ConfirmacaoDeReativacao } from './confirmacao-de-reativacao.js';
import { EventosDeReativacao } from './eventos-de-reativacao.js';
import { ReativacaoRepository, type ConfiguracaoLida } from './reativacao.repository.js';

const naoEncontrado = () =>
  new NotFoundException({ codigo: 'ACOMPANHAMENTO_NAO_ENCONTRADO', message: 'Acompanhamento não encontrado.' });

const finalizado = (situacao: SituacaoDaReativacao) =>
  new ConflictException({
    codigo: 'ACOMPANHAMENTO_FINALIZADO',
    message:
      situacao === 'reativada'
        ? 'Esta consultora já foi reativada; o acompanhamento virou histórico.'
        : 'Este acompanhamento foi encerrado. Para tentar de novo, abra outro.',
  });

const consultoraInvalida = () =>
  new UnprocessableEntityException({
    codigo: 'CONSULTORA_INVALIDA',
    message: 'A consultora informada não existe nesta unidade.',
  });

/** Traduz violações de restrição do banco (sem expor dados nem SQL). */
function traduzirErroDeGravacao(erro: unknown): never {
  const erroDoBanco = extrairErroDoBanco(erro);
  if (
    erroDoBanco?.codigo === SQLSTATE.VIOLACAO_DE_UNICIDADE &&
    erroDoBanco.restricao === 'acompanhamento_reativacao_em_andamento_un'
  ) {
    throw new ConflictException({
      codigo: 'ACOMPANHAMENTO_JA_ABERTO',
      message: 'Esta consultora já tem um acompanhamento de reativação em andamento.',
    });
  }
  if (
    erroDoBanco?.codigo === SQLSTATE.VIOLACAO_DE_CHAVE_ESTRANGEIRA &&
    erroDoBanco.restricao === 'acompanhamento_reativacao_consultora_fk'
  ) {
    throw consultoraInvalida();
  }
  if (
    erroDoBanco?.codigo === SQLSTATE.VIOLACAO_DE_CHECK &&
    erroDoBanco.restricao === 'acompanhamento_reativacao_finalizado_imutavel'
  ) {
    throw new ConflictException({
      codigo: 'ACOMPANHAMENTO_FINALIZADO',
      message: 'Este acompanhamento já foi finalizado e não pode mudar.',
    });
  }
  throw erro;
}

function paraConfiguracao(lida: ConfiguracaoLida): ConfiguracaoDaReativacao {
  return {
    statusElegiveis: lida.statusElegiveis,
    statusAtivos: lida.statusAtivos,
    configurada: lida.statusElegiveis.length > 0 && lida.statusAtivos.length > 0,
    atualizadoEm: lida.atualizadoEm?.toISOString() ?? null,
  };
}

@Injectable()
export class ReativacaoService {
  constructor(
    private readonly repositorio: ReativacaoRepository,
    private readonly confirmacao: ConfirmacaoDeReativacao,
    private readonly eventos: EventosDeReativacao,
  ) {}

  async configuracao(contexto: ContextoDaUnidade): Promise<ConfiguracaoDaReativacao> {
    const lida = await this.repositorio.naUnidade(contexto, (tx) => this.repositorio.configuracao(tx, contexto));
    return paraConfiguracao(lida);
  }

  /**
   * Grava a configuração e, na mesma transação, confirma os acompanhamentos de quem já está com um status que
   * passou a contar como ativo (ver ConfirmacaoDeReativacao.confirmarPendentes).
   */
  async salvarConfiguracao(
    contexto: ContextoDaUnidade,
    dados: SalvarConfiguracaoDaReativacaoValidada,
  ): Promise<ConfiguracaoDaReativacao> {
    const { lida, confirmadas } = await this.repositorio.naUnidade(contexto, async (tx) => {
      const gravada = await this.repositorio.salvarConfiguracao(tx, contexto, dados);
      const quantas = await this.confirmacao.confirmarPendentes(tx, contexto, gravada.statusAtivos);
      return { lida: gravada, confirmadas: quantas };
    });
    if (confirmadas > 0) this.eventos.avisar();
    return paraConfiguracao(lida);
  }

  async resumo(contexto: ContextoDaUnidade): Promise<ResumoDaReativacao> {
    return this.repositorio.naUnidade(contexto, async (tx) => {
      const configuracao = await this.repositorio.configuracao(tx, contexto);
      const indicadores = await this.repositorio.resumo(tx, contexto, configuracao);
      return { configurada: paraConfiguracao(configuracao).configurada, ...indicadores };
    });
  }

  listarBase(
    contexto: ContextoDaUnidade,
    filtros: ListarBaseDaReativacaoQueryValidada,
  ): Promise<Pagina<ItemDaBaseDaReativacao>> {
    return this.repositorio.naUnidade(contexto, async (tx) => {
      const { statusElegiveis } = await this.repositorio.configuracao(tx, contexto);
      return this.repositorio.listarBase(tx, contexto, statusElegiveis, filtros);
    });
  }

  listar(
    contexto: ContextoDaUnidade,
    filtros: ListarAcompanhamentosQueryValidada,
  ): Promise<Pagina<AcompanhamentoDeReativacao>> {
    return this.repositorio.naUnidade(contexto, (tx) => this.repositorio.listar(tx, contexto, filtros));
  }

  async buscar(contexto: ContextoDaUnidade, id: string): Promise<AcompanhamentoDeReativacao> {
    // Acompanhamento de outra unidade é invisível (RLS): 404, igual a um ID inexistente.
    const encontrado = await this.repositorio.naUnidade(contexto, (tx) => this.repositorio.buscar(tx, contexto, id));
    if (!encontrado) throw naoEncontrado();
    return encontrado;
  }

  iniciar(contexto: ContextoDaUnidade, dados: IniciarAcompanhamentoValidado): Promise<AcompanhamentoDeReativacao> {
    return this.repositorio
      .naUnidade(contexto, async (tx) => {
        const consultora = await this.repositorio.consultoraDaUnidade(tx, contexto, dados.consultoraId);
        if (!consultora) throw consultoraInvalida();
        if (consultora.arquivada) {
          throw new UnprocessableEntityException({
            codigo: 'CONSULTORA_ARQUIVADA',
            message: 'A consultora está arquivada. Desarquive o cadastro antes de abrir a reativação.',
          });
        }
        const { statusElegiveis } = await this.repositorio.configuracao(tx, contexto);
        if (!consultora.statusOficial || !statusElegiveis.includes(consultora.statusOficial)) {
          throw new UnprocessableEntityException({
            codigo: 'CONSULTORA_FORA_DA_BASE',
            message: 'Só consultoras da base elegível (status oficial entre os configurados) podem ter acompanhamento.',
          });
        }
        return this.repositorio.inserir(tx, contexto, dados);
      })
      .catch(traduzirErroDeGravacao);
  }

  async atualizar(
    contexto: ContextoDaUnidade,
    id: string,
    dados: AtualizarAcompanhamentoValidado,
  ): Promise<AcompanhamentoDeReativacao> {
    const atualizado = await this.repositorio
      .naUnidade(contexto, async (tx) => {
        await this.bloquearEmAndamento(tx, contexto, id);
        return this.repositorio.atualizar(tx, contexto, id, dados);
      })
      .catch(traduzirErroDeGravacao);
    if (!atualizado) throw naoEncontrado();
    return atualizado;
  }

  async registrarContato(
    contexto: ContextoDaUnidade,
    id: string,
    dados: RegistrarContatoDeReativacaoValidado,
  ): Promise<InteracaoDeReativacao> {
    const hoje = hojeNoFuso();
    const ocorridoEm = dados.ocorridoEm ?? hoje;
    // Datas AAAA-MM-DD comparam certo como texto.
    if (ocorridoEm > hoje) {
      throw new UnprocessableEntityException({
        codigo: 'DATA_NO_FUTURO',
        message: 'O contato não pode ter data no futuro.',
        erros: [{ campo: 'ocorridoEm', mensagem: 'Use a data de hoje ou uma data passada.' }],
      });
    }
    return this.repositorio
      .naUnidade(contexto, async (tx) => {
        await this.bloquearEmAndamento(tx, contexto, id);
        return this.repositorio.registrarContato(tx, contexto, id, { ...dados, ocorridoEm });
      })
      .catch(traduzirErroDeGravacao);
  }

  async interacoes(contexto: ContextoDaUnidade, id: string): Promise<InteracaoDeReativacao[]> {
    return this.repositorio.naUnidade(contexto, async (tx) => {
      if (!(await this.repositorio.buscar(tx, contexto, id))) throw naoEncontrado();
      return this.repositorio.interacoes(tx, contexto, id);
    });
  }

  async encerrar(
    contexto: ContextoDaUnidade,
    id: string,
    dados: EncerrarAcompanhamentoValidado,
  ): Promise<AcompanhamentoDeReativacao> {
    const encerrado = await this.repositorio
      .naUnidade(contexto, async (tx) => {
        await this.bloquearEmAndamento(tx, contexto, id);
        await this.repositorio.encerrar(tx, contexto, id, dados.motivo);
        return this.repositorio.buscar(tx, contexto, id);
      })
      .catch(traduzirErroDeGravacao);
    if (!encerrado) throw naoEncontrado();
    return encerrado;
  }

  /** Bloqueia o acompanhamento na transação; 404 se não existe na unidade, 409 se já foi finalizado. */
  private async bloquearEmAndamento(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<void> {
    const atual = await this.repositorio.bloquear(tx, contexto, id);
    if (!atual) throw naoEncontrado();
    if (atual.situacao !== 'em_andamento') throw finalizado(atual.situacao);
  }
}
