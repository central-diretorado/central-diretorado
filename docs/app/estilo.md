# App: estrutura e regras de tela

App Android/iOS em Expo (React Native), em `apps/mobile`. Decisão e segurança: [ADR 0012](../adr/0012-app-expo.md).
Como rodar: [guias/como-rodar.md](../guias/como-rodar.md).

## Estrutura

| Pasta ou arquivo                          | O que tem                                                                               |
| ----------------------------------------- | --------------------------------------------------------------------------------------- |
| `app/`                                    | Telas, uma por arquivo (expo-router). `(central)/` é a área logada.                     |
| `app/(central)/inicio.tsx`                | Tela inicial: só os módulos que o papel permite, com os indicadores do funil.           |
| `app/(central)/potenciais/`               | Tela 03: lista, cadastro e, por potencial, contato, edição e confirmação de início.     |
| `componentes/ui.tsx`                      | Botão, aviso, campo de texto, opções (escolha única), selo, cartão.                     |
| `componentes/CampoDeData.tsx`             | Data com atalhos ("Hoje", "Amanhã"...) e campo digitado em DD/MM/AAAA.                  |
| `componentes/EscolherConsultora.tsx`      | Escolha de consultora com busca por nome.                                               |
| `lib/api.ts`                              | `buscarNaApi` (leitura) e `enviarParaApi` (POST/PATCH), sempre com a resposta validada. |
| `lib/permissoes.ts`                       | `usePermissoes()`: o papel na unidade ativa, para decidir o que mostrar.                |
| `lib/potenciais.ts`, `lib/consultoras.ts` | Carregamento do potencial da rota e das consultoras ativas para os campos de escolha.   |

As regras de negócio, as mensagens e os formatos (datas, telefone, link do WhatsApp) vêm de `@central/contratos`, os
mesmos da API e da web.

## Regras

- **Sem segredo no app**: tudo em `lib/config.ts` é público. A sessão fica no armazenamento seguro do aparelho
  (expo-secure-store), nunca em AsyncStorage.
- **Toda resposta da API é validada** com o schema do contrato antes de chegar à tela. Formulários validam com
  o mesmo schema antes de enviar (a API valida de novo; a regra que vale é a dela).
- **Mostrar ou esconder por papel é só conveniência** (`usePermissoes`). Quem decide o acesso é a API.
- **Sem dependência nativa nova sem ADR**: cada uma aumenta a superfície e o trabalho de atualização. Por isso
  não há seletor de data nem caixa de seleção nativos: opções viram "chips" (`Opcoes`) e datas usam
  `CampoDeData`. O formulário guarda o texto digitado e converte ao enviar (`lerCampoDeData`): data incompleta
  vira erro no campo, nunca uma data errada.
- **Telefone** tem a máscara "(11) 91234-5678" na digitação (`mascararTelefone`, a mesma da web) e aparece com
  `formatarTelefone`. O schema guarda só os dígitos (10 ou 11). O `TextInput` não tem evento de colagem: o código do
  país só sai quando o número chega inteiro num campo vazio (`mascararTelefoneNoCampo`); na digitação nenhum dígito
  sai.
- **Ligar e WhatsApp** usam links montados só a partir do telefone no formato do contrato (`linkDeLigacao`,
  `linkDoWhatsApp`); telefone fora do formato não gera link.
- **"Hoje" no fuso da unidade** com `hojeNoFuso`, que tem alternativa para aparelhos cujo motor JavaScript
  (Hermes) não traz o `Intl` completo.
- **Dados frescos ao voltar**: telas que mostram dados recarregam com `useFocusEffect`, assim a lista e a página
  do potencial já refletem um contato registrado na tela seguinte.
- **Estado só nos retornos das promessas**, nunca `setState` síncrono dentro de efeito (regra
  `react/set-state-in-effect` do lint).
- **Acessibilidade**: rótulo em todo campo (`accessibilityLabel`), erro anunciado (`accessibilityLiveRegion`),
  opções como grupo de escolha única (`radiogroup`/`radio`), botões com estado de ocupado e desabilitado.

## Verificação

Não há emulador na CI. Antes de abrir o PR, rode:

1. `npm run typecheck -w @central/mobile` e `npm run lint`;
2. `npx expo export --platform android` dentro de `apps/mobile`: empacota com o Metro e compila para o Hermes,
   provando que todos os imports resolvem (inclusive `@central/contratos`);
3. o app no Expo Go ou num emulador, contra o ambiente local (`npm run dev:mobile`).
