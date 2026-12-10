'use client';

/**
 * Formulário do produto do catálogo (cadastrar e editar). Os valores são digitados em reais e vão em centavos.
 * Valida no navegador com o MESMO schema da API (@central/contratos); a API valida de novo e a regra que vale é a
 * dela. Mudar o preço do catálogo não muda as vendas já registradas.
 */
import {
  atualizarProdutoSchema,
  criarProdutoSchema,
  TAMANHO_MAXIMO_DO_NOME_DO_PRODUTO,
  type Produto,
} from '@central/contratos';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Campo } from '../../../../componentes/Campo';
import ui from '../../../../componentes/ui.module.css';
import { enviarParaApi } from '../../../../lib/api-cliente';
import { aoEvento } from '../../../../lib/formulario';
import { dadosDoFormularioDeProduto, valorParaCampo } from '../../../../lib/vendas';

export function FormularioProduto({ produto }: { produto?: Produto }) {
  const roteador = useRouter();
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const editando = Boolean(produto);

  async function salvar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setSalvo(false);
    const formulario = evento.currentTarget;
    const { produto: dados, erros: errosDosValores } = dadosDoFormularioDeProduto(new FormData(formulario));
    const validacao = (editando ? atualizarProdutoSchema : criarProdutoSchema).safeParse(dados);
    const todos = {
      ...(validacao.success
        ? {}
        : Object.fromEntries(validacao.error.issues.map((i) => [String(i.path[0] ?? 'geral'), i.message]))),
      ...errosDosValores,
    };
    if (Object.keys(todos).length > 0) {
      setErros(todos);
      return;
    }
    setErros({});
    setErro(null);
    setEnviando(true);
    const resultado = editando
      ? await enviarParaApi<Produto>('PATCH', `/api/produtos/${produto?.id}`, dados)
      : await enviarParaApi<Produto>('POST', '/api/produtos', dados);
    setEnviando(false);
    if (!resultado.ok) {
      setErro(resultado.mensagem);
      setErros(resultado.erros);
      return;
    }
    setSalvo(true);
    if (!editando) formulario.reset();
    roteador.refresh();
  }

  return (
    <form className={ui.formulario} onSubmit={aoEvento(salvar)} noValidate>
      {erro ? (
        <div className={ui.alertaErro} role="alert">
          {erro}
        </div>
      ) : null}
      {salvo ? (
        <div className={ui.alertaSucesso} role="status">
          {editando ? 'Alterações salvas.' : 'Produto cadastrado.'}
        </div>
      ) : null}
      <Campo
        nome="nome"
        rotulo="Nome do produto"
        defaultValue={produto?.nome}
        erro={erros['nome']}
        maxLength={TAMANHO_MAXIMO_DO_NOME_DO_PRODUTO}
        required
      />
      <div className={ui.linhaDoFormulario}>
        <Campo
          nome="preco"
          rotulo="Preço de venda (R$)"
          inputMode="decimal"
          defaultValue={valorParaCampo(produto?.precoEmCentavos)}
          erro={erros['precoEmCentavos']}
          maxLength={16}
          required
        />
        <Campo
          nome="custo"
          rotulo="Custo (R$)"
          inputMode="decimal"
          defaultValue={valorParaCampo(produto?.custoEmCentavos)}
          erro={erros['custoEmCentavos']}
          ajuda="Opcional. Quanto a unidade paga pelo produto; serve para o lucro."
          maxLength={16}
        />
      </div>
      <div className={ui.acoes}>
        <button className={ui.botao} type="submit" disabled={enviando}>
          {enviando ? 'Salvando…' : editando ? 'Salvar alterações' : 'Cadastrar produto'}
        </button>
      </div>
    </form>
  );
}
