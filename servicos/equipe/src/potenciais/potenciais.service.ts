/**
 * Regras do funil de potenciais (docs/servicos/equipe.md#potenciais).
 *
 * - Potencial convertido (etapa "início") é somente leitura: o início já foi confirmado e contado.
 * - Contato não pode ter data no futuro; sem data, vale hoje no fuso da unidade.
 * - Conversão: numa ÚNICA transação, com o potencial bloqueado, cria a consultora com os dados do
 *   potencial (ou vincula uma já cadastrada), marca o início e grava os eventos. Ou tudo acontece, ou nada.
 */
import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import {
  EVENTOS_DE_CONSULTORA,
  hojeNoFuso,
  type AtualizarPotencialValidado,
  type ConversaoDePotencial,
  type ConverterPotencialValidado,
  type CriarPotencialValidado,
  type Interacao,
  type ListarPotenciaisQueryValidada,
  type Pagina,
  type Potencial,
  type RegistrarContatoValidado,
  type ResumoPotenciais,
} from '@central/contratos';
import type { ContextoDaUnidade, Transacao } from '@central/nucleo/banco';
import { extrairErroDoBanco, SQLSTATE } from '@central/nucleo/erros';
import { ConsultorasRepository } from '../consultoras/consultoras.repository.js';
import { traduzirErroDeGravacao as traduzirErroDeConsultora } from '../consultoras/consultoras.service.js';
import { EventosDeConsultora } from '../consultoras/eventos-de-consultora.js';
import { EventosDePotencial } from './eventos-de-potencial.js';
import { PotenciaisRepository, type PotencialParaAlterar } from './potenciais.repository.js';

const naoEncontrado = () =>
  new NotFoundException({ codigo: 'POTENCIAL_NAO_ENCONTRADO', message: 'Potencial não encontrado.' });

const jaConvertido = () =>
  new ConflictException({
    codigo: 'POTENCIAL_JA_CONVERTIDO',
    message: 'Este potencial já virou consultora. Altere os dados no cadastro da consultora.',
  });

/** Traduz violações de restrição do banco (sem expor dados nem SQL). */
function traduzirErroDeGravacao(erro: unknown): never {
  const erroDoBanco = extrairErroDoBanco(erro);
  if (
    erroDoBanco?.codigo === SQLSTATE.VIOLACAO_DE_CHAVE_ESTRANGEIRA &&
    erroDoBanco.restricao === 'potencial_iniciadora_fk'
  ) {
    throw new UnprocessableEntityException({
      codigo: 'INICIADORA_INVALIDA',
      message: 'A iniciadora informada não existe nesta unidade.',
    });
  }
  if (erroDoBanco?.codigo === SQLSTATE.VIOLACAO_DE_UNICIDADE && erroDoBanco.restricao === 'potencial_consultora_un') {
    throw new ConflictException({
      codigo: 'CONSULTORA_JA_VINCULADA',
      message: 'Esta consultora já está vinculada a outro potencial.',
    });
  }
  // Código MK duplicado ou iniciadora inválida ao criar a consultora na conversão.
  return traduzirErroDeConsultora(erro);
}

@Injectable()
export class PotenciaisService {
  constructor(
    private readonly repositorio: PotenciaisRepository,
    private readonly consultoras: ConsultorasRepository,
    private readonly eventosDeConsultora: EventosDeConsultora,
    private readonly eventos: EventosDePotencial,
  ) {}

  listar(contexto: ContextoDaUnidade, filtros: ListarPotenciaisQueryValidada): Promise<Pagina<Potencial>> {
    return this.repositorio.naUnidade(contexto, (tx) => this.repositorio.listar(tx, contexto, filtros));
  }

  resumo(contexto: ContextoDaUnidade): Promise<ResumoPotenciais> {
    return this.repositorio.naUnidade(contexto, (tx) => this.repositorio.resumo(tx, contexto));
  }

  async buscar(contexto: ContextoDaUnidade, id: string): Promise<Potencial> {
    // Potencial de outra unidade é invisível (RLS): 404, igual a um ID inexistente.
    const encontrado = await this.repositorio.naUnidade(contexto, (tx) => this.repositorio.buscar(tx, contexto, id));
    if (!encontrado) throw naoEncontrado();
    return encontrado;
  }

  criar(contexto: ContextoDaUnidade, dados: CriarPotencialValidado): Promise<Potencial> {
    return this.repositorio
      .naUnidade(contexto, (tx) => this.repositorio.inserir(tx, contexto, dados))
      .catch(traduzirErroDeGravacao);
  }

  async atualizar(contexto: ContextoDaUnidade, id: string, dados: AtualizarPotencialValidado): Promise<Potencial> {
    const atualizado = await this.repositorio
      .naUnidade(contexto, async (tx) => {
        await this.bloquearEmAndamento(tx, contexto, id);
        return this.repositorio.atualizar(tx, contexto, id, dados);
      })
      .catch(traduzirErroDeGravacao);
    if (!atualizado) throw naoEncontrado();
    return atualizado;
  }

  async registrarContato(contexto: ContextoDaUnidade, id: string, dados: RegistrarContatoValidado): Promise<Interacao> {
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
    return this.repositorio.naUnidade(contexto, async (tx) => {
      await this.bloquearEmAndamento(tx, contexto, id);
      return this.repositorio.registrarContato(tx, contexto, id, { ...dados, ocorridoEm });
    });
  }

  async interacoes(contexto: ContextoDaUnidade, id: string): Promise<Interacao[]> {
    return this.repositorio.naUnidade(contexto, async (tx) => {
      if (!(await this.repositorio.buscar(tx, contexto, id))) throw naoEncontrado();
      return this.repositorio.interacoes(tx, contexto, id);
    });
  }

  async converter(
    contexto: ContextoDaUnidade,
    id: string,
    dados: ConverterPotencialValidado,
  ): Promise<ConversaoDePotencial> {
    const resultado = await this.repositorio
      .naUnidade(contexto, async (tx) => {
        const atual = await this.bloquearEmAndamento(tx, contexto, id);

        const consultora =
          dados.modo === 'criar'
            ? await this.consultoras.inserir(tx, contexto, {
                // "Sem repetir o cadastro": nome e contato vêm do potencial.
                nome: atual.nome,
                telefone: atual.telefone,
                email: atual.email,
                codigoMk: dados.codigoMk ?? null,
                dataInicio: dados.dataInicio ?? hojeNoFuso(),
                iniciadoraId: dados.iniciadoraId !== undefined ? dados.iniciadoraId : atual.iniciadoraId,
              })
            : await this.consultoras.buscar(tx, contexto, dados.consultoraId);
        if (!consultora) {
          throw new UnprocessableEntityException({
            codigo: 'CONSULTORA_INVALIDA',
            message: 'A consultora informada não existe nesta unidade.',
          });
        }
        if (dados.modo === 'criar') {
          await this.eventosDeConsultora.registrar(tx, EVENTOS_DE_CONSULTORA.criada, contexto.unidadeId, consultora);
        }

        await this.repositorio.marcarConvertido(tx, contexto, id, consultora.id);
        const potencial = await this.repositorio.buscar(tx, contexto, id);
        if (!potencial?.convertidoEm) throw new Error('Potencial convertido não foi encontrado na mesma transação.');

        await this.eventos.convertido(tx, contexto.unidadeId, {
          potencialId: potencial.id,
          consultoraId: consultora.id,
          consultoraCriada: dados.modo === 'criar',
          dataInicio: consultora.dataInicio,
          convertidoEm: potencial.convertidoEm,
        });
        return { potencial, consultora };
      })
      .catch(traduzirErroDeGravacao);
    this.eventos.avisar();
    return resultado;
  }

  /** Bloqueia o potencial na transação; 404 se não existe na unidade, 409 se já foi convertido. */
  private async bloquearEmAndamento(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
  ): Promise<PotencialParaAlterar> {
    const atual = await this.repositorio.bloquear(tx, contexto, id);
    if (!atual) throw naoEncontrado();
    if (atual.etapa === 'inicio') throw jaConvertido();
    return atual;
  }
}
