/**
 * Cadastro de conta a partir de um convite (o cadastro aberto está desligado).
 *
 * Quem tem o link do convite (ID aleatório, secreto, com validade) cria a própria senha. O e-mail
 * da conta é SEMPRE o do convite (o cliente não escolhe), e a conta nasce verificada: ter o link
 * enviado para aquele e-mail é a prova de posse. Depois o cliente entra (sign-in) e aceita o
 * convite pelas rotas normais do Better Auth, que conferem e-mail, validade e papel.
 * Fluxo completo e ameaças consideradas: docs/servicos/identidade.md.
 */
import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { CadastroPorConvite, ResultadoCadastroPorConvite } from '@central/contratos';
import { and, eq, gt } from 'drizzle-orm';
import { type BancoDrizzle, DRIZZLE } from '@central/nucleo/banco';
import { invitation, user } from './acesso.schema.js';
import { AUTH } from './acesso.tokens.js';
import type { Auth } from './auth.js';

@Injectable()
export class ConvitesService {
  constructor(
    @Inject(AUTH) private readonly auth: Auth,
    @Inject(DRIZZLE) private readonly db: BancoDrizzle,
  ) {}

  async cadastrar(conviteId: string, dados: CadastroPorConvite): Promise<ResultadoCadastroPorConvite> {
    const [convite] = await this.db
      .select({ email: invitation.email })
      .from(invitation)
      .where(and(eq(invitation.id, conviteId), eq(invitation.status, 'pending'), gt(invitation.expiresAt, new Date())))
      .limit(1);
    // Mesma resposta para "não existe", "expirou" e "já usado": não damos pistas a quem tenta adivinhar IDs.
    if (!convite) {
      throw new NotFoundException({ codigo: 'CONVITE_INVALIDO', message: 'Convite inválido ou expirado.' });
    }

    const email = convite.email.toLowerCase();
    const [existente] = await this.db.select({ id: user.id }).from(user).where(eq(user.email, email)).limit(1);
    if (existente) {
      // Quem tem o link já provou acesso ao e-mail; podemos dizer que a conta existe.
      throw new ConflictException({
        codigo: 'CONTA_EXISTENTE',
        message: 'Já existe uma conta com este e-mail. Entre com sua senha para aceitar o convite.',
      });
    }

    // Chamada interna (não HTTP): não passa pela lista de rotas desligadas, mas aplica as mesmas
    // regras de senha (tamanho, senhas vazadas) e o mesmo hash (Argon2id).
    const criado = await this.auth.api.signUpEmail({
      body: { name: dados.nome, email, password: dados.senha },
    });
    await this.db.update(user).set({ emailVerified: true }).where(eq(user.id, criado.user.id));
    return { email };
  }
}
