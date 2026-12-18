/**
 * Registro dos pedidos de titulares (ADR 0032). Só a diretora registra (`titular:registrar`), com a identidade de quem
 * pediu confirmada pelo contato que já está no cadastro (o contrato exige `identidadeConfirmada: true`).
 *
 * O pedido que elimina (eliminação ou oposição aceita) faz tudo numa transação: grava o pedido, elimina a conta (se
 * veio), publica `titular.eliminacao_pedida` pela caixa de saída e grava a entrada "aceito" na lista de pedidos
 * atendidos do registro imutável. A gravação no registro é a última coisa antes do commit: se ela falha, nada fica.
 */
import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  type ExportacaoDoServico,
  type ExportarDadosDoTitularQueryValidada,
  hojeNoFuso,
  type PedidoDeTitular,
  type PessoaNoRegistro,
  PRAZO_DO_PEDIDO_EM_DIAS,
  type RegistrarPedidoDeTitularValidado,
  type RegistrarRespostaDoPedido,
  somarDias,
  TIPOS_DE_PEDIDO_QUE_ELIMINAM,
} from '@central/contratos';
import type { ContextoDaRequisicao } from '@central/nucleo/acesso';
import { Banco, type Transacao } from '@central/nucleo/banco';
import { extrairErroDoBanco, SQLSTATE } from '@central/nucleo/erros';
import { ErroDoRegistroImutavel, REGISTRO_IMUTAVEL, type RegistroImutavel } from '@central/nucleo/registro-imutavel';
import { EventosDeTitular } from './eventos-de-titular.js';
import { gerarProtocolo } from './protocolo.js';
import { type EliminacaoDaConta, type LinhaDoPedido, paraPedido, TitularesRepository } from './titulares.repository.js';

/** A lista de pedidos atendidos fica 5 anos (ADR 0032), como o próprio pedido. */
export const RETENCAO_DOS_PEDIDOS_ATENDIDOS_EM_ANOS = 5;

/** Protocolo sorteado de novo se coincidir com um existente (32^6 combinações por dia: quase nunca acontece). */
const TENTATIVAS_DE_PROTOCOLO = 3;

@Injectable()
export class TitularesService {
  private readonly logger = new Logger('Titulares');

  constructor(
    private readonly banco: Banco,
    private readonly titulares: TitularesRepository,
    private readonly eventos: EventosDeTitular,
    @Inject(REGISTRO_IMUTAVEL) private readonly registro: RegistroImutavel,
  ) {}

  listar(contexto: ContextoDaRequisicao): Promise<PedidoDeTitular[]> {
    return this.titulares.listarPedidos(contexto);
  }

  async exportar(
    contexto: ContextoDaRequisicao,
    pessoa: ExportarDadosDoTitularQueryValidada,
  ): Promise<ExportacaoDoServico> {
    const secoes = await this.titulares.exportar(contexto, pessoa);
    return { servico: 'identidade', geradoEm: new Date().toISOString(), secoes };
  }

  /**
   * "Registrar resposta" (ADR 0032): a diretora informa o dia em que enviou a resposta à titular. Só no pedido pronto:
   * o de eliminação fica pronto quando os quatro serviços concluem, e antes disso a resposta diria que os dados saíram
   * quando ainda não saíram. O dia não pode ser antes do pedido nem depois de hoje, no fuso da unidade.
   */
  registrarResposta(
    contexto: ContextoDaRequisicao,
    id: string,
    dados: RegistrarRespostaDoPedido,
  ): Promise<PedidoDeTitular> {
    return this.banco.naUnidade(contexto, async (tx) => {
      const pedido = await this.titulares.buscarParaAtualizar(tx, contexto.unidadeId, id);
      if (!pedido) {
        throw new NotFoundException({ codigo: 'PEDIDO_NAO_ENCONTRADO', message: 'Pedido não encontrado.' });
      }
      if (pedido.situacao === 'respondido') {
        throw new ConflictException({
          codigo: 'PEDIDO_JA_RESPONDIDO',
          message: 'A resposta deste pedido já foi registrada.',
        });
      }
      if (pedido.situacao !== 'pronto') {
        throw new ConflictException({
          codigo: 'PEDIDO_EM_ANDAMENTO',
          message: 'A eliminação ainda está em andamento. Registre a resposta quando o pedido ficar pronto.',
        });
      }
      if (dados.respondidoEm < hojeNoFuso(pedido.recebidoEm)) {
        throw new UnprocessableEntityException({
          codigo: 'DATA_ANTES_DO_PEDIDO',
          message: 'A resposta não pode ser de antes do pedido.',
        });
      }
      if (dados.respondidoEm > hojeNoFuso()) {
        throw new UnprocessableEntityException({
          codigo: 'DATA_NO_FUTURO',
          message: 'A data da resposta não pode estar no futuro.',
        });
      }
      return paraPedido(await this.titulares.gravarResposta(tx, contexto, id, dados.respondidoEm));
    });
  }

  async registrar(contexto: ContextoDaRequisicao, dados: RegistrarPedidoDeTitularValidado): Promise<PedidoDeTitular> {
    for (let tentativa = 1; ; tentativa++) {
      try {
        return await this.registrarComProtocoloNovo(contexto, dados);
      } catch (erro) {
        if (tentativa < TENTATIVAS_DE_PROTOCOLO && ehProtocoloRepetido(erro)) continue;
        throw erro;
      }
    }
  }

  private async registrarComProtocoloNovo(
    contexto: ContextoDaRequisicao,
    dados: RegistrarPedidoDeTitularValidado,
  ): Promise<PedidoDeTitular> {
    const hoje = hojeNoFuso();
    const elimina = TIPOS_DE_PEDIDO_QUE_ELIMINAM.includes(dados.tipo);
    const pessoa: PessoaNoRegistro = {
      consultoraId: dados.pessoa.consultoraId ?? null,
      potencialId: dados.pessoa.potencialId ?? null,
      clienteId: dados.pessoa.clienteId ?? null,
      contaId: dados.pessoa.contaId ?? null,
    };

    let eliminacaoDaConta: EliminacaoDaConta | undefined;
    const linha = await this.banco.naUnidade(contexto, async (tx) => {
      if (pessoa.contaId) await this.conferirConta(tx, contexto, pessoa.contaId, elimina);
      const pedido = await this.titulares.inserirPedido(tx, contexto, {
        protocolo: gerarProtocolo(hoje),
        tipo: dados.tipo,
        pessoa,
        // O pedido de acesso já está pronto: a exportação é montada na hora, na web.
        situacao: elimina ? 'em_andamento' : 'pronto',
        prazoEm: somarDias(hoje, PRAZO_DO_PEDIDO_EM_DIAS),
      });
      if (elimina) {
        if (pessoa.contaId) {
          eliminacaoDaConta = await this.titulares.eliminarConta(tx, contexto.unidadeId, pedido.id, pessoa.contaId);
        }
        await this.eventos.registrarEliminacaoPedida(tx, contexto.unidadeId, {
          pedidoId: pedido.id,
          protocolo: pedido.protocolo,
          motivo: dados.tipo === 'oposicao' ? 'oposicao' : 'eliminacao',
          pessoa,
        });
        await this.gravarAceite(pedido, pessoa);
      }
      return pedido;
    });

    if (elimina) this.eventos.avisar();
    this.logger.log('Pedido de titular registrado', {
      pedidoId: linha.id,
      unidadeId: linha.unidadeId,
      tipo: linha.tipo,
      ...(eliminacaoDaConta ? { conta: eliminacaoDaConta } : {}),
    });
    return paraPedido(linha);
  }

  /**
   * A conta precisa ser desta unidade: a de outra unidade é de outro controlador. E a diretora não elimina a própria
   * conta por aqui: ficaria sem acesso no meio do pedido, e a unidade, sem quem responda por ela.
   */
  private async conferirConta(
    tx: Transacao,
    contexto: ContextoDaRequisicao,
    contaId: string,
    elimina: boolean,
  ): Promise<void> {
    if (!(await this.titulares.contaEhDaUnidade(tx, contexto.unidadeId, contaId))) {
      throw new UnprocessableEntityException({
        codigo: 'CONTA_INVALIDA',
        message: 'A conta escolhida não é desta unidade.',
      });
    }
    if (elimina && contaId === contexto.usuarioId) {
      throw new UnprocessableEntityException({
        codigo: 'CONTA_PROPRIA',
        message: 'A sua própria conta não pode ser eliminada por um pedido de titular.',
      });
    }
  }

  /**
   * Entrada "aceito" na lista de pedidos atendidos (ADR 0032), ainda dentro da transação: se o registro não grava, o
   * pedido não é registrado e a conta não é apagada. A chave é fixa (`<protocolo>-aceito`): a mesma gravação repetida
   * não vira outra entrada. Se o commit falhar depois daqui, a entrada fica sem pedido no banco; a restauração refaz a
   * eliminação dela também, o que é o que a diretora pediu.
   */
  private async gravarAceite(pedido: LinhaDoPedido, pessoa: PessoaNoRegistro): Promise<void> {
    const retencaoAte = new Date(pedido.recebidoEm);
    retencaoAte.setUTCFullYear(retencaoAte.getUTCFullYear() + RETENCAO_DOS_PEDIDOS_ATENDIDOS_EM_ANOS);
    try {
      await this.registro.gravarUmaVez(
        'pedidos-atendidos',
        {
          fase: 'aceito',
          protocolo: pedido.protocolo,
          pedidoId: pedido.id,
          tipo: pedido.tipo,
          unidadeId: pedido.unidadeId,
          consultoraId: pessoa.consultoraId,
          potencialId: pessoa.potencialId,
          clienteId: pessoa.clienteId,
          contaId: pessoa.contaId,
          aceitoEm: pedido.recebidoEm.toISOString(),
        },
        { retencaoAte, momento: pedido.recebidoEm, identificador: `${pedido.protocolo}-aceito` },
      );
    } catch (erro) {
      if (!(erro instanceof ErroDoRegistroImutavel)) throw erro;
      this.logger.error('Registro imutável indisponível no pedido de titular', {
        pedidoId: pedido.id,
        status: erro.status,
        codigo: erro.codigo,
      });
      throw new ServiceUnavailableException({ codigo: 'INDISPONIVEL', message: 'Serviço indisponível.' });
    }
  }
}

function ehProtocoloRepetido(erro: unknown): boolean {
  const doBanco = extrairErroDoBanco(erro);
  return doBanco?.codigo === SQLSTATE.VIOLACAO_DE_UNICIDADE && doBanco.restricao === 'pedido_de_titular_protocolo_un';
}
