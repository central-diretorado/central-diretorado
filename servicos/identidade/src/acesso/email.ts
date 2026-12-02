/**
 * Envio de e-mails (convites e definição de senha).
 *
 * O provedor de e-mail ainda não foi escolhido (docs/requisitos/pendencias.md). Por isso existe
 * esta "porta": o resto do código só conhece a interface `Email`, e trocar o provedor depois
 * é escrever um adaptador novo, sem mexer em autenticação.
 *
 * Adaptadores atuais:
 * - `console`: escreve o e-mail no log. SÓ para desenvolvimento (o link contém token secreto);
 *   a validação do ambiente proíbe em produção.
 * - `desativado`: não envia nada. Os convites continuam funcionando porque a tela de equipe
 *   mostra o link para a diretora copiar e mandar (ex.: WhatsApp).
 */
import type { LoggerService } from '@nestjs/common';
import type { Ambiente } from '../ambiente.js';

export interface MensagemDeEmail {
  para: string;
  assunto: string;
  texto: string;
}

export interface Email {
  readonly ativo: boolean;
  enviar(mensagem: MensagemDeEmail): Promise<void>;
}

export function criarEmail(ambiente: Ambiente, logger: LoggerService): Email {
  if (ambiente.EMAIL_TRANSPORTE === 'console') {
    return {
      ativo: true,
      async enviar(mensagem) {
        logger.log(
          `[e-mail de desenvolvimento] Para: ${mensagem.para} | Assunto: ${mensagem.assunto}\n${mensagem.texto}`,
          'Email',
        );
      },
    };
  }
  return {
    ativo: false,
    async enviar() {
      // Sem provedor configurado: nada a fazer (ver comentário do módulo).
    },
  };
}
