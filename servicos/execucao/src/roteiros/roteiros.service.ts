/**
 * Regras do Passo a passo (docs/servicos/execucao.md#passo-a-passo e ADR 0035).
 *
 * - Roteiro: nome único na unidade, no máximo MAXIMO_DE_ROTEIROS_POR_UNIDADE (arquivados inclusive) e até
 *   MAXIMO_DE_ETAPAS_DO_ROTEIRO etapas. Arquivado é somente leitura (409 `ROTEIRO_ARQUIVADO`) e não é aplicado de novo.
 * - Aplicar: o roteiro precisa de ao menos uma etapa (422 `ROTEIRO_SEM_ETAPAS`). Cria uma tarefa por etapa, com o
 *   prazo em dias corridos a partir do início e a responsável que a etapa diz. Etapa da consultora (ou das duas) só
 *   num roteiro aplicado a uma consultora (422 `ROTEIRO_EXIGE_CONSULTORA`). Uma aplicação ativa por roteiro e por
 *   pessoa (409 `APLICACAO_EM_ANDAMENTO`).
 * - Cancelar: só a ativa (409 `APLICACAO_ENCERRADA`), com motivo da lista. As etapas em aberto são canceladas, e as
 *   concluídas ficam.
 * - A conclusão e a reabertura das etapas passam pelas rotas das tarefas, que chamam `atualizarAndamento`.
 */
import { randomUUID } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import {
  hojeNoFuso,
  MAXIMO_DE_ETAPAS_DO_ROTEIRO,
  MAXIMO_DE_ROTEIROS_POR_UNIDADE,
  somarDias,
  type AplicacaoDeRoteiro,
  type AplicarRoteiroValidado,
  type AtualizarRoteiroValidado,
  type CriarRoteiroValidado,
  type EtapaDoRoteiro,
  type EtapaDoRoteiroValidada,
  type ListarAplicacoesQueryValidada,
  type ListarRoteirosQueryValidada,
  type MotivoDoCancelamentoDaAplicacao,
  type ResumoDaAplicacao,
  type Roteiro,
  type Vinculo,
} from '@central/contratos';
import type { ContextoDaUnidade, Transacao } from '@central/nucleo/banco';
import { extrairErroDoBanco, SQLSTATE } from '@central/nucleo/erros';
import { alterarEtapa, moverEtapa, removerEtapa } from './lista-de-etapas.js';
import { type AplicacaoTravada, type NovaEtapaAplicada, RoteirosRepository } from './roteiros.repository.js';

const roteiroNaoEncontrado = () =>
  new NotFoundException({ codigo: 'ROTEIRO_NAO_ENCONTRADO', message: 'Roteiro não encontrado.' });

const roteiroArquivado = () =>
  new ConflictException({
    codigo: 'ROTEIRO_ARQUIVADO',
    message: 'Este roteiro está arquivado. Desarquive para alterá-lo ou aplicá-lo.',
  });

const limiteDeRoteiros = () =>
  new ConflictException({
    codigo: 'LIMITE_DE_ROTEIROS',
    message: `A unidade pode ter no máximo ${MAXIMO_DE_ROTEIROS_POR_UNIDADE} roteiros, arquivados inclusive.`,
  });

const limiteDeEtapas = () =>
  new ConflictException({
    codigo: 'LIMITE_DE_ETAPAS',
    message: `Um roteiro pode ter no máximo ${MAXIMO_DE_ETAPAS_DO_ROTEIRO} etapas.`,
  });

const etapaNaoEncontrada = () =>
  new NotFoundException({ codigo: 'ETAPA_NAO_ENCONTRADA', message: 'Etapa não encontrada.' });

export const aplicacaoNaoEncontrada = () =>
  new NotFoundException({ codigo: 'APLICACAO_NAO_ENCONTRADA', message: 'Passo a passo não encontrado.' });

const aplicacaoEncerrada = (estado: AplicacaoTravada['estado']) =>
  new ConflictException({
    codigo: 'APLICACAO_ENCERRADA',
    message: `Este passo a passo já está ${estado === 'concluida' ? 'concluído' : 'cancelado'}.`,
  });

/** Traduz as violações de unicidade para mensagens úteis (sem expor dados nem SQL). */
export function traduzirErroDoRoteiro(erro: unknown): never {
  const erroDoBanco = extrairErroDoBanco(erro);
  if (erroDoBanco?.codigo === SQLSTATE.VIOLACAO_DE_UNICIDADE) {
    if (erroDoBanco.restricao === 'roteiro_nome_un') {
      throw new ConflictException({
        codigo: 'ROTEIRO_DUPLICADO',
        message: 'Já existe um roteiro com este nome nesta unidade (veja também os arquivados).',
      });
    }
    if (erroDoBanco.restricao === 'aplicacao_de_roteiro_ativa_un') {
      throw new ConflictException({
        codigo: 'APLICACAO_EM_ANDAMENTO',
        message: 'Este roteiro já está em andamento para esta pessoa. Conclua ou cancele o atual para aplicar de novo.',
      });
    }
  }
  throw erro;
}

/** Conteúdo validado de uma etapa. */
function conteudoDaEtapa(dados: EtapaDoRoteiroValidada): Omit<EtapaDoRoteiro, 'id'> {
  return { titulo: dados.titulo, quemFaz: dados.quemFaz, prazoEmDias: dados.prazoEmDias };
}

/**
 * A tarefa que nasce de cada etapa: a responsável é quem a etapa diz que faz.
 * - diretora: quem aplica o roteiro (diretora ou administradora, a pessoa do token);
 * - consultora: a consultora a quem o roteiro é aplicado, mesmo sem login;
 * - as_duas: a consultora é a responsável, e quem aplica acompanha.
 */
function tarefaDaEtapa(
  etapa: EtapaDoRoteiro,
  inicio: string,
  consultoraId: string | null,
  quemAplica: string,
): NovaEtapaAplicada {
  const prazo = somarDias(inicio, etapa.prazoEmDias);
  if (etapa.quemFaz === 'diretora' || !consultoraId) {
    return {
      titulo: etapa.titulo,
      prazo,
      responsavelId: quemAplica,
      responsavelConsultoraId: null,
      acompanhanteId: null,
    };
  }
  return {
    titulo: etapa.titulo,
    prazo,
    responsavelId: null,
    responsavelConsultoraId: consultoraId,
    acompanhanteId: etapa.quemFaz === 'as_duas' ? quemAplica : null,
  };
}

@Injectable()
export class RoteirosService {
  constructor(private readonly repositorio: RoteirosRepository) {}

  // ---------------------------------------------------------------- roteiros

  listarRoteiros(contexto: ContextoDaUnidade, filtros: ListarRoteirosQueryValidada): Promise<Roteiro[]> {
    return this.repositorio.naUnidade(contexto, (tx) => this.repositorio.listarRoteiros(tx, contexto, filtros));
  }

  buscarRoteiro(contexto: ContextoDaUnidade, id: string): Promise<Roteiro> {
    // Roteiro de outra unidade é invisível (RLS): 404, igual a um ID inexistente.
    return this.repositorio.naUnidade(contexto, (tx) => this.roteiroOu404(tx, contexto, id));
  }

  criarRoteiro(contexto: ContextoDaUnidade, dados: CriarRoteiroValidado): Promise<Roteiro> {
    return this.repositorio
      .naUnidade(contexto, async (tx) => {
        await this.repositorio.travarRoteiros(tx, contexto);
        if ((await this.repositorio.contarRoteiros(tx, contexto)) >= MAXIMO_DE_ROTEIROS_POR_UNIDADE) {
          throw limiteDeRoteiros();
        }
        const id = await this.repositorio.inserirRoteiro(tx, contexto, {
          nome: dados.nome,
          descricao: dados.descricao ?? null,
        });
        return this.roteiroOu404(tx, contexto, id);
      })
      .catch(traduzirErroDoRoteiro);
  }

  atualizarRoteiro(contexto: ContextoDaUnidade, id: string, dados: AtualizarRoteiroValidado): Promise<Roteiro> {
    return this.repositorio
      .naUnidade(contexto, async (tx) => {
        await this.bloquearRoteiroAtivo(tx, contexto, id);
        await this.repositorio.atualizarRoteiro(tx, contexto, id, dados);
        return this.roteiroOu404(tx, contexto, id);
      })
      .catch(traduzirErroDoRoteiro);
  }

  /** Arquivar tira o roteiro da lista; as aplicações dele continuam. Idempotente. */
  arquivarRoteiro(contexto: ContextoDaUnidade, id: string): Promise<Roteiro> {
    return this.alternarArquivamento(contexto, id, true);
  }

  desarquivarRoteiro(contexto: ContextoDaUnidade, id: string): Promise<Roteiro> {
    return this.alternarArquivamento(contexto, id, false);
  }

  incluirEtapa(contexto: ContextoDaUnidade, id: string, dados: EtapaDoRoteiroValidada): Promise<Roteiro> {
    return this.mudarEtapas(contexto, id, (etapas) => [...etapas, { id: randomUUID(), ...conteudoDaEtapa(dados) }]);
  }

  /** Muda a etapa só no roteiro: as aplicações já feitas têm as próprias tarefas. */
  alterarEtapa(
    contexto: ContextoDaUnidade,
    id: string,
    etapaId: string,
    dados: EtapaDoRoteiroValidada,
  ): Promise<Roteiro> {
    return this.mudarEtapas(contexto, id, (etapas) =>
      alterarEtapa(etapas, etapaId, (atual) => ({ id: atual.id, ...conteudoDaEtapa(dados) })),
    );
  }

  moverEtapa(contexto: ContextoDaUnidade, id: string, etapaId: string, posicao: number): Promise<Roteiro> {
    return this.mudarEtapas(contexto, id, (etapas) => moverEtapa(etapas, etapaId, posicao));
  }

  removerEtapa(contexto: ContextoDaUnidade, id: string, etapaId: string): Promise<Roteiro> {
    return this.mudarEtapas(contexto, id, (etapas) => removerEtapa(etapas, etapaId));
  }

  // ---------------------------------------------------------------- aplicações

  listarAplicacoes(contexto: ContextoDaUnidade, filtros: ListarAplicacoesQueryValidada): Promise<ResumoDaAplicacao[]> {
    return this.repositorio.naUnidade(contexto, (tx) => this.repositorio.listarAplicacoes(tx, contexto, filtros));
  }

  buscarAplicacao(contexto: ContextoDaUnidade, id: string): Promise<AplicacaoDeRoteiro> {
    return this.repositorio.naUnidade(contexto, (tx) => this.aplicacaoOu404(tx, contexto, id));
  }

  /** Aplica o roteiro: a aplicação e uma tarefa por etapa, na mesma transação. Sem início, vale hoje no fuso. */
  aplicar(contexto: ContextoDaUnidade, roteiroId: string, dados: AplicarRoteiroValidado): Promise<AplicacaoDeRoteiro> {
    const inicio = dados.inicio ?? hojeNoFuso();
    return this.repositorio
      .naUnidade(contexto, async (tx) => {
        // Trava o roteiro: as tarefas nascem das etapas como estão, sem mudança no meio.
        const atual = await this.repositorio.bloquearRoteiro(tx, contexto, roteiroId);
        if (!atual) throw roteiroNaoEncontrado();
        if (atual.arquivado) throw roteiroArquivado();
        if (atual.etapas.length === 0) {
          throw new UnprocessableEntityException({
            codigo: 'ROTEIRO_SEM_ETAPAS',
            message: 'Cadastre ao menos uma etapa no roteiro antes de aplicá-lo.',
          });
        }
        const consultoraId = consultoraDoVinculo(dados.vinculo);
        if (!consultoraId && atual.etapas.some((etapa) => etapa.quemFaz !== 'diretora')) {
          throw new UnprocessableEntityException({
            codigo: 'ROTEIRO_EXIGE_CONSULTORA',
            message:
              'Este roteiro tem etapas da consultora: aplique a uma consultora, ou deixe todas as etapas com a diretora.',
            erros: [{ campo: 'vinculo', mensagem: 'Escolha uma consultora.' }],
          });
        }
        const id = await this.repositorio.inserirAplicacao(tx, contexto, {
          roteiroId,
          vinculo: dados.vinculo,
          inicio,
          etapas: atual.etapas.map((etapa) => tarefaDaEtapa(etapa, inicio, consultoraId, contexto.usuarioId)),
        });
        return this.aplicacaoOu404(tx, contexto, id);
      })
      .catch(traduzirErroDoRoteiro);
  }

  /** Cancela o passo a passo, com o motivo: as etapas em aberto são canceladas; as concluídas ficam. */
  cancelar(
    contexto: ContextoDaUnidade,
    id: string,
    motivo: MotivoDoCancelamentoDaAplicacao,
  ): Promise<AplicacaoDeRoteiro> {
    return this.repositorio.naUnidade(contexto, async (tx) => {
      const atual = await this.repositorio.bloquearAplicacao(tx, contexto, id);
      if (!atual) throw aplicacaoNaoEncontrada();
      if (atual.estado !== 'ativa') throw aplicacaoEncerrada(atual.estado);
      await this.repositorio.cancelarAplicacao(tx, contexto, id, motivo);
      return this.aplicacaoOu404(tx, contexto, id);
    });
  }

  /**
   * Chamado pelas tarefas depois de concluir ou reabrir uma etapa, com a aplicação já travada: sem etapa em aberto,
   * o passo a passo fica concluído; com etapa em aberto de novo, volta a ativo. Voltar a ativo pode esbarrar noutra
   * aplicação ativa do mesmo roteiro para a mesma pessoa (409 `APLICACAO_EM_ANDAMENTO`, por `traduzirErroDoRoteiro`).
   */
  async atualizarAndamento(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
    atual: AplicacaoTravada,
  ): Promise<void> {
    if (atual.estado === 'cancelada') return;
    const abertas = await this.repositorio.contarEtapasAbertas(tx, contexto, id);
    if (abertas === 0 && atual.estado === 'ativa') await this.repositorio.mudarAndamento(tx, contexto, id, 'concluida');
    if (abertas > 0 && atual.estado === 'concluida') await this.repositorio.mudarAndamento(tx, contexto, id, 'ativa');
  }

  /** Trava a aplicação de uma etapa (sempre antes da tarefa). */
  async bloquearAplicacao(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<AplicacaoTravada> {
    const atual = await this.repositorio.bloquearAplicacao(tx, contexto, id);
    if (!atual) throw aplicacaoNaoEncontrada();
    return atual;
  }

  // ---------------------------------------------------------------- apoio

  private async roteiroOu404(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<Roteiro> {
    const encontrado = await this.repositorio.buscarRoteiro(tx, contexto, id);
    if (!encontrado) throw roteiroNaoEncontrado();
    return encontrado;
  }

  private async aplicacaoOu404(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<AplicacaoDeRoteiro> {
    const encontrada = await this.repositorio.buscarAplicacao(tx, contexto, id);
    if (!encontrada) throw aplicacaoNaoEncontrada();
    return encontrada;
  }

  private async bloquearRoteiroAtivo(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
  ): Promise<EtapaDoRoteiro[]> {
    const atual = await this.repositorio.bloquearRoteiro(tx, contexto, id);
    if (!atual) throw roteiroNaoEncontrado();
    if (atual.arquivado) throw roteiroArquivado();
    return atual.etapas;
  }

  /** Lê as etapas com o roteiro travado, aplica a mudança e grava a lista inteira. */
  private mudarEtapas(
    contexto: ContextoDaUnidade,
    id: string,
    mudar: (etapas: EtapaDoRoteiro[]) => EtapaDoRoteiro[] | undefined,
  ): Promise<Roteiro> {
    return this.repositorio.naUnidade(contexto, async (tx) => {
      const etapas = mudar(await this.bloquearRoteiroAtivo(tx, contexto, id));
      if (!etapas) throw etapaNaoEncontrada();
      if (etapas.length > MAXIMO_DE_ETAPAS_DO_ROTEIRO) throw limiteDeEtapas();
      await this.repositorio.atualizarRoteiro(tx, contexto, id, { etapas });
      return this.roteiroOu404(tx, contexto, id);
    });
  }

  private alternarArquivamento(contexto: ContextoDaUnidade, id: string, arquivar: boolean): Promise<Roteiro> {
    return this.repositorio.naUnidade(contexto, async (tx) => {
      const atual = await this.repositorio.bloquearRoteiro(tx, contexto, id);
      if (!atual) throw roteiroNaoEncontrado();
      if (atual.arquivado !== arquivar) {
        await this.repositorio.atualizarRoteiro(tx, contexto, id, { arquivadoEm: arquivar ? new Date() : null });
      }
      return this.roteiroOu404(tx, contexto, id);
    });
  }
}

/** A consultora a quem o roteiro é aplicado; `null` para potencial ou unidade. */
function consultoraDoVinculo(vinculo: Vinculo | null): string | null {
  return vinculo?.tipo === 'consultora' ? vinculo.id : null;
}
