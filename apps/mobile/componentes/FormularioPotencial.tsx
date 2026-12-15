/**
 * Formulário de potencial (cadastrar e editar) no app. Valida no aparelho com o MESMO schema da API
 * (@central/contratos) para dar retorno imediato; a API valida de novo e a regra que vale é a dela.
 */
import {
  AVISO_DE_DADOS_SENSIVEIS,
  ETAPAS_EDITAVEIS,
  ETAPAS_EM_ANDAMENTO,
  ROTULOS_DAS_ETAPAS,
  atualizarPotencialSchema,
  criarPotencialSchema,
  formatarDia,
  formatarTelefone,
  mascararTelefoneNoCampo,
  potencialSchema,
  type EtapaDoPotencial,
  type Potencial,
} from '@central/contratos';
import { useState } from 'react';
import { View } from 'react-native';
import { enviarParaApi } from '../lib/api';
import { CampoDeData, lerCampoDeData } from './CampoDeData';
import { EscolherConsultora } from './EscolherConsultora';
import { Aviso, Botao, CampoDeTexto, Confirmacao, Opcoes } from './ui';

interface Propriedades {
  potencial?: Potencial;
  consultoras: readonly { id: string; nome: string }[];
  aoSalvar: (potencial: Potencial) => void;
}

const ATALHOS_DO_RETORNO = [
  { rotulo: 'Amanhã', dias: 1 },
  { rotulo: 'Em 3 dias', dias: 3 },
  { rotulo: 'Em 1 semana', dias: 7 },
  { rotulo: 'Sem data', dias: null },
] as const;

export function FormularioPotencial({ potencial, consultoras, aoSalvar }: Propriedades) {
  const editando = Boolean(potencial);
  const etapas = editando ? ETAPAS_EDITAVEIS : ETAPAS_EM_ANDAMENTO;
  const [nome, setNome] = useState(potencial?.nome ?? '');
  // Mesma máscara da web, "(11) 91234-5678", na digitação; o schema guarda só os dígitos. O TextInput não tem evento
  // de colagem: o código do país só sai quando o número chega inteiro num campo vazio (mascararTelefoneNoCampo).
  const [telefone, setTelefone] = useState(potencial?.telefone ? formatarTelefone(potencial.telefone) : '');
  const [email, setEmail] = useState(potencial?.email ?? '');
  const [etapa, setEtapa] = useState<EtapaDoPotencial>(potencial?.etapa ?? 'novo_contato');
  const [proximaAcao, setProximaAcao] = useState(potencial?.proximaAcao ?? '');
  const [retorno, setRetorno] = useState(potencial?.proximoContatoEm ? formatarDia(potencial.proximoContatoEm) : '');
  const [iniciadoraId, setIniciadoraId] = useState<string | null>(potencial?.iniciadora?.id ?? null);
  const [observacoes, setObservacoes] = useState(potencial?.observacoes ?? '');
  // Só no cadastro: a confirmação de maioridade não existe na edição (o PATCH recusa o campo).
  const [maioridadeConfirmada, setMaioridadeConfirmada] = useState(false);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function salvar() {
    const proximoContato = lerCampoDeData(retorno);
    const dados = {
      nome,
      telefone,
      email,
      etapa,
      proximaAcao,
      proximoContatoEm: proximoContato.valor,
      iniciadoraId,
      observacoes,
      ...(editando ? {} : { maioridadeConfirmada }),
    };
    const validacao = (editando ? atualizarPotencialSchema : criarPotencialSchema).safeParse(dados);
    const errosDosCampos: Record<string, string> = validacao.success
      ? {}
      : Object.fromEntries(validacao.error.issues.map((i) => [String(i.path[0] ?? 'geral'), i.message]));
    if (proximoContato.erro) errosDosCampos['proximoContatoEm'] = proximoContato.erro;
    setErros(errosDosCampos);
    if (Object.keys(errosDosCampos).length > 0) return;

    setErro(null);
    setEnviando(true);
    const resultado = editando
      ? await enviarParaApi('PATCH', `/api/potenciais/${potencial?.id}`, dados, potencialSchema)
      : await enviarParaApi('POST', '/api/potenciais', dados, potencialSchema);
    setEnviando(false);
    if (!resultado.ok) {
      setErro(resultado.mensagem);
      setErros(resultado.erros);
      return;
    }
    aoSalvar(resultado.dados);
  }

  return (
    <View>
      {erro ? <Aviso tipo="erro" texto={erro} /> : null}
      <CampoDeTexto
        rotulo="Nome"
        value={nome}
        onChangeText={setNome}
        erro={erros['nome']}
        maxLength={120}
        autoCapitalize="words"
      />
      <CampoDeTexto
        rotulo="Telefone"
        value={telefone}
        onChangeText={(texto) => setTelefone((anterior) => mascararTelefoneNoCampo(anterior, texto))}
        erro={erros['telefone']}
        keyboardType="phone-pad"
        placeholder="(11) 91234-5678"
        maxLength={20}
        ajuda="Com DDD."
      />
      <CampoDeTexto
        rotulo="E-mail"
        value={email}
        onChangeText={setEmail}
        erro={erros['email']}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={254}
      />
      <Opcoes
        rotulo="Etapa"
        opcoes={etapas.map((valor) => ({ valor, rotulo: ROTULOS_DAS_ETAPAS[valor] }))}
        valor={etapa}
        aoEscolher={setEtapa}
        erro={erros['etapa']}
      />
      <CampoDeTexto
        rotulo="Próxima ação"
        value={proximaAcao}
        onChangeText={setProximaAcao}
        erro={erros['proximaAcao']}
        maxLength={200}
        placeholder="Ex.: agendar apresentação"
      />
      <CampoDeData
        rotulo="Próximo contato"
        texto={retorno}
        aoMudar={setRetorno}
        atalhos={ATALHOS_DO_RETORNO}
        erro={erros['proximoContatoEm']}
      />
      {consultoras.length > 0 || iniciadoraId ? (
        <EscolherConsultora
          rotulo="Quem trouxe"
          consultoras={consultoras}
          selecionada={iniciadoraId}
          aoEscolher={setIniciadoraId}
          rotuloDeNenhuma="Ninguém registrado"
          erro={erros['iniciadoraId']}
        />
      ) : null}
      <CampoDeTexto
        rotulo="Observações"
        value={observacoes}
        onChangeText={setObservacoes}
        erro={erros['observacoes']}
        maxLength={2000}
        multilinha
        ajuda={AVISO_DE_DADOS_SENSIVEIS}
      />
      {editando ? null : (
        <Confirmacao
          texto="Confirmo que a pessoa tem 18 anos ou mais"
          valor={maioridadeConfirmada}
          aoMudar={setMaioridadeConfirmada}
          erro={erros['maioridadeConfirmada']}
          ajuda="Menores de 18 anos não são cadastrados. Não é preciso informar a data de nascimento."
        />
      )}
      <Botao
        titulo={editando ? 'Salvar alterações' : 'Cadastrar potencial'}
        aoTocar={() => void salvar()}
        carregando={enviando}
      />
    </View>
  );
}
