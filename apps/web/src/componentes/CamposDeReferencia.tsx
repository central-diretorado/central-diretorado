/**
 * Campos "Responsável" e "Vínculo" dos formulários da execução (tarefa e compromisso). Os dois guardam só o ID
 * (ADR 0021); as opções chegam prontas do servidor (`pessoasDaUnidade` e `opcoesDeVinculo`, em
 * lib/referencias.ts), já com o valor atual entre elas.
 */
import { TIPOS_DE_VINCULO, type TipoDeVinculo, type Vinculo } from '@central/contratos';
import ui from './ui.module.css';

export interface Opcao {
  id: string;
  nome: string;
}

/** "consultora:<id>" do campo vira o vínculo do contrato; vazio vira "sem vínculo". */
export function vinculoDoCampo(valor: string | undefined): { tipo: TipoDeVinculo; id: string } | null {
  if (!valor) return null;
  const [tipo = '', id = ''] = valor.split(':');
  // Tipo desconhecido segue como está: o schema recusa com mensagem.
  return { tipo: tipo as TipoDeVinculo, id };
}

/** Valor do campo para um vínculo guardado ("tipo:id"); sem vínculo, vazio. */
export function valorDoVinculo(vinculo: Vinculo | null | undefined): string {
  return vinculo ? `${vinculo.tipo}:${vinculo.id}` : '';
}

export function CampoDoResponsavel({
  pessoas,
  usuarioId,
  valorInicial,
  erro,
}: {
  pessoas: readonly Opcao[];
  /** Quem está usando: aparece como "(você)". */
  usuarioId: string;
  valorInicial: string;
  erro?: string | undefined;
}) {
  // Responsável que não está mais na unidade continua visível (e mantido) até alguém trocar.
  const foraDaLista = valorInicial !== '' && !pessoas.some((pessoa) => pessoa.id === valorInicial);
  return (
    <div className={ui.campo}>
      <label className={ui.rotulo} htmlFor="responsavelId">
        Responsável
      </label>
      <select
        className={ui.entrada}
        id="responsavelId"
        name="responsavelId"
        defaultValue={valorInicial}
        aria-invalid={erro ? true : undefined}
        aria-describedby={erro ? 'responsavelId-erro' : undefined}
      >
        <option value="">Sem responsável</option>
        {pessoas.map((pessoa) => (
          <option key={pessoa.id} value={pessoa.id}>
            {pessoa.id === usuarioId ? `${pessoa.nome} (você)` : pessoa.nome}
          </option>
        ))}
        {foraDaLista ? <option value={valorInicial}>Pessoa sem acesso à unidade</option> : null}
      </select>
      {erro ? (
        <span className={ui.erroDoCampo} id="responsavelId-erro">
          {erro}
        </span>
      ) : null}
    </div>
  );
}

export function CampoDoVinculo({
  vinculos,
  valorInicial,
  erro,
  ajuda,
}: {
  vinculos: { consultoras: readonly Opcao[]; potenciais: readonly Opcao[] };
  /** "tipo:id" ou vazio. */
  valorInicial: string;
  erro?: string | undefined;
  ajuda: string;
}) {
  return (
    <div className={ui.campo}>
      <label className={ui.rotulo} htmlFor="vinculo">
        Vínculo
      </label>
      <select
        className={ui.entrada}
        id="vinculo"
        name="vinculo"
        defaultValue={valorInicial}
        aria-invalid={erro ? true : undefined}
        aria-describedby={erro ? 'vinculo-erro' : 'vinculo-ajuda'}
      >
        <option value="">Sem vínculo</option>
        {TIPOS_DE_VINCULO.map((tipo) => {
          const opcoes = tipo === 'consultora' ? vinculos.consultoras : vinculos.potenciais;
          return opcoes.length > 0 ? (
            <optgroup key={tipo} label={tipo === 'consultora' ? 'Consultoras' : 'Potenciais'}>
              {opcoes.map((opcao) => (
                <option key={opcao.id} value={`${tipo}:${opcao.id}`}>
                  {opcao.nome}
                </option>
              ))}
            </optgroup>
          ) : null;
        })}
      </select>
      {erro ? (
        <span className={ui.erroDoCampo} id="vinculo-erro">
          {erro}
        </span>
      ) : (
        <span className={ui.ajuda} id="vinculo-ajuda">
          {ajuda}
        </span>
      )}
    </div>
  );
}
