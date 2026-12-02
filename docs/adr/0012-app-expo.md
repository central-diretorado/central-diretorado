# 0012 — App Expo sem segredos, sessão no armazenamento seguro

- Situação: Aceita
- Data: 2026-12-01

## Contexto

Tudo que vai dentro de um app instalado pode ser extraído. O app fala com a mesma API da web.

## Decisão

- Expo (SDK 58) com Expo Router; Android e iOS.
- Login pelo Better Auth com o plugin Expo: o cookie de sessão fica no **expo-secure-store** (Keychain/Keystore),
  nunca em AsyncStorage (texto puro).
- **Nenhum segredo no app.** Só `EXPO_PUBLIC_API_URL` (pública). Fora do modo dev, o app **recusa** URL que
  não seja `https://`.
- A identidade aceita a origem do app (`centraldiretorado://`) e, só em desenvolvimento, o Expo Go (`exp://`);
  a validação de ambiente proíbe `exp://` e `http://` em produção.
- Respostas da API são validadas com os schemas de `@central/contratos` antes de chegar à tela.
- Android: `allowBackup: false` e permissões desnecessárias bloqueadas.
- Telemetria do Expo CLI desligada (`EXPO_NO_TELEMETRY=1`).

## Consequências

- Identificadores do app (`br.com.centraldodiretorado.app`) são provisórios até o domínio/organização ser
  definido (pendência).
- Builds de loja (EAS) e assinatura ficam para quando a plataforma de publicação for decidida.
