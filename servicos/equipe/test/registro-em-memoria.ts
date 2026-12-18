/**
 * Registro imutável em memória para os testes da manutenção: guarda o que foi gravado e, como o S3 com
 * `If-None-Match: *`, não sobrescreve uma chave que já existe (devolve `repetido: true`). O adaptador S3 de verdade é
 * testado contra o MinIO em servicos/identidade/test/registro-imutavel.e2e-spec.ts.
 */
import type {
  ColecaoDoRegistro,
  ConteudoDoRegistro,
  OpcoesDaGravacaoUnica,
  RegistroGravado,
  RegistroImutavel,
} from '@central/nucleo/registro-imutavel';

export class RegistroEmMemoria implements RegistroImutavel {
  readonly gravados = new Map<string, RegistroGravado>();

  async gravar(colecao: ColecaoDoRegistro, conteudo: ConteudoDoRegistro) {
    const chave = `${colecao}/${crypto.randomUUID()}.json`;
    this.gravados.set(chave, { chave, gravadoEm: new Date(), conteudo });
    return chave;
  }

  async gravarUmaVez(colecao: ColecaoDoRegistro, conteudo: ConteudoDoRegistro, opcoes: OpcoesDaGravacaoUnica) {
    const chave = `${colecao}/${opcoes.momento.toISOString()}-${opcoes.identificador}.json`;
    if (this.gravados.has(chave)) return { chave, repetido: true };
    this.gravados.set(chave, { chave, gravadoEm: new Date(), conteudo });
    return { chave, repetido: false };
  }

  async *listar(colecao: ColecaoDoRegistro, desde: Date): AsyncIterable<RegistroGravado> {
    for (const gravado of this.gravados.values()) {
      if (gravado.chave.startsWith(`${colecao}/`) && gravado.gravadoEm >= desde) yield gravado;
    }
  }

  async verificarBloqueio() {}

  /** Os registros de uma coleção, na ordem de gravação. */
  da(colecao: ColecaoDoRegistro): RegistroGravado[] {
    return [...this.gravados.values()].filter((g) => g.chave.startsWith(`${colecao}/`));
  }
}
