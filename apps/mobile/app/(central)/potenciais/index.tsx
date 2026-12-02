/**
 * Tela 03 — Potenciais no app: indicadores do funil, filtros, busca e a lista (atrasados primeiro).
 * Mesmas regras da web; a API decide o que cada papel vê.
 */
import {
  METAS_PROVISORIAS_DO_FUNIL,
  formatarDia,
  paginaSchema,
  potencialSchema,
  resumoPotenciaisSchema,
  type Potencial,
  type ResumoPotenciais,
} from '@central/contratos';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, Text, TextInput, View } from 'react-native';
import { EtapaDoPotencial, SeloAtrasado } from '../../../componentes/EtapaDoPotencial';
import { Aviso, Botao, Opcoes, estilos } from '../../../componentes/ui';
import { buscarNaApi, mensagemDaFalha } from '../../../lib/api';
import { usePermissoes } from '../../../lib/permissoes';
import { cores } from '../../../lib/tema';

const paginaDePotenciaisSchema = paginaSchema(potencialSchema);
const TAMANHO_DA_PAGINA = 30;

type Filtro = 'em_andamento' | 'atrasados' | 'inicio' | 'arquivado' | 'todas';
const FILTROS: readonly { valor: Filtro; rotulo: string }[] = [
  { valor: 'em_andamento', rotulo: 'Em andamento' },
  { valor: 'atrasados', rotulo: 'Atrasados' },
  { valor: 'inicio', rotulo: 'Inícios' },
  { valor: 'arquivado', rotulo: 'Arquivados' },
  { valor: 'todas', rotulo: 'Todos' },
];

function consulta(filtro: Filtro, busca: string, pagina: number): string {
  const parametros = new URLSearchParams({
    etapa: filtro === 'atrasados' ? 'em_andamento' : filtro,
    pagina: String(pagina),
    tamanhoPagina: String(TAMANHO_DA_PAGINA),
  });
  if (filtro === 'atrasados') parametros.set('atrasados', 'true');
  if (busca) parametros.set('busca', busca);
  return `/api/potenciais?${parametros.toString()}`;
}

function Indicador({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <View
      style={[estilos.cartao, { flex: 1, marginBottom: 0, padding: 10 }]}
      accessible
      accessibilityLabel={`${rotulo}: ${valor}`}
    >
      <Text style={{ fontSize: 20, fontWeight: '800', color: cores.rosa }}>{valor}</Text>
      <Text style={[estilos.textoSuave, { fontSize: 12 }]}>{rotulo}</Text>
    </View>
  );
}

export default function Potenciais() {
  const { pode } = usePermissoes();
  const [filtro, setFiltro] = useState<Filtro>('em_andamento');
  const [textoDaBusca, setTextoDaBusca] = useState('');
  const [busca, setBusca] = useState('');
  const [itens, setItens] = useState<Potencial[] | null>(null);
  const [total, setTotal] = useState(0);
  const [pagina, setPagina] = useState(1);
  const [resumo, setResumo] = useState<ResumoPotenciais | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [atualizando, setAtualizando] = useState(false);
  const [carregandoMais, setCarregandoMais] = useState(false);

  // setState só nos retornos das promessas, nunca síncrono dentro do efeito (regra react/set-state-in-effect).
  const carregar = useCallback(
    () =>
      Promise.all([
        buscarNaApi(consulta(filtro, busca, 1), paginaDePotenciaisSchema),
        buscarNaApi('/api/potenciais/resumo', resumoPotenciaisSchema),
      ]).then(
        ([primeira, resumoAtual]) => {
          setItens(primeira.itens);
          setTotal(primeira.total);
          setPagina(1);
          setResumo(resumoAtual);
          setErro(null);
        },
        (falha: unknown) => setErro(mensagemDaFalha(falha)),
      ),
    [filtro, busca],
  );

  // Recarrega ao abrir, ao mudar filtro ou busca, e ao voltar de outra tela (ex.: depois de um contato).
  useFocusEffect(
    useCallback(() => {
      void carregar();
    }, [carregar]),
  );

  function carregarMais() {
    setCarregandoMais(true);
    buscarNaApi(consulta(filtro, busca, pagina + 1), paginaDePotenciaisSchema)
      .then(
        (proxima) => {
          setItens((atuais) => [...(atuais ?? []), ...proxima.itens]);
          setTotal(proxima.total);
          setPagina(proxima.pagina);
        },
        (falha: unknown) => setErro(mensagemDaFalha(falha)),
      )
      .finally(() => setCarregandoMais(false));
  }

  const cabecalho = (
    <View>
      {resumo ? (
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
          <Indicador
            rotulo="Contatos hoje"
            valor={`${resumo.contatosHoje}/${METAS_PROVISORIAS_DO_FUNIL.contatosPorDia}`}
          />
          <Indicador
            rotulo="Inícios no mês"
            valor={`${resumo.iniciosNoMes}/${METAS_PROVISORIAS_DO_FUNIL.iniciosPorMes}`}
          />
          <Indicador rotulo="Atrasados" valor={String(resumo.retornosAtrasados)} />
        </View>
      ) : null}
      {pode({ potencial: ['criar'] }) ? (
        <View style={{ marginBottom: 12 }}>
          <Botao titulo="+ Cadastrar potencial" aoTocar={() => router.push('/potenciais/novo')} />
        </View>
      ) : null}
      <TextInput
        value={textoDaBusca}
        onChangeText={setTextoDaBusca}
        onSubmitEditing={() => setBusca(textoDaBusca.trim().slice(0, 100))}
        returnKeyType="search"
        placeholder="Buscar por nome, telefone ou e-mail"
        placeholderTextColor={cores.textoSuave}
        accessibilityLabel="Buscar potencial"
        style={[estilos.entrada, { marginBottom: 10 }]}
      />
      <Opcoes rotulo="Mostrar" opcoes={FILTROS} valor={filtro} aoEscolher={setFiltro} />
      {erro ? <Aviso tipo="erro" texto={erro} /> : null}
    </View>
  );

  if (itens === null && !erro) return <ActivityIndicator style={{ marginTop: 40 }} color={cores.rosa} />;

  return (
    <FlatList
      contentContainerStyle={estilos.tela}
      data={itens ?? []}
      keyExtractor={(potencial) => potencial.id}
      ListHeaderComponent={cabecalho}
      refreshControl={
        <RefreshControl
          refreshing={atualizando}
          onRefresh={() => {
            setAtualizando(true);
            void carregar().finally(() => setAtualizando(false));
          }}
        />
      }
      ListEmptyComponent={
        erro ? undefined : (
          <Text style={[estilos.textoSuave, { textAlign: 'center', marginTop: 16 }]}>
            {busca || filtro !== 'em_andamento' ? 'Nenhum potencial com esses filtros.' : 'Nenhum potencial no funil.'}
          </Text>
        )
      }
      ListFooterComponent={
        itens && itens.length < total ? (
          <Botao titulo="Carregar mais" variante="secundario" aoTocar={carregarMais} carregando={carregandoMais} />
        ) : undefined
      }
      renderItem={({ item }) => (
        <Pressable
          onPress={() => router.push(`/potenciais/${item.id}`)}
          accessibilityRole="button"
          accessibilityLabel={`${item.nome}${item.retornoAtrasado ? ', retorno atrasado' : ''}`}
          style={({ pressed }) => [estilos.cartao, pressed && estilos.pressionado]}
        >
          <Text style={{ fontWeight: '800', color: cores.texto, marginBottom: 6 }}>{item.nome}</Text>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
            <EtapaDoPotencial etapa={item.etapa} />
            {item.retornoAtrasado ? <SeloAtrasado /> : null}
          </View>
          {item.proximaAcao ? <Text style={{ color: cores.texto }}>{item.proximaAcao}</Text> : null}
          {item.proximoContatoEm ? (
            <Text style={{ color: item.retornoAtrasado ? cores.alertaTexto : cores.textoSuave, marginTop: 2 }}>
              Retorno: {formatarDia(item.proximoContatoEm)}
            </Text>
          ) : null}
        </Pressable>
      )}
    />
  );
}
