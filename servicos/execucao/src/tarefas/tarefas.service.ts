/**
 * Regras das tarefas (docs/servicos/execucao.md#tarefas).
 *
 * - Sem responsável informado, a tarefa é de quem cria (pessoa do token), a não ser que a responsável seja uma
 *   consultora.
 * - Tarefa concluída ou cancelada é somente leitura: para mudar, reabra (o histórico guarda cada passo).
 * - Concluir registra o resultado e o dia; o dia não pode ser no futuro (sem dia, vale hoje no fuso da unidade).
 * - Cada alteração bloqueia a linha na transação: duas pessoas mexendo na mesma tarefa vão uma de cada vez.
 * - Etapa do passo a passo (tarefa com `aplicacaoDeRoteiroId`): a aplicação é travada antes da tarefa, na mesma ordem
 *   do cancelamento. A etapa não muda de vínculo nem é cancelada sozinha (409 `ETAPA_DO_ROTEIRO`); concluir a última
 *   em aberto conclui o passo a passo, e reabrir uma etapa o reabre. Etapa de passo a passo cancelado não reabre (409
 *   `APLICACAO_CANCELADA`).
 */
import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import {
  ESTADOS_ABERTOS,
  hojeNoFuso,
  type AtualizarTarefaValidada,
  type ConcluirTarefaValidada,
  type CriarTarefaValidada,
  type EstadoDaTarefa,
  type ListarTarefasQueryValidada,
  type Pagina,
  type ResumoTarefas,
  type Tarefa,
  type Vinculo,
} from '@central/contratos';
import type { ContextoDaUnidade, Transacao } from '@central/nucleo/banco';
import type { AplicacaoTravada } from '../roteiros/roteiros.repository.js';
import { RoteirosService, traduzirErroDoRoteiro } from '../roteiros/roteiros.service.js';
import { TarefasRepository } from './tarefas.repository.js';

const naoEncontrada = () =>
  new NotFoundException({ codigo: 'TAREFA_NAO_ENCONTRADA', message: 'Tarefa não encontrada.' });

const encerrada = (estado: EstadoDaTarefa) =>
  new ConflictException({
    codigo: 'TAREFA_ENCERRADA',
    message: `Esta tarefa está ${estado === 'concluida' ? 'concluída' : 'cancelada'}. Reabra para alterá-la.`,
  });

const estaAberta = (estado: EstadoDaTarefa) => (ESTADOS_ABERTOS as readonly string[]).includes(estado);

const etapaDoRoteiro = (message: string) => new ConflictException({ codigo: 'ETAPA_DO_ROTEIRO', message });

const mesmoVinculo = (a: Vinculo | null, b: Vinculo | null) => a?.tipo === b?.tipo && a?.id === b?.id;

/** A aplicação do passo a passo de uma etapa, já travada. */
interface AplicacaoDaEtapa {
  id: string;
  travada: AplicacaoTravada;
}

@Injectable()
export class TarefasService {
  constructor(
    private readonly repositorio: TarefasRepository,
    private readonly roteiros: RoteirosService,
  ) {}

  listar(contexto: ContextoDaUnidade, filtros: ListarTarefasQueryValidada): Promise<Pagina<Tarefa>> {
    return this.repositorio.naUnidade(contexto, (tx) => this.repositorio.listar(tx, contexto, filtros));
  }

  resumo(contexto: ContextoDaUnidade): Promise<ResumoTarefas> {
    return this.repositorio.naUnidade(contexto, (tx) => this.repositorio.resumo(tx, contexto));
  }

  async buscar(contexto: ContextoDaUnidade, id: string): Promise<Tarefa> {
    // Tarefa de outra unidade é invisível (RLS): 404, igual a um ID inexistente.
    const encontrada = await this.repositorio.naUnidade(contexto, (tx) => this.repositorio.buscar(tx, contexto, id));
    if (!encontrada) throw naoEncontrada();
    return encontrada;
  }

  criar(contexto: ContextoDaUnidade, dados: CriarTarefaValidada): Promise<Tarefa> {
    // Sem responsável, é de quem cria; com a consultora como responsável, fica sem a pessoa com acesso.
    const responsavelId =
      dados.responsavelId === undefined
        ? dados.responsavelConsultoraId
          ? null
          : contexto.usuarioId
        : dados.responsavelId;
    return this.repositorio.naUnidade(contexto, (tx) =>
      this.repositorio.inserir(tx, contexto, { ...dados, responsavelId }),
    );
  }

  atualizar(contexto: ContextoDaUnidade, id: string, dados: AtualizarTarefaValidada): Promise<Tarefa> {
    return this.repositorio.naUnidade(contexto, async (tx) => {
      const aplicacao = await this.travarAplicacao(tx, contexto, id);
      await this.bloquearAberta(tx, contexto, id);
      if (aplicacao && dados.estado === 'cancelada') {
        throw etapaDoRoteiro(
          'Uma etapa do passo a passo só é cancelada junto com ele. Cancele o passo a passo da pessoa.',
        );
      }
      if (aplicacao && dados.vinculo !== undefined && !mesmoVinculo(dados.vinculo, aplicacao.travada.vinculo)) {
        throw etapaDoRoteiro('A etapa de um passo a passo fica ligada à pessoa a quem ele foi aplicado.');
      }
      const atualizada = await this.repositorio.atualizar(tx, contexto, id, dados);
      if (!atualizada) throw naoEncontrada();
      return atualizada;
    });
  }

  concluir(contexto: ContextoDaUnidade, id: string, dados: ConcluirTarefaValidada): Promise<Tarefa> {
    const hoje = hojeNoFuso();
    const concluidaEm = dados.concluidaEm ?? hoje;
    // Datas AAAA-MM-DD comparam certo como texto.
    if (concluidaEm > hoje) {
      throw new UnprocessableEntityException({
        codigo: 'DATA_NO_FUTURO',
        message: 'A conclusão não pode ter data no futuro.',
        erros: [{ campo: 'concluidaEm', mensagem: 'Use a data de hoje ou uma data passada.' }],
      });
    }
    return this.repositorio.naUnidade(contexto, async (tx) => {
      const aplicacao = await this.travarAplicacao(tx, contexto, id);
      await this.bloquearAberta(tx, contexto, id);
      const concluida = await this.repositorio.concluir(tx, contexto, id, {
        resultado: dados.resultado ?? null,
        concluidaEm,
      });
      if (!concluida) throw naoEncontrada();
      if (aplicacao) await this.roteiros.atualizarAndamento(tx, contexto, aplicacao.id, aplicacao.travada);
      return concluida;
    });
  }

  /** Reabrir uma tarefa já aberta não muda nada (idempotente). */
  reabrir(contexto: ContextoDaUnidade, id: string): Promise<Tarefa> {
    return this.repositorio
      .naUnidade(contexto, async (tx) => {
        const aplicacao = await this.travarAplicacao(tx, contexto, id);
        const estado = await this.repositorio.bloquear(tx, contexto, id);
        if (!estado) throw naoEncontrada();
        if (estaAberta(estado)) {
          const aberta = await this.repositorio.buscar(tx, contexto, id);
          if (!aberta) throw naoEncontrada();
          return aberta;
        }
        if (aplicacao?.travada.estado === 'cancelada') {
          throw new ConflictException({
            codigo: 'APLICACAO_CANCELADA',
            message: 'Este passo a passo foi cancelado: as etapas dele não reabrem. Aplique o roteiro de novo.',
          });
        }
        const reaberta = await this.repositorio.reabrir(tx, contexto, id);
        if (!reaberta) throw naoEncontrada();
        if (aplicacao) await this.roteiros.atualizarAndamento(tx, contexto, aplicacao.id, aplicacao.travada);
        return reaberta;
      })
      .catch(traduzirErroDoRoteiro);
  }

  /**
   * Se a tarefa é etapa de um passo a passo, trava a aplicação dele ANTES da tarefa (a mesma ordem do cancelamento,
   * que trava a aplicação e depois as tarefas). Tarefa que não existe na unidade: 404.
   */
  private async travarAplicacao(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
  ): Promise<AplicacaoDaEtapa | null> {
    const aplicacaoId = await this.repositorio.aplicacaoDaTarefa(tx, contexto, id);
    if (aplicacaoId === undefined) throw naoEncontrada();
    if (aplicacaoId === null) return null;
    return { id: aplicacaoId, travada: await this.roteiros.bloquearAplicacao(tx, contexto, aplicacaoId) };
  }

  private async bloquearAberta(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<void> {
    const estado = await this.repositorio.bloquear(tx, contexto, id);
    if (!estado) throw naoEncontrada();
    if (!estaAberta(estado)) throw encerrada(estado);
  }
}
