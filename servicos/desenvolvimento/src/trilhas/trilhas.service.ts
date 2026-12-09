/**
 * Regras das Trilhas individuais (docs/servicos/desenvolvimento.md e ADR 0028).
 *
 * - Trilha padrão: nome único na unidade, no máximo MAXIMO_DE_TRILHAS_POR_UNIDADE (arquivadas inclusive) e até
 *   MAXIMO_DE_ETAPAS etapas. Arquivada é somente leitura (409 `TRILHA_ARQUIVADA`) e não gera plano novo.
 * - Plano individual: nasce de uma trilha com ao menos uma etapa (422 `TRILHA_SEM_ETAPAS`) e COPIA as etapas. Daí em
 *   diante, plano e trilha mudam cada um por si ("plano individual sem alterar a trilha padrão", PDF). Um plano em
 *   andamento por consultora (409 `PLANO_EM_ANDAMENTO`). Arquivado é somente leitura (409 `PLANO_ARQUIVADO`).
 * - Registro de uma etapa do plano ("assistiu x executou"): substitui o anterior; datas nunca no futuro (422
 *   `DATA_NO_FUTURO`). Mudar o conteúdo da etapa no plano mantém o registro.
 * - A consultora é só um ID (ADR 0021): este serviço não sabe se ela existe ou está arquivada. A tela parte da lista
 *   da equipe.
 */
import { randomUUID } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import {
  hojeNoFuso,
  MAXIMO_DE_ETAPAS,
  MAXIMO_DE_TRILHAS_POR_UNIDADE,
  type AtualizarPlanoValidado,
  type AtualizarTrilhaValidada,
  type CriarPlanoValidado,
  type CriarTrilhaValidada,
  type Etapa,
  type EtapaDoPlano,
  type EtapaValidada,
  type ListarPlanosQueryValidada,
  type ListarTrilhasQueryValidada,
  type PlanoIndividual,
  type RegistrarEtapaDoPlanoValidado,
  type Trilha,
} from '@central/contratos';
import type { ContextoDaUnidade, Transacao } from '@central/nucleo/banco';
import { erroDeValidacao, extrairErroDoBanco, SQLSTATE } from '@central/nucleo/erros';
import { alterarEtapa, moverEtapa, removerEtapa } from './lista-de-etapas.js';
import { TrilhasRepository } from './trilhas.repository.js';

const trilhaNaoEncontrada = () =>
  new NotFoundException({ codigo: 'TRILHA_NAO_ENCONTRADA', message: 'Trilha não encontrada.' });

const trilhaArquivada = () =>
  new ConflictException({
    codigo: 'TRILHA_ARQUIVADA',
    message: 'Esta trilha está arquivada. Desarquive para alterá-la ou criar planos com ela.',
  });

const limiteDeTrilhas = () =>
  new ConflictException({
    codigo: 'LIMITE_DE_TRILHAS',
    message: `A unidade pode ter no máximo ${MAXIMO_DE_TRILHAS_POR_UNIDADE} trilhas, arquivadas inclusive.`,
  });

const limiteDeEtapas = () =>
  new ConflictException({
    codigo: 'LIMITE_DE_ETAPAS',
    message: `Uma trilha ou um plano pode ter no máximo ${MAXIMO_DE_ETAPAS} etapas.`,
  });

const etapaNaoEncontrada = () =>
  new NotFoundException({ codigo: 'ETAPA_NAO_ENCONTRADA', message: 'Etapa não encontrada.' });

const planoNaoEncontrado = () =>
  new NotFoundException({ codigo: 'PLANO_NAO_ENCONTRADO', message: 'Plano não encontrado.' });

const planoArquivado = () =>
  new ConflictException({
    codigo: 'PLANO_ARQUIVADO',
    message: 'Este plano está arquivado. Desarquive para alterá-lo.',
  });

const prazoAntesDoInicio = () =>
  erroDeValidacao([{ message: 'O prazo precisa ser no dia do início ou depois.', path: ['prazo'] }]);

/** Traduz as violações de unicidade para mensagens úteis (sem expor dados nem SQL). */
function traduzirErroDoBanco(erro: unknown): never {
  const erroDoBanco = extrairErroDoBanco(erro);
  if (erroDoBanco?.codigo === SQLSTATE.VIOLACAO_DE_UNICIDADE) {
    if (erroDoBanco.restricao === 'trilha_nome_un') {
      throw new ConflictException({
        codigo: 'TRILHA_DUPLICADA',
        message: 'Já existe uma trilha com este nome nesta unidade (veja também as arquivadas).',
      });
    }
    if (erroDoBanco.restricao === 'plano_individual_em_andamento_un') {
      throw new ConflictException({
        codigo: 'PLANO_EM_ANDAMENTO',
        message: 'Esta consultora já tem um plano em andamento. Arquive o atual para começar outro.',
      });
    }
  }
  throw erro;
}

/** Datas AAAA-MM-DD comparam certo como texto. */
function recusarDataNoFuturo(campo: string, data: string | null | undefined): void {
  if (data && data > hojeNoFuso()) {
    throw new UnprocessableEntityException({
      codigo: 'DATA_NO_FUTURO',
      message: 'A data não pode estar no futuro.',
      erros: [{ campo, mensagem: 'Use a data de hoje ou uma data passada.' }],
    });
  }
}

/** Conteúdo validado de uma etapa, com os campos vazios como `null`. */
function conteudoDaEtapa(dados: EtapaValidada): Omit<Etapa, 'id'> {
  return {
    tema: dados.tema,
    conteudo: dados.conteudo ?? null,
    tarefa: dados.tarefa ?? null,
    link: dados.link ?? null,
  };
}

const semRegistro = { assistidoEm: null, executadoEm: null, observacoes: null } as const;

@Injectable()
export class TrilhasService {
  constructor(private readonly repositorio: TrilhasRepository) {}

  // ---------------------------------------------------------------- trilhas

  listarTrilhas(contexto: ContextoDaUnidade, filtros: ListarTrilhasQueryValidada): Promise<Trilha[]> {
    return this.repositorio.naUnidade(contexto, (tx) => this.repositorio.listarTrilhas(tx, contexto, filtros));
  }

  buscarTrilha(contexto: ContextoDaUnidade, id: string): Promise<Trilha> {
    // Trilha de outra unidade é invisível (RLS): 404, igual a um ID inexistente.
    return this.repositorio.naUnidade(contexto, (tx) => this.trilhaOu404(tx, contexto, id));
  }

  criarTrilha(contexto: ContextoDaUnidade, dados: CriarTrilhaValidada): Promise<Trilha> {
    return this.repositorio
      .naUnidade(contexto, async (tx) => {
        await this.repositorio.travarTrilhas(tx, contexto);
        if ((await this.repositorio.contarTrilhas(tx, contexto)) >= MAXIMO_DE_TRILHAS_POR_UNIDADE) {
          throw limiteDeTrilhas();
        }
        const id = await this.repositorio.inserirTrilha(tx, contexto, {
          nome: dados.nome,
          descricao: dados.descricao ?? null,
        });
        return this.trilhaOu404(tx, contexto, id);
      })
      .catch(traduzirErroDoBanco);
  }

  atualizarTrilha(contexto: ContextoDaUnidade, id: string, dados: AtualizarTrilhaValidada): Promise<Trilha> {
    return this.repositorio
      .naUnidade(contexto, async (tx) => {
        await this.bloquearTrilhaAtiva(tx, contexto, id);
        await this.repositorio.atualizarTrilha(tx, contexto, id, dados);
        return this.trilhaOu404(tx, contexto, id);
      })
      .catch(traduzirErroDoBanco);
  }

  /** Arquivar tira a trilha da lista; os planos criados com ela continuam. Idempotente. */
  arquivarTrilha(contexto: ContextoDaUnidade, id: string): Promise<Trilha> {
    return this.alternarArquivamentoDaTrilha(contexto, id, true);
  }

  desarquivarTrilha(contexto: ContextoDaUnidade, id: string): Promise<Trilha> {
    return this.alternarArquivamentoDaTrilha(contexto, id, false);
  }

  incluirEtapaNaTrilha(contexto: ContextoDaUnidade, id: string, dados: EtapaValidada): Promise<Trilha> {
    return this.mudarEtapasDaTrilha(contexto, id, (etapas) => [
      ...etapas,
      { id: randomUUID(), ...conteudoDaEtapa(dados) },
    ]);
  }

  alterarEtapaDaTrilha(
    contexto: ContextoDaUnidade,
    id: string,
    etapaId: string,
    dados: EtapaValidada,
  ): Promise<Trilha> {
    return this.mudarEtapasDaTrilha(contexto, id, (etapas) =>
      alterarEtapa(etapas, etapaId, (atual) => ({ id: atual.id, ...conteudoDaEtapa(dados) })),
    );
  }

  moverEtapaDaTrilha(contexto: ContextoDaUnidade, id: string, etapaId: string, posicao: number): Promise<Trilha> {
    return this.mudarEtapasDaTrilha(contexto, id, (etapas) => moverEtapa(etapas, etapaId, posicao));
  }

  /** Remove a etapa só da trilha: os planos já criados têm a própria cópia. */
  removerEtapaDaTrilha(contexto: ContextoDaUnidade, id: string, etapaId: string): Promise<Trilha> {
    return this.mudarEtapasDaTrilha(contexto, id, (etapas) => removerEtapa(etapas, etapaId));
  }

  // ---------------------------------------------------------------- planos

  listarPlanos(contexto: ContextoDaUnidade, filtros: ListarPlanosQueryValidada): Promise<PlanoIndividual[]> {
    return this.repositorio.naUnidade(contexto, (tx) => this.repositorio.listarPlanos(tx, contexto, filtros));
  }

  buscarPlano(contexto: ContextoDaUnidade, id: string): Promise<PlanoIndividual> {
    return this.repositorio.naUnidade(contexto, (tx) => this.planoOu404(tx, contexto, id));
  }

  /** Cria o plano COPIANDO as etapas da trilha, sem nada registrado. Sem início, vale hoje no fuso da unidade. */
  criarPlano(contexto: ContextoDaUnidade, dados: CriarPlanoValidado): Promise<PlanoIndividual> {
    const inicio = dados.inicio ?? hojeNoFuso();
    const prazo = dados.prazo ?? null;
    if (prazo && prazo < inicio) throw prazoAntesDoInicio();
    return this.repositorio
      .naUnidade(contexto, async (tx) => {
        // Trava a trilha: a cópia é das etapas como estão, sem mudança no meio.
        const trilha = await this.repositorio.bloquearTrilha(tx, contexto, dados.trilhaId);
        if (!trilha) throw trilhaNaoEncontrada();
        if (trilha.arquivado) throw trilhaArquivada();
        if (trilha.etapas.length === 0) {
          throw new UnprocessableEntityException({
            codigo: 'TRILHA_SEM_ETAPAS',
            message: 'Cadastre ao menos uma etapa na trilha antes de criar um plano com ela.',
            erros: [{ campo: 'trilhaId', mensagem: 'A trilha não tem etapas.' }],
          });
        }
        const id = await this.repositorio.inserirPlano(tx, contexto, {
          consultoraId: dados.consultoraId,
          trilhaId: dados.trilhaId,
          objetivo: dados.objetivo ?? null,
          inicio,
          prazo,
          observacoes: dados.observacoes ?? null,
          etapas: trilha.etapas.map((etapa) => ({ ...etapa, ...semRegistro })),
        });
        return this.planoOu404(tx, contexto, id);
      })
      .catch(traduzirErroDoBanco);
  }

  atualizarPlano(contexto: ContextoDaUnidade, id: string, dados: AtualizarPlanoValidado): Promise<PlanoIndividual> {
    return this.repositorio.naUnidade(contexto, async (tx) => {
      const atual = await this.bloquearPlanoAtivo(tx, contexto, id);
      // O prazo é conferido com o que fica gravado: o corpo pode mudar só um dos dois.
      const inicio = dados.inicio ?? atual.inicio;
      const prazo = dados.prazo === undefined ? atual.prazo : dados.prazo;
      if (prazo && prazo < inicio) throw prazoAntesDoInicio();
      await this.repositorio.atualizarPlano(tx, contexto, id, dados);
      return this.planoOu404(tx, contexto, id);
    });
  }

  /** Arquivar encerra o plano e preserva o que foi registrado. Idempotente. */
  arquivarPlano(contexto: ContextoDaUnidade, id: string): Promise<PlanoIndividual> {
    return this.alternarArquivamentoDoPlano(contexto, id, true);
  }

  /** Desarquivar volta o plano para o andamento, se a consultora não tiver outro (409 `PLANO_EM_ANDAMENTO`). */
  desarquivarPlano(contexto: ContextoDaUnidade, id: string): Promise<PlanoIndividual> {
    return this.alternarArquivamentoDoPlano(contexto, id, false);
  }

  incluirEtapaNoPlano(contexto: ContextoDaUnidade, id: string, dados: EtapaValidada): Promise<PlanoIndividual> {
    return this.mudarEtapasDoPlano(contexto, id, (etapas) => [
      ...etapas,
      { id: randomUUID(), ...conteudoDaEtapa(dados), ...semRegistro },
    ]);
  }

  /** Muda o conteúdo da etapa só neste plano; o que a consultora registrou fica. */
  alterarEtapaDoPlano(
    contexto: ContextoDaUnidade,
    id: string,
    etapaId: string,
    dados: EtapaValidada,
  ): Promise<PlanoIndividual> {
    return this.mudarEtapasDoPlano(contexto, id, (etapas) =>
      alterarEtapa(etapas, etapaId, (atual) => ({ ...atual, ...conteudoDaEtapa(dados) })),
    );
  }

  moverEtapaDoPlano(
    contexto: ContextoDaUnidade,
    id: string,
    etapaId: string,
    posicao: number,
  ): Promise<PlanoIndividual> {
    return this.mudarEtapasDoPlano(contexto, id, (etapas) => moverEtapa(etapas, etapaId, posicao));
  }

  removerEtapaDoPlano(contexto: ContextoDaUnidade, id: string, etapaId: string): Promise<PlanoIndividual> {
    return this.mudarEtapasDoPlano(contexto, id, (etapas) => removerEtapa(etapas, etapaId));
  }

  /** "Assistiu x executou": substitui o registro da etapa (campo ausente fica vazio). */
  registrarEtapaDoPlano(
    contexto: ContextoDaUnidade,
    id: string,
    etapaId: string,
    dados: RegistrarEtapaDoPlanoValidado,
  ): Promise<PlanoIndividual> {
    recusarDataNoFuturo('assistidoEm', dados.assistidoEm);
    recusarDataNoFuturo('executadoEm', dados.executadoEm);
    return this.mudarEtapasDoPlano(contexto, id, (etapas) =>
      alterarEtapa(etapas, etapaId, (atual) => ({
        ...atual,
        assistidoEm: dados.assistidoEm ?? null,
        executadoEm: dados.executadoEm ?? null,
        observacoes: dados.observacoes ?? null,
      })),
    );
  }

  // ---------------------------------------------------------------- apoio

  private async trilhaOu404(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<Trilha> {
    const trilha = await this.repositorio.buscarTrilha(tx, contexto, id);
    if (!trilha) throw trilhaNaoEncontrada();
    return trilha;
  }

  private async planoOu404(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<PlanoIndividual> {
    const plano = await this.repositorio.buscarPlano(tx, contexto, id);
    if (!plano) throw planoNaoEncontrado();
    return plano;
  }

  private async bloquearTrilhaAtiva(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<Etapa[]> {
    const atual = await this.repositorio.bloquearTrilha(tx, contexto, id);
    if (!atual) throw trilhaNaoEncontrada();
    if (atual.arquivado) throw trilhaArquivada();
    return atual.etapas;
  }

  private async bloquearPlanoAtivo(tx: Transacao, contexto: ContextoDaUnidade, id: string) {
    const atual = await this.repositorio.bloquearPlano(tx, contexto, id);
    if (!atual) throw planoNaoEncontrado();
    if (atual.arquivado) throw planoArquivado();
    return atual;
  }

  /** Lê as etapas com a trilha travada, aplica a mudança e grava a lista inteira. */
  private mudarEtapasDaTrilha(
    contexto: ContextoDaUnidade,
    id: string,
    mudar: (etapas: Etapa[]) => Etapa[] | undefined,
  ): Promise<Trilha> {
    return this.repositorio.naUnidade(contexto, async (tx) => {
      const etapas = mudar(await this.bloquearTrilhaAtiva(tx, contexto, id));
      if (!etapas) throw etapaNaoEncontrada();
      if (etapas.length > MAXIMO_DE_ETAPAS) throw limiteDeEtapas();
      await this.repositorio.atualizarTrilha(tx, contexto, id, { etapas });
      return this.trilhaOu404(tx, contexto, id);
    });
  }

  private mudarEtapasDoPlano(
    contexto: ContextoDaUnidade,
    id: string,
    mudar: (etapas: EtapaDoPlano[]) => EtapaDoPlano[] | undefined,
  ): Promise<PlanoIndividual> {
    return this.repositorio.naUnidade(contexto, async (tx) => {
      const etapas = mudar((await this.bloquearPlanoAtivo(tx, contexto, id)).etapas);
      if (!etapas) throw etapaNaoEncontrada();
      if (etapas.length > MAXIMO_DE_ETAPAS) throw limiteDeEtapas();
      await this.repositorio.atualizarPlano(tx, contexto, id, { etapas });
      return this.planoOu404(tx, contexto, id);
    });
  }

  private alternarArquivamentoDaTrilha(contexto: ContextoDaUnidade, id: string, arquivar: boolean): Promise<Trilha> {
    return this.repositorio.naUnidade(contexto, async (tx) => {
      const atual = await this.repositorio.bloquearTrilha(tx, contexto, id);
      if (!atual) throw trilhaNaoEncontrada();
      if (atual.arquivado !== arquivar) {
        await this.repositorio.atualizarTrilha(tx, contexto, id, { arquivadoEm: arquivar ? new Date() : null });
      }
      return this.trilhaOu404(tx, contexto, id);
    });
  }

  private alternarArquivamentoDoPlano(
    contexto: ContextoDaUnidade,
    id: string,
    arquivar: boolean,
  ): Promise<PlanoIndividual> {
    return this.repositorio
      .naUnidade(contexto, async (tx) => {
        const atual = await this.repositorio.bloquearPlano(tx, contexto, id);
        if (!atual) throw planoNaoEncontrado();
        if (atual.arquivado !== arquivar) {
          await this.repositorio.atualizarPlano(tx, contexto, id, { arquivadoEm: arquivar ? new Date() : null });
        }
        return this.planoOu404(tx, contexto, id);
      })
      .catch(traduzirErroDoBanco);
  }
}
