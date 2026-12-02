/**
 * Regras das tarefas (docs/servicos/execucao.md#tarefas).
 *
 * - Sem responsável informado, a tarefa é de quem cria (pessoa do token).
 * - Tarefa concluída ou cancelada é somente leitura: para mudar, reabra (o histórico guarda cada passo).
 * - Concluir registra o resultado e o dia; o dia não pode ser no futuro (sem dia, vale hoje no fuso da unidade).
 * - Cada alteração bloqueia a linha na transação: duas pessoas mexendo na mesma tarefa vão uma de cada vez.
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
} from '@central/contratos';
import type { ContextoDaUnidade, Transacao } from '@central/nucleo/banco';
import { TarefasRepository } from './tarefas.repository.js';

const naoEncontrada = () =>
  new NotFoundException({ codigo: 'TAREFA_NAO_ENCONTRADA', message: 'Tarefa não encontrada.' });

const encerrada = (estado: EstadoDaTarefa) =>
  new ConflictException({
    codigo: 'TAREFA_ENCERRADA',
    message: `Esta tarefa está ${estado === 'concluida' ? 'concluída' : 'cancelada'}. Reabra para alterá-la.`,
  });

const estaAberta = (estado: EstadoDaTarefa) => (ESTADOS_ABERTOS as readonly string[]).includes(estado);

@Injectable()
export class TarefasService {
  constructor(private readonly repositorio: TarefasRepository) {}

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
    const responsavelId = dados.responsavelId === undefined ? contexto.usuarioId : dados.responsavelId;
    return this.repositorio.naUnidade(contexto, (tx) =>
      this.repositorio.inserir(tx, contexto, { ...dados, responsavelId }),
    );
  }

  atualizar(contexto: ContextoDaUnidade, id: string, dados: AtualizarTarefaValidada): Promise<Tarefa> {
    return this.repositorio.naUnidade(contexto, async (tx) => {
      await this.bloquearAberta(tx, contexto, id);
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
      await this.bloquearAberta(tx, contexto, id);
      const concluida = await this.repositorio.concluir(tx, contexto, id, {
        resultado: dados.resultado ?? null,
        concluidaEm,
      });
      if (!concluida) throw naoEncontrada();
      return concluida;
    });
  }

  /** Reabrir uma tarefa já aberta não muda nada (idempotente). */
  reabrir(contexto: ContextoDaUnidade, id: string): Promise<Tarefa> {
    return this.repositorio.naUnidade(contexto, async (tx) => {
      const estado = await this.repositorio.bloquear(tx, contexto, id);
      if (!estado) throw naoEncontrada();
      const tarefa = estaAberta(estado)
        ? await this.repositorio.buscar(tx, contexto, id)
        : await this.repositorio.reabrir(tx, contexto, id);
      if (!tarefa) throw naoEncontrada();
      return tarefa;
    });
  }

  private async bloquearAberta(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<void> {
    const estado = await this.repositorio.bloquear(tx, contexto, id);
    if (!estado) throw naoEncontrada();
    if (!estaAberta(estado)) throw encerrada(estado);
  }
}
