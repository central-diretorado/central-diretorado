/**
 * Exportação dos dados de uma titular (ADR 0032; referência: docs/api/referencia.md#titulares).
 * Só a diretora (`titular:ler`). A unidade vem do contexto; a pessoa, dos IDs na consulta.
 * A resposta não fica guardada no servidor e sai com `Cache-Control: no-store`.
 */
import { Controller, Get, Header, Query } from '@nestjs/common';
import {
  type ExportacaoDoServico,
  exportarDadosDoTitularQuerySchema,
  type ExportarDadosDoTitularQueryValidada,
} from '@central/contratos';
import { Contexto, type ContextoDaRequisicao, ExigePermissao } from '@central/nucleo/acesso';
import { TitularesRepository } from './titulares.repository.js';

@Controller('titulares/desenvolvimento')
export class TitularesController {
  constructor(private readonly titulares: TitularesRepository) {}

  @Get('dados')
  @ExigePermissao({ titular: ['ler'] })
  @Header('cache-control', 'no-store')
  async exportar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Query({ schema: exportarDadosDoTitularQuerySchema }) pessoa: ExportarDadosDoTitularQueryValidada,
  ): Promise<ExportacaoDoServico> {
    const secoes = await this.titulares.exportar(contexto, pessoa);
    return { servico: 'desenvolvimento', geradoEm: new Date().toISOString(), secoes };
  }
}
