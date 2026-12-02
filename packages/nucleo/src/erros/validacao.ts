/**
 * Erro de validação no formato do projeto: lista de { campo, mensagem }, sem ecoar os valores enviados.
 * Usado como `exceptionFactory` do StandardSchemaValidationPipe em todos os serviços.
 */
import { BadRequestException } from '@nestjs/common';
import type { StandardSchemaV1 } from '@standard-schema/spec';

function caminhoDoCampo(problema: StandardSchemaV1.Issue): string {
  return (problema.path ?? [])
    .map((parte) => (typeof parte === 'object' ? String(parte.key) : String(parte)))
    .join('.');
}

export function erroDeValidacao(problemas: readonly StandardSchemaV1.Issue[]): BadRequestException {
  return new BadRequestException({
    codigo: 'VALIDACAO',
    message: 'Alguns campos estão inválidos.',
    erros: problemas.map((problema) => ({ campo: caminhoDoCampo(problema), mensagem: problema.message })),
  });
}
