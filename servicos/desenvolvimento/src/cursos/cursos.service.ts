/**
 * Regras da Universidade MK (docs/servicos/desenvolvimento.md e ADR 0026).
 *
 * - O catálogo é da unidade e começa vazio. Os 7 cursos oficiais entram quando a unidade pede, e só os que faltam
 *   (pelo título, sem diferença de maiúsculas): pedir de novo não duplica nada.
 * - Título é único na unidade, arquivados inclusive; a unidade tem no máximo MAXIMO_DE_CURSOS_POR_UNIDADE cursos.
 * - Curso arquivado é somente leitura: para mudar o curso ou registrar status, desarquive.
 * - Concluído leva o dia da conclusão; o dia não pode ser no futuro (sem dia, vale hoje no fuso da unidade).
 * - A consultora é só um ID (ADR 0021): este serviço não sabe se ela existe ou está arquivada. A tela parte da
 *   lista da equipe, e cada unidade só enxerga os próprios registros (RLS).
 */
import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import {
  CURSOS_OFICIAIS,
  hojeNoFuso,
  MAXIMO_DE_CURSOS_POR_UNIDADE,
  type AtualizarCursoValidado,
  type CriarCursoValidado,
  type Curso,
  type InclusaoDosCursosOficiais,
  type ListarCursosQueryValidada,
  type RegistrarCursoValidado,
  type RegistroDeCurso,
  type ResumoDosCursos,
} from '@central/contratos';
import type { ContextoDaUnidade, Transacao } from '@central/nucleo/banco';
import { extrairErroDoBanco, SQLSTATE } from '@central/nucleo/erros';
import { CursosRepository } from './cursos.repository.js';

const naoEncontrado = () => new NotFoundException({ codigo: 'CURSO_NAO_ENCONTRADO', message: 'Curso não encontrado.' });

const arquivado = () =>
  new ConflictException({
    codigo: 'CURSO_ARQUIVADO',
    message: 'Este curso está arquivado. Desarquive para alterá-lo.',
  });

const limiteAtingido = () =>
  new ConflictException({
    codigo: 'LIMITE_DE_CURSOS',
    message: `A unidade pode ter no máximo ${MAXIMO_DE_CURSOS_POR_UNIDADE} cursos, arquivados inclusive.`,
  });

/** Traduz a violação do título único para uma mensagem útil (sem expor dados nem SQL). */
export function traduzirErroDeGravacao(erro: unknown): never {
  const erroDoBanco = extrairErroDoBanco(erro);
  if (erroDoBanco?.codigo === SQLSTATE.VIOLACAO_DE_UNICIDADE && erroDoBanco.restricao === 'curso_titulo_un') {
    throw new ConflictException({
      codigo: 'CURSO_DUPLICADO',
      message: 'Já existe um curso com este título nesta unidade (veja também os arquivados).',
    });
  }
  throw erro;
}

@Injectable()
export class CursosService {
  constructor(private readonly repositorio: CursosRepository) {}

  listar(contexto: ContextoDaUnidade, filtros: ListarCursosQueryValidada): Promise<Curso[]> {
    return this.repositorio.naUnidade(contexto, (tx) => this.repositorio.listar(tx, contexto, filtros));
  }

  resumo(contexto: ContextoDaUnidade): Promise<ResumoDosCursos> {
    return this.repositorio.naUnidade(contexto, (tx) => this.repositorio.resumo(tx, contexto));
  }

  async buscar(contexto: ContextoDaUnidade, id: string): Promise<Curso> {
    // Curso de outra unidade é invisível (RLS): 404, igual a um ID inexistente.
    const encontrado = await this.repositorio.naUnidade(contexto, (tx) => this.repositorio.buscar(tx, contexto, id));
    if (!encontrado) throw naoEncontrado();
    return encontrado;
  }

  criar(contexto: ContextoDaUnidade, dados: CriarCursoValidado): Promise<Curso> {
    return this.repositorio
      .naUnidade(contexto, async (tx) => {
        await this.repositorio.travarCatalogo(tx, contexto);
        const titulos = await this.repositorio.titulos(tx, contexto);
        if (titulos.length >= MAXIMO_DE_CURSOS_POR_UNIDADE) throw limiteAtingido();
        return this.repositorio.inserir(tx, contexto, dados);
      })
      .catch(traduzirErroDeGravacao);
  }

  /** Inclui os cursos oficiais que faltam, na ordem do PDF. Idempotente: com todos presentes, não inclui nada. */
  incluirOficiais(contexto: ContextoDaUnidade): Promise<InclusaoDosCursosOficiais> {
    return this.repositorio.naUnidade(contexto, async (tx) => {
      await this.repositorio.travarCatalogo(tx, contexto);
      const titulos = new Set(await this.repositorio.titulos(tx, contexto));
      const faltantes = CURSOS_OFICIAIS.filter((oficial) => !titulos.has(oficial.titulo.toLowerCase()));
      if (titulos.size + faltantes.length > MAXIMO_DE_CURSOS_POR_UNIDADE) throw limiteAtingido();
      const incluidos: Curso[] = [];
      // Um de cada vez: a transação tem uma conexão só.
      for (const oficial of faltantes) {
        incluidos.push(await this.repositorio.inserir(tx, contexto, oficial));
      }
      return { incluidos };
    });
  }

  atualizar(contexto: ContextoDaUnidade, id: string, dados: AtualizarCursoValidado): Promise<Curso> {
    return this.repositorio
      .naUnidade(contexto, async (tx) => {
        await this.bloquearAtivo(tx, contexto, id, 'update');
        const atualizado = await this.repositorio.atualizar(tx, contexto, id, dados);
        if (!atualizado) throw naoEncontrado();
        return atualizado;
      })
      .catch(traduzirErroDeGravacao);
  }

  /** Arquivar tira o curso do catálogo e preserva os registros. Idempotente. */
  arquivar(contexto: ContextoDaUnidade, id: string): Promise<Curso> {
    return this.alternarArquivamento(contexto, id, true);
  }

  desarquivar(contexto: ContextoDaUnidade, id: string): Promise<Curso> {
    return this.alternarArquivamento(contexto, id, false);
  }

  registrar(
    contexto: ContextoDaUnidade,
    cursoId: string,
    consultoraId: string,
    dados: RegistrarCursoValidado,
  ): Promise<RegistroDeCurso> {
    const hoje = hojeNoFuso();
    const concluidoEm = dados.status === 'concluido' ? (dados.concluidoEm ?? hoje) : null;
    // Datas AAAA-MM-DD comparam certo como texto.
    if (concluidoEm && concluidoEm > hoje) {
      throw new UnprocessableEntityException({
        codigo: 'DATA_NO_FUTURO',
        message: 'A conclusão não pode ter data no futuro.',
        erros: [{ campo: 'concluidoEm', mensagem: 'Use a data de hoje ou uma data passada.' }],
      });
    }
    return this.repositorio.naUnidade(contexto, async (tx) => {
      await this.bloquearAtivo(tx, contexto, cursoId, 'share');
      return this.repositorio.registrar(tx, contexto, cursoId, consultoraId, {
        status: dados.status,
        concluidoEm,
        observacoes: dados.observacoes ?? null,
      });
    });
  }

  registrosDoCurso(
    contexto: ContextoDaUnidade,
    cursoId: string,
    consultoraIds: readonly string[],
  ): Promise<RegistroDeCurso[]> {
    return this.repositorio.naUnidade(contexto, async (tx) => {
      if (!(await this.repositorio.bloquear(tx, contexto, cursoId, 'share'))) throw naoEncontrado();
      return this.repositorio.registrosDoCurso(tx, contexto, cursoId, consultoraIds);
    });
  }

  registrosDaConsultora(contexto: ContextoDaUnidade, consultoraId: string): Promise<RegistroDeCurso[]> {
    return this.repositorio.naUnidade(contexto, (tx) =>
      this.repositorio.registrosDaConsultora(tx, contexto, consultoraId),
    );
  }

  private alternarArquivamento(contexto: ContextoDaUnidade, id: string, arquivar: boolean): Promise<Curso> {
    return this.repositorio.naUnidade(contexto, async (tx) => {
      const atual = await this.repositorio.bloquear(tx, contexto, id, 'update');
      if (!atual) throw naoEncontrado();
      const curso =
        atual.arquivado === arquivar
          ? await this.repositorio.buscar(tx, contexto, id)
          : await this.repositorio.atualizar(tx, contexto, id, { arquivadoEm: arquivar ? new Date() : null });
      if (!curso) throw naoEncontrado();
      return curso;
    });
  }

  private async bloquearAtivo(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
    modo: 'update' | 'share',
  ): Promise<void> {
    const atual = await this.repositorio.bloquear(tx, contexto, id, modo);
    if (!atual) throw naoEncontrado();
    if (atual.arquivado) throw arquivado();
  }
}
