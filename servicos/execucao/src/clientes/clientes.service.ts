/**
 * Regras das clientes (docs/servicos/execucao.md#clientes e ADR 0030).
 *
 * - Cliente arquivada é somente leitura: para mudar a ficha, desarquive. A revogação do consentimento vale sempre,
 *   mesmo arquivada; a concessão, não.
 * - O consentimento de ofertas é um registro só de acréscimo. O texto da concessão é montado aqui, com o nome
 *   configurado na unidade; sem esse nome, não há concessão. A data informada nunca fica no futuro nem antes do
 *   último registro. Registrar a situação que já vale não muda nada e é recusado (409).
 * - Cada alteração bloqueia a linha da cliente na transação: duas pessoas mexendo na mesma ficha vão uma de cada vez.
 */
import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import {
  formatarDia,
  hojeNoFuso,
  textoDoConsentimentoDeOfertas,
  type AtualizarClienteValidado,
  type Cliente,
  type ConfiguracaoDeClientes,
  type ConsentimentoDeOfertas,
  type CriarClienteValidado,
  type ListarClientesQueryValidada,
  type Pagina,
  type RegistrarConsentimentoDeOfertasValidado,
} from '@central/contratos';
import type { ContextoDaUnidade, Transacao } from '@central/nucleo/banco';
import { ClientesRepository, type ConfiguracaoLida } from './clientes.repository.js';

const naoEncontrada = () =>
  new NotFoundException({ codigo: 'CLIENTE_NAO_ENCONTRADA', message: 'Cliente não encontrada.' });

const arquivada = () =>
  new ConflictException({
    codigo: 'CLIENTE_ARQUIVADA',
    message: 'Esta cliente está arquivada. Desarquive para alterá-la.',
  });

function paraConfiguracao(lida: ConfiguracaoLida | undefined): ConfiguracaoDeClientes {
  return {
    nomeDaConsultora: lida?.nomeDaConsultora ?? null,
    textoDoConsentimento: lida ? textoDoConsentimentoDeOfertas(lida.nomeDaConsultora) : null,
    atualizadoEm: lida?.atualizadoEm.toISOString() ?? null,
  };
}

@Injectable()
export class ClientesService {
  constructor(private readonly repositorio: ClientesRepository) {}

  listar(contexto: ContextoDaUnidade, filtros: ListarClientesQueryValidada): Promise<Pagina<Cliente>> {
    return this.repositorio.naUnidade(contexto, (tx) => this.repositorio.listar(tx, contexto, filtros));
  }

  async buscar(contexto: ContextoDaUnidade, id: string): Promise<Cliente> {
    // Cliente de outra unidade é invisível (RLS): 404, igual a um ID inexistente.
    const encontrada = await this.repositorio.naUnidade(contexto, (tx) => this.repositorio.buscar(tx, contexto, id));
    if (!encontrada) throw naoEncontrada();
    return encontrada;
  }

  criar(contexto: ContextoDaUnidade, dados: CriarClienteValidado): Promise<Cliente> {
    return this.repositorio.naUnidade(contexto, (tx) => this.repositorio.inserir(tx, contexto, dados));
  }

  atualizar(contexto: ContextoDaUnidade, id: string, dados: AtualizarClienteValidado): Promise<Cliente> {
    return this.repositorio.naUnidade(contexto, async (tx) => {
      const atual = await this.repositorio.bloquear(tx, contexto, id);
      if (!atual) throw naoEncontrada();
      if (atual.arquivadaEm) throw arquivada();
      const atualizada = await this.repositorio.atualizar(tx, contexto, id, dados);
      if (!atualizada) throw naoEncontrada();
      return atualizada;
    });
  }

  /** Arquivar ou desarquivar quem já está assim não muda nada (idempotente). */
  definirArquivamento(contexto: ContextoDaUnidade, id: string, arquivar: boolean): Promise<Cliente> {
    return this.repositorio.naUnidade(contexto, async (tx) => {
      const atual = await this.repositorio.bloquear(tx, contexto, id);
      if (!atual) throw naoEncontrada();
      const resultado =
        Boolean(atual.arquivadaEm) === arquivar
          ? await this.repositorio.buscar(tx, contexto, id)
          : await this.repositorio.definirArquivamento(tx, contexto, id, arquivar);
      if (!resultado) throw naoEncontrada();
      return resultado;
    });
  }

  async consentimentos(contexto: ContextoDaUnidade, id: string): Promise<ConsentimentoDeOfertas[]> {
    return this.repositorio.naUnidade(contexto, async (tx) => {
      if (!(await this.repositorio.existe(tx, contexto, id))) throw naoEncontrada();
      return this.repositorio.consentimentos(tx, contexto, id);
    });
  }

  registrarConsentimento(
    contexto: ContextoDaUnidade,
    id: string,
    dados: RegistrarConsentimentoDeOfertasValidado,
  ): Promise<Cliente> {
    return this.repositorio.naUnidade(contexto, async (tx) => {
      const atual = await this.repositorio.bloquear(tx, contexto, id);
      if (!atual) throw naoEncontrada();
      if (dados.consente && atual.arquivadaEm) throw arquivada();
      if (dados.data > hojeNoFuso()) {
        throw new UnprocessableEntityException({
          codigo: 'DATA_NO_FUTURO',
          message: 'A data do consentimento não pode estar no futuro.',
          erros: [{ campo: 'data', mensagem: 'Use a data de hoje ou uma data passada.' }],
        });
      }
      const ultimo = await this.repositorio.ultimoConsentimento(tx, contexto, id);
      if ((ultimo?.consente ?? false) === dados.consente) {
        throw new ConflictException({
          codigo: 'CONSENTIMENTO_SEM_MUDANCA',
          message: dados.consente ? 'A cliente já aceita receber ofertas.' : 'A cliente já não recebe ofertas.',
        });
      }
      if (ultimo && dados.data < ultimo.data) {
        throw new UnprocessableEntityException({
          codigo: 'DATA_ANTERIOR_AO_ULTIMO_REGISTRO',
          message: `A data não pode ser anterior ao último registro (${formatarDia(ultimo.data)}).`,
          erros: [{ campo: 'data', mensagem: `Use ${formatarDia(ultimo.data)} ou uma data posterior.` }],
        });
      }
      const texto = dados.consente ? await this.textoDaConcessao(tx, contexto) : null;
      await this.repositorio.registrarConsentimento(tx, contexto, id, dados, texto);
      const cliente = await this.repositorio.buscar(tx, contexto, id);
      if (!cliente) throw naoEncontrada();
      return cliente;
    });
  }

  async lerConfiguracao(contexto: ContextoDaUnidade): Promise<ConfiguracaoDeClientes> {
    const lida = await this.repositorio.naUnidade(contexto, (tx) => this.repositorio.lerConfiguracao(tx, contexto));
    return paraConfiguracao(lida);
  }

  /** Mudar o nome não altera os textos já aceitos: cada concessão guarda o seu. */
  async salvarConfiguracao(contexto: ContextoDaUnidade, nomeDaConsultora: string): Promise<ConfiguracaoDeClientes> {
    const salva = await this.repositorio.naUnidade(contexto, (tx) =>
      this.repositorio.salvarConfiguracao(tx, contexto, nomeDaConsultora),
    );
    return paraConfiguracao(salva);
  }

  private async textoDaConcessao(tx: Transacao, contexto: ContextoDaUnidade): Promise<string> {
    const configuracao = await this.repositorio.lerConfiguracao(tx, contexto);
    if (!configuracao) {
      throw new ConflictException({
        codigo: 'NOME_DA_CONSULTORA_NAO_CONFIGURADO',
        message: 'Cadastre o nome da consultora nas configurações de clientes antes de registrar o consentimento.',
      });
    }
    return textoDoConsentimentoDeOfertas(configuracao.nomeDaConsultora);
  }
}
