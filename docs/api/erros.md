# Erros da API (Problem Details)

Todo erro sai como `application/problem+json` (RFC 9457):

```json
{
  "type": "about:blank",
  "title": "Requisição inválida",
  "status": 400,
  "detail": "Alguns campos estão inválidos.",
  "codigo": "VALIDACAO",
  "requisicaoId": "6f1c0d2e-...",
  "erros": [{ "campo": "nome", "mensagem": "Informe o nome." }]
}
```

- Decida pelo **`codigo`** (estável), não pelo texto.
- **`requisicaoId`**: informe ao suporte; com ele achamos a requisição nos logs de todos os serviços.
- Toda exceção do nosso código leva `codigo`. Exceção **sem** `codigo` veio do framework ou de uma biblioteca:
  o texto original (em inglês, às vezes com detalhe interno) é trocado pelo texto padrão do status, em
  português (`DETALHES_PADRAO` em `packages/nucleo/src/erros/filtro-de-erros.ts`).
- Banco fora do ar, reiniciando, sem conexões livres ou lento para abrir uma conexão (mais que
  `BANCO_TEMPO_PARA_CONECTAR_MS`, padrão 5 s) responde **503 `INDISPONIVEL`** com `Retry-After: 5`: a requisição
  não tem culpa e pode ser repetida. O filtro reconhece a falha pelo SQLSTATE (classe 08, 57P01 a 57P03, 53300), pelo
  erro de socket ou pelo texto fixo do node-postgres (`ehBancoIndisponivel` em
  `packages/nucleo/src/erros/erro-do-banco.ts`); se uma versão nova do driver mudar o texto, o teste do pool acusa.
- Erros 5xx são sempre genéricos (nada de SQL, tabela ou stack trace). Rotas do Better Auth (`/api/auth/*`)
  usam o formato de erro dele (`{ code, message }`).

## Códigos

| Código                                                                                                                                                                  | Status  | Quando                                                                                                                                        |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `VALIDACAO`                                                                                                                                                             | 400     | Corpo, consulta ou parâmetro inválido (inclui campo desconhecido)                                                                             |
| `REQUISICAO_INVALIDA` / `CAMINHO_INVALIDO`                                                                                                                              | 400     | Formato inválido, JSON malformado, caminho ambíguo                                                                                            |
| `NAO_AUTENTICADO`                                                                                                                                                       | 401     | Sem sessão (ou sessão encerrada)                                                                                                              |
| `UNIDADE_NAO_SELECIONADA`                                                                                                                                               | 403     | Logado, mas sem unidade ativa                                                                                                                 |
| `SEM_ACESSO_A_UNIDADE`                                                                                                                                                  | 403     | Não é (mais) membro da unidade ativa                                                                                                          |
| `SEM_PERMISSAO`                                                                                                                                                         | 403     | O papel não permite a ação                                                                                                                    |
| `ORIGEM_RECUSADA`                                                                                                                                                       | 403     | CSRF: requisição de navegador vinda de outra origem (evento de segurança, vai para o log)                                                     |
| `ROTA_SEM_PERMISSAO_DECLARADA`                                                                                                                                          | 403     | Rota sem `@ExigePermissao` nem `@Publico` (falha fechada)                                                                                     |
| `CHAMADA_NAO_AUTORIZADA`                                                                                                                                                | 403     | Chamada interna sem a chave do gateway                                                                                                        |
| `ACESSO_NEGADO`                                                                                                                                                         | 403     | Outra recusa vinda do framework ou de biblioteca                                                                                              |
| `NAO_ENCONTRADO`, `CONSULTORA_NAO_ENCONTRADA`, `POTENCIAL_NAO_ENCONTRADO`, `TAREFA_NAO_ENCONTRADA`, `CURSO_NAO_ENCONTRADO`, `CONVITE_INVALIDO`, `PEDIDO_NAO_ENCONTRADO` | 404     | Não existe (ou é de outra unidade)                                                                                                            |
| `METODO_NAO_PERMITIDO`                                                                                                                                                  | 405     | Método fora da lista do gateway                                                                                                               |
| `CONFLITO`, `CODIGO_MK_DUPLICADO`, `CONTA_EXISTENTE`, `POTENCIAL_JA_CONVERTIDO`, `CONSULTORA_JA_VINCULADA`, `CURSO_DUPLICADO`                                           | 409     | Duplicidade                                                                                                                                   |
| `TAREFA_ENCERRADA`                                                                                                                                                      | 409     | Tarefa concluída ou cancelada: reabra antes de alterar                                                                                        |
| `PEDIDO_JA_RESPONDIDO`, `PEDIDO_EM_ANDAMENTO`                                                                                                                           | 409     | Pedido de titular já respondido, ou de eliminação ainda em andamento                                                                          |
| `CURSO_ARQUIVADO`                                                                                                                                                       | 409     | Curso arquivado: desarquive antes de alterar ou marcar status                                                                                 |
| `LIMITE_DE_CURSOS`                                                                                                                                                      | 409     | A unidade já tem 100 cursos, arquivados inclusive                                                                                             |
| `CONTEUDO_GRANDE_DEMAIS`                                                                                                                                                | 413     | Corpo acima de 100 KB                                                                                                                         |
| `TIPO_DE_CONTEUDO_NAO_SUPORTADO`                                                                                                                                        | 415     | Corpo que não é JSON                                                                                                                          |
| `NAO_PROCESSAVEL`, `INICIADORA_INVALIDA`, `CONSULTORA_INVALIDA`, `CONTA_INVALIDA`, `DATA_NO_FUTURO`                                                                     | 422     | Referência inválida (inclui conta de outra unidade num pedido de titular), ou contato ou conclusão (de tarefa ou de curso) com data no futuro |
| `CONTA_PROPRIA`                                                                                                                                                         | 422     | A diretora tentou eliminar a própria conta por um pedido de titular                                                                           |
| `DATA_ANTES_DO_PEDIDO`                                                                                                                                                  | 422     | Resposta de pedido de titular com data anterior ao pedido                                                                                     |
| `MUITAS_REQUISICOES`                                                                                                                                                    | 429     | Limite de tentativas                                                                                                                          |
| `ERRO_INTERNO`                                                                                                                                                          | 500     | Erro inesperado (detalhe só no log)                                                                                                           |
| `SERVICO_INDISPONIVEL`, `INDISPONIVEL`                                                                                                                                  | 503/504 | Serviço ou banco fora do ar ou lento (503 com `Retry-After`)                                                                                  |
