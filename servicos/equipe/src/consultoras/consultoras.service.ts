/**
 * Regras de negócio do cadastro de consultoras (docs/servicos/equipe.md).
 *
 * Padrão de toda alteração: UMA transação com o contexto da unidade, que grava a alteração E o evento
 * correspondente (caixa de saída). Depois do commit, `avisar()` acorda o envio do evento.
 */
import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import {
  EVENTOS_DE_CONSULTORA,
  type Alteracao,
  type AtualizarConsultoraValidada,
  type Consultora,
  type CriarConsultoraValidada,
  type Pagina,
  type ResumoConsultoras,
} from '@central/contratos';
import type { ContextoDaUnidade } from '@central/nucleo/banco';
import { extrairErroDoBanco, SQLSTATE } from '@central/nucleo/erros';
import { ConfirmacaoDeReativacao } from '../reativacao/confirmacao-de-reativacao.js';
import { ConsultorasRepository, type FiltrosDeConsultoras } from './consultoras.repository.js';
import { EventosDeConsultora } from './eventos-de-consultora.js';

const naoEncontrada = () =>
  new NotFoundException({ codigo: 'CONSULTORA_NAO_ENCONTRADA', message: 'Consultora não encontrada.' });

/** Traduz violações de restrição do banco para mensagens úteis (sem expor dados nem SQL). */
export function traduzirErroDeGravacao(erro: unknown): never {
  const erroDoBanco = extrairErroDoBanco(erro);
  if (erroDoBanco?.codigo === SQLSTATE.VIOLACAO_DE_UNICIDADE && erroDoBanco.restricao === 'consultora_codigo_mk_un') {
    throw new ConflictException({
      codigo: 'CODIGO_MK_DUPLICADO',
      message: 'Já existe uma consultora com este código MK nesta unidade.',
    });
  }
  if (
    erroDoBanco?.codigo === SQLSTATE.VIOLACAO_DE_CHAVE_ESTRANGEIRA &&
    erroDoBanco.restricao === 'consultora_iniciadora_fk'
  ) {
    throw new UnprocessableEntityException({
      codigo: 'INICIADORA_INVALIDA',
      message: 'A iniciadora informada não existe nesta unidade.',
    });
  }
  throw erro;
}

@Injectable()
export class ConsultorasService {
  constructor(
    private readonly repositorio: ConsultorasRepository,
    private readonly eventos: EventosDeConsultora,
    private readonly reativacao: ConfirmacaoDeReativacao,
  ) {}

  listar(contexto: ContextoDaUnidade, filtros: FiltrosDeConsultoras): Promise<Pagina<Consultora>> {
    return this.repositorio.naUnidade(contexto, (tx) => this.repositorio.listar(tx, contexto, filtros));
  }

  resumo(contexto: ContextoDaUnidade): Promise<ResumoConsultoras> {
    return this.repositorio.naUnidade(contexto, (tx) => this.repositorio.resumo(tx, contexto));
  }

  async buscar(contexto: ContextoDaUnidade, id: string): Promise<Consultora> {
    // Consultora de outra unidade é invisível (RLS): responde 404, igual a um ID inexistente,
    // para não revelar que o ID existe em outra unidade.
    const encontrada = await this.repositorio.naUnidade(contexto, (tx) => this.repositorio.buscar(tx, contexto, id));
    if (!encontrada) throw naoEncontrada();
    return encontrada;
  }

  async criar(contexto: ContextoDaUnidade, dados: CriarConsultoraValidada): Promise<Consultora> {
    const criada = await this.repositorio
      .naUnidade(contexto, async (tx) => {
        const consultora = await this.repositorio.inserir(tx, contexto, dados);
        await this.eventos.registrar(tx, EVENTOS_DE_CONSULTORA.criada, contexto.unidadeId, consultora);
        return consultora;
      })
      .catch(traduzirErroDeGravacao);
    this.eventos.avisar();
    return criada;
  }

  async atualizar(contexto: ContextoDaUnidade, id: string, dados: AtualizarConsultoraValidada): Promise<Consultora> {
    if (dados.iniciadoraId === id) {
      throw new UnprocessableEntityException({
        codigo: 'INICIADORA_INVALIDA',
        message: 'Uma consultora não pode ser iniciadora de si mesma.',
      });
    }
    const atualizada = await this.repositorio
      .naUnidade(contexto, async (tx) => {
        const consultora = await this.repositorio.atualizar(tx, contexto, id, dados);
        if (!consultora) return undefined;
        await this.eventos.registrar(tx, EVENTOS_DE_CONSULTORA.atualizada, contexto.unidadeId, consultora);
        // Status oficial gravado: se passou a ser um dos "ativos" da unidade e há acompanhamento de reativação em
        // andamento, a reativação é confirmada AQUI, na mesma transação (critério de aceite da tela 04, ADR 0025).
        if (dados.statusOficial !== undefined) await this.reativacao.aoMudarStatusOficial(tx, contexto, consultora);
        return consultora;
      })
      .catch(traduzirErroDeGravacao);
    if (!atualizada) throw naoEncontrada();
    // Acorda o relay uma vez para todos os eventos da transação (o da consultora e o da reativação, se houve).
    this.eventos.avisar();
    return atualizada;
  }

  /** Arquivar preserva o cadastro e o histórico; a consultora sai das listas de ativas. Idempotente. */
  arquivar(contexto: ContextoDaUnidade, id: string): Promise<Consultora> {
    return this.alternarArquivamento(contexto, id, true);
  }

  reativar(contexto: ContextoDaUnidade, id: string): Promise<Consultora> {
    return this.alternarArquivamento(contexto, id, false);
  }

  private async alternarArquivamento(contexto: ContextoDaUnidade, id: string, arquivar: boolean): Promise<Consultora> {
    const resultado = await this.repositorio.naUnidade(contexto, async (tx) => {
      const atual = await this.repositorio.buscar(tx, contexto, id);
      if (!atual) return undefined;
      if (Boolean(atual.arquivadaEm) === arquivar) return { consultora: atual, mudou: false };
      const alterada = await this.repositorio.atualizar(tx, contexto, id, {
        arquivadaEm: arquivar ? new Date() : null,
      });
      if (!alterada) return undefined;
      const tipo = arquivar ? EVENTOS_DE_CONSULTORA.arquivada : EVENTOS_DE_CONSULTORA.reativada;
      await this.eventos.registrar(tx, tipo, contexto.unidadeId, alterada);
      return { consultora: alterada, mudou: true };
    });
    if (!resultado) throw naoEncontrada();
    if (resultado.mudou) this.eventos.avisar();
    return resultado.consultora;
  }

  async historico(contexto: ContextoDaUnidade, id: string): Promise<Alteracao[]> {
    return this.repositorio.naUnidade(contexto, async (tx) => {
      if (!(await this.repositorio.buscar(tx, contexto, id))) throw naoEncontrada();
      return this.repositorio.historico(tx, contexto, id);
    });
  }
}
