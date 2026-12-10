'use client';

/**
 * Formulário da venda: o dia da compra e os itens do catálogo. Escolher o produto preenche o preço e o custo do
 * catálogo, que podem ser mudados só nesta venda (desconto, preço antigo). Valida no navegador com o MESMO schema
 * da API (@central/contratos); a API valida de novo e a regra que vale é a dela.
 */
import { criarVendaSchema, formatarReais, hojeNoFuso, ITENS_MAXIMOS_POR_VENDA, type Venda } from '@central/contratos';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Campo } from '../../../../componentes/Campo';
import ui from '../../../../componentes/ui.module.css';
import { enviarParaApi } from '../../../../lib/api-cliente';
import { aoEvento } from '../../../../lib/formulario';
import { itensDaVenda, totalDasLinhas, valorParaCampo, type LinhaDaVenda } from '../../../../lib/vendas';

export interface ProdutoParaVenda {
  id: string;
  nome: string;
  precoEmCentavos: number;
  custoEmCentavos: number | null;
}

interface Propriedades {
  clienteId: string;
  produtos: readonly ProdutoParaVenda[];
  linhasIniciais: readonly LinhaDaVenda[];
  /** Venda cancelada que esta substitui ("Registrar de novo"). */
  substituiVendaId?: string | undefined;
}

const LINHA_VAZIA: LinhaDaVenda = { produtoId: '', quantidade: '1', preco: '', custo: '' };

export function FormularioVenda({ clienteId, produtos, linhasIniciais, substituiVendaId }: Propriedades) {
  const roteador = useRouter();
  // A chave só identifica a linha para o React: a de uma linha nova é a maior + 1.
  const [linhas, setLinhas] = useState(() =>
    (linhasIniciais.length > 0 ? linhasIniciais : [LINHA_VAZIA]).map((linha, chave) => ({ ...linha, chave })),
  );
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const hoje = hojeNoFuso();
  const porId = new Map(produtos.map((produto) => [produto.id, produto]));

  function mudar(indice: number, campo: keyof LinhaDaVenda, valor: string) {
    setLinhas((atuais) =>
      atuais.map((linha, i) => {
        if (i !== indice) return linha;
        if (campo !== 'produtoId') return { ...linha, [campo]: valor };
        const produto = porId.get(valor);
        return produto
          ? {
              ...linha,
              produtoId: valor,
              preco: valorParaCampo(produto.precoEmCentavos),
              custo: valorParaCampo(produto.custoEmCentavos),
            }
          : { ...linha, produtoId: valor };
      }),
    );
  }

  async function salvar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const dia = new FormData(evento.currentTarget).get('data');
    const { itens, erros: errosDosValores } = itensDaVenda(linhas);
    const dados = {
      clienteId,
      data: typeof dia === 'string' ? dia : '',
      itens,
      ...(substituiVendaId ? { substituiVendaId } : {}),
    };
    const validacao = criarVendaSchema.safeParse(dados);
    const errosDoSchema = validacao.success
      ? {}
      : Object.fromEntries(validacao.error.issues.map((i) => [i.path.join('.') || 'geral', i.message]));
    // O erro de valor digitado ("12.5") vale mais que o do schema, que só veria o zero no lugar dele.
    const todos = { ...errosDoSchema, ...errosDosValores };
    if (Object.keys(todos).length > 0) {
      setErros(todos);
      setErro('Confira os campos marcados.');
      return;
    }
    setErros({});
    setErro(null);
    setEnviando(true);
    const resultado = await enviarParaApi<Venda>('POST', '/api/vendas', dados);
    setEnviando(false);
    if (!resultado.ok) {
      setErro(resultado.mensagem);
      setErros(resultado.erros);
      return;
    }
    roteador.push(`/vendas/${resultado.dados.id}`);
  }

  return (
    <form className={ui.formulario} onSubmit={aoEvento(salvar)} noValidate>
      {erro ? (
        <div className={ui.alertaErro} role="alert">
          {erro}
        </div>
      ) : null}
      <div className={ui.linhaDoFormulario}>
        <Campo
          nome="data"
          rotulo="Dia da compra"
          type="date"
          defaultValue={hoje}
          max={hoje}
          erro={erros['data']}
          ajuda="O pós-venda conta a partir deste dia."
          required
        />
      </div>

      {linhas.map((linha, indice) => {
        const caminho = `itens.${indice}`;
        const erroDoProduto = erros[`${caminho}.produtoId`];
        return (
          <fieldset className={ui.blocoRepetivel} key={linha.chave}>
            <legend>Item {indice + 1}</legend>
            <div className={ui.linhaDoFormulario}>
              <div className={ui.campo}>
                <label className={ui.rotulo} htmlFor={`${caminho}.produtoId`}>
                  Produto
                </label>
                <select
                  className={ui.entrada}
                  id={`${caminho}.produtoId`}
                  value={linha.produtoId}
                  onChange={(e) => mudar(indice, 'produtoId', e.target.value)}
                  required
                  aria-invalid={erroDoProduto ? true : undefined}
                  aria-describedby={erroDoProduto ? `${caminho}.produtoId-erro` : undefined}
                >
                  <option value="">Escolha</option>
                  {produtos.map((produto) => (
                    <option key={produto.id} value={produto.id}>
                      {produto.nome}
                    </option>
                  ))}
                </select>
                {erroDoProduto ? (
                  <span id={`${caminho}.produtoId-erro`} className={ui.erroDoCampo} role="alert">
                    {erroDoProduto}
                  </span>
                ) : null}
              </div>
              <Campo
                nome={`${caminho}.quantidade`}
                rotulo="Quantidade"
                inputMode="numeric"
                value={linha.quantidade}
                onChange={(e) => mudar(indice, 'quantidade', e.target.value)}
                erro={erros[`${caminho}.quantidade`]}
                maxLength={3}
                required
              />
            </div>
            <div className={ui.linhaDoFormulario}>
              <Campo
                nome={`${caminho}.precoUnitarioEmCentavos`}
                rotulo="Preço de cada (R$)"
                inputMode="decimal"
                value={linha.preco}
                onChange={(e) => mudar(indice, 'preco', e.target.value)}
                erro={erros[`${caminho}.precoUnitarioEmCentavos`]}
                maxLength={16}
                required
              />
              <Campo
                nome={`${caminho}.custoUnitarioEmCentavos`}
                rotulo="Custo de cada (R$)"
                inputMode="decimal"
                value={linha.custo}
                onChange={(e) => mudar(indice, 'custo', e.target.value)}
                erro={erros[`${caminho}.custoUnitarioEmCentavos`]}
                ajuda="Opcional. Sem custo, o lucro da venda não é calculado."
                maxLength={16}
              />
            </div>
            {linhas.length > 1 ? (
              <div className={ui.acoes}>
                <button
                  className={ui.botaoSecundario}
                  type="button"
                  onClick={() => setLinhas((atuais) => atuais.filter((_, i) => i !== indice))}
                >
                  Remover item {indice + 1}
                </button>
              </div>
            ) : null}
          </fieldset>
        );
      })}
      {erros['itens'] ? (
        <span className={ui.erroDoCampo} role="alert">
          {erros['itens']}
        </span>
      ) : null}

      <div className={ui.acoes}>
        {linhas.length < ITENS_MAXIMOS_POR_VENDA ? (
          <button
            className={ui.botaoSecundario}
            type="button"
            onClick={() =>
              setLinhas((atuais) => [
                ...atuais,
                { ...LINHA_VAZIA, chave: Math.max(-1, ...atuais.map((linha) => linha.chave)) + 1 },
              ])
            }
          >
            + Adicionar item
          </button>
        ) : null}
        <p className={ui.texto} aria-live="polite">
          Total: <strong>{formatarReais(totalDasLinhas(linhas))}</strong>
        </p>
      </div>
      {erros['substituiVendaId'] ? (
        <div className={ui.alertaErro} role="alert">
          {erros['substituiVendaId']}
        </div>
      ) : null}

      <div className={ui.acoes}>
        <button className={ui.botao} type="submit" disabled={enviando}>
          {enviando ? 'Registrando…' : 'Registrar venda'}
        </button>
      </div>
    </form>
  );
}
