/**
 * Decoradores de acesso. TODA rota de serviço precisa de exatamente um destes:
 *
 * - `@Publico()`: dispensa o token de contexto. Use só quando inevitável (saúde, JWKS).
 * - `@ExigePermissao({ recurso: ['acao'] })`: exige token de contexto válido e a permissão no papel.
 *
 * Rota sem nenhum dos dois é NEGADA (403) e gera log de erro: esquecer a anotação nunca abre acesso.
 * Um teste automatizado em cada serviço percorre todas as rotas para garantir isso.
 */
import { SetMetadata } from '@nestjs/common';
import type { Permissao } from '@central/contratos';

export const CHAVE_PUBLICO = 'central:publico';
export const CHAVE_PERMISSAO = 'central:permissao';

export const Publico = () => SetMetadata(CHAVE_PUBLICO, true);

export const ExigePermissao = (permissao: Permissao) => SetMetadata(CHAVE_PERMISSAO, permissao);
