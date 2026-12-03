/**
 * Regras da agenda (docs/servicos/execucao.md#agenda).
 *
 * - Sem responsável informado, o compromisso é de quem cria (pessoa do token).
 * - Compromisso cancelado é somente leitura: para mudar, reative (o histórico guarda cada passo).
 * - Cada alteração bloqueia a linha na transação: duas pessoas mexendo no mesmo compromisso vão uma de cada vez.
 */
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  AtualizarCompromissoValidado,
  Compromisso,
  CriarCompromissoValidado,
  ListarCompromissosQueryValidada,
  Pagina,
} from '@central/contratos';
import type { ContextoDaUnidade } from '@central/nucleo/banco';
import { AgendaRepository } from './agenda.repository.js';

const naoEncontrado = () =>
  new NotFoundException({ codigo: 'COMPROMISSO_NAO_ENCONTRADO', message: 'Compromisso não encontrado.' });

const cancelado = () =>
  new ConflictException({
    codigo: 'COMPROMISSO_CANCELADO',
    message: 'Este compromisso está cancelado. Reative para alterá-lo.',
  });

@Injectable()
export class AgendaService {
  constructor(private readonly repositorio: AgendaRepository) {}

  listar(contexto: ContextoDaUnidade, filtros: ListarCompromissosQueryValidada): Promise<Pagina<Compromisso>> {
    return this.repositorio.naUnidade(contexto, (tx) => this.repositorio.listar(tx, contexto, filtros));
  }

  async buscar(contexto: ContextoDaUnidade, id: string): Promise<Compromisso> {
    // Compromisso de outra unidade é invisível (RLS): 404, igual a um ID inexistente.
    const encontrado = await this.repositorio.naUnidade(contexto, (tx) => this.repositorio.buscar(tx, contexto, id));
    if (!encontrado) throw naoEncontrado();
    return encontrado;
  }

  criar(contexto: ContextoDaUnidade, dados: CriarCompromissoValidado): Promise<Compromisso> {
    const responsavelId = dados.responsavelId === undefined ? contexto.usuarioId : dados.responsavelId;
    return this.repositorio.naUnidade(contexto, (tx) =>
      this.repositorio.inserir(tx, contexto, { ...dados, responsavelId }),
    );
  }

  atualizar(contexto: ContextoDaUnidade, id: string, dados: AtualizarCompromissoValidado): Promise<Compromisso> {
    return this.repositorio.naUnidade(contexto, async (tx) => {
      const estado = await this.repositorio.bloquear(tx, contexto, id);
      if (!estado) throw naoEncontrado();
      if (estado === 'cancelado') throw cancelado();
      const atualizado = await this.repositorio.atualizar(tx, contexto, id, dados);
      if (!atualizado) throw naoEncontrado();
      return atualizado;
    });
  }

  /** Reativar um compromisso que já está agendado não muda nada (idempotente). */
  reativar(contexto: ContextoDaUnidade, id: string): Promise<Compromisso> {
    return this.repositorio.naUnidade(contexto, async (tx) => {
      const estado = await this.repositorio.bloquear(tx, contexto, id);
      if (!estado) throw naoEncontrado();
      const compromisso =
        estado === 'cancelado'
          ? await this.repositorio.reativar(tx, contexto, id)
          : await this.repositorio.buscar(tx, contexto, id);
      if (!compromisso) throw naoEncontrado();
      return compromisso;
    });
  }
}
