# Integração com a API — Campo Vivo

O front fala com o backend NestJS por `src/api/client.js`. O contrato do backend, lido do código dele (commit `50d6f6e`), está em [`CONTRATO-BACKEND.md`](CONTRATO-BACKEND.md). Este arquivo descreve **o que o front usa**. Não foi validado contra o backend publicado.

## Regras gerais

- `VITE_API_URL` é a URL completa do backend, sem `/api`.
- Autenticação: `Authorization: Bearer <accessToken>`. Um 401 com o token atual encerra a sessão; no login, 401 significa e-mail ou senha incorretos.
- Erros: `message` (texto ou lista) é mostrado ao usuário.
- Respostas paginadas (`{ data, meta }`) são lidas até 20 páginas de 100 itens; acima disso a tela avisa que a lista está incompleta.

## Chamadas

| Momento | Chamada |
|---|---|
| Entrar | `POST /auth/login` → `{ accessToken, user: { id, nome, email, tipo } }` |
| Recarregar com token | `GET /auth/me` |
| Sair | `POST /auth/logout` |
| Entrar como visitante | `POST /auth/visitante` com corpo `{}` e sem Authorization → `{ accessToken, expiresIn, user: { visitante: true } }`, seguido de `GET /auth/me` |
| Visitante: renovação | a mesma emissão, 60 s antes de `expiresIn` acabar |
| Visitante: sair | só descarta o token local (sem `/auth/logout`, que revogaria todos os visitantes) |
| Após entrar | `GET /lotes`, `/culturas`, `/devices`, `/readings/latest`, `/alerts?status=ativo`, `/mercado`, `/mercado/resumo` |
| A cada 30 s | `GET /readings/latest`, `/alerts?status=ativo` |
| Visão geral | `GET /dashboard/resumo?propriedade_id=&data_inicio=` (3 consultas: total, hoje, última hora) |
| Monitoramento | `GET /readings?talhaoId=&codigoDispositivo=&dataInicio=&dataFim=&limit=1000` |
| Exportar leituras | mesma rota, dividindo o período enquanto a resposta vier com 1000 itens |
| Administração → Pessoas (`ADMIN`) | `GET /users`, `POST /users/admin` |
| Cadastros | `POST /lotes`, `PATCH /lotes/:id` (nome e previsão de colheita), `POST /culturas`, `POST /devices`, `POST /mercado` |
| Reconhecer alerta | `PATCH /alerts/:id/view` (não resolve o alerta) |
| Predições de IA | `GET /predicoes/talhoes`, `/janelas`, `/fatores`, `/modelo`, `/risco`, `/vigor/:talhaoCodigo` |

## Acesso visitante

- O token do visitante fica só em memória: recarregar a página volta para o login.
- A interface é somente leitura e mostra Visão geral, Mapa, Monitoramento, Fazendas, Talhões, Colheita, Predições e Mercado (só a previsão publicada).
- Ficam ocultos: alertas e notificações, Equipamentos, empresas, equipe, cadastros, edição, qualidade da uva e Administração.
- O app não chama as rotas negadas ao visitante: `/alerts`, `/mercado` e `/mercado/resumo`.
- Mensagens de erro: 503, serviço desligado; 404, servidor sem a rota; 429, aguardar um minuto. Um 401 encerra a sessão.

## Como o front adapta os dados

- **Talhão:** o rótulo é `L-<id>`; o ID numérico é usado nas chamadas. Cultura ativa é a relação com `status: "ativo"`. Polígono em `[latitude, longitude]`; sem polígono válido, o talhão não é desenhado.
- **Propriedades:** derivadas de `/lotes`. Propriedade sem lote não aparece.
- **Leituras:** a última leitura do talhão usa o valor mais recente de cada medida. `umidade_solo` é percentual. Não há pH.
- **Situação:** compara temperatura e umidade do ar com a faixa da cultura. O solo não entra.
- **Sensor ativo:** é o status cadastrado, não indica comunicação.
- **Mercado:** cada série é um único destino, moeda e unidade.

## Predições: o que o backend precisa entregar

Segue `docs/CONTRATO_PREDICOES.md` do repositório `data-platform` (commit `48e5c42`). Dois pontos o contrato não resolve:

1. **Vínculo com o talhão (obrigatório).** O contrato usa `talhao_codigo` (`T-01`), mas o lote do backend não tem código. O front só liga uma predição quando recebe uma destas informações, e nunca liga por ordem ou nome:
   - `talhao_id` (o `id` do lote no backend) em `/predicoes/talhoes` ou `/predicoes/janelas`; ou
   - `codigo` em cada item de `GET /lotes`, igual ao `talhao_codigo`.
2. **Formato de `/predicoes/risco`.** O front espera `{ "talhoes": [{ "talhao_codigo", "nivel", "motivo" }] }`, com os talhões que não estão em risco `Baixo`, **de todas as fazendas, sem parâmetro obrigatório**. O `fazenda_id` das tabelas segue o cadastro de demonstração e não é enviado pelo front. Outro formato é mostrado como indisponível.

O front chama as rotas sem `?talhoes=` e filtra localmente. Em `/risco`, a lista precisa estar completa: um talhão vinculado que não aparece nela é mostrado como risco baixo.

`$queryRaw`: números em texto e datas em ISO completo são aceitos. Colunas `bigint` precisam ser convertidas no backend, porque não são serializadas em JSON. `/modelo` pode vir como objeto ou lista de um item.

A tela avisa que o histórico usado pelo modelo é simulado. Se isso mudar, atualize o texto em `src/screens/PredictionsReal.jsx`.

## Fora do front

A tela de logística foi removida: o app não chama `/logistica`, mesmo que o backend tenha essa rota.

## Sem fonte no backend (a tela mostra indisponível ou oculta)

Clima e previsão do tempo, recomendações e oportunidades de mercado, produtores e empresas, cadastro de propriedades, planejamento, gateways, bateria e sinal, auditoria, parâmetros de alerta e monitoramento da aplicação.

## Ainda sem tela

Resolver alerta; editar usuários, mercado e culturas; `POST /mercado/atualizar` e `/mercado/cotacao`.

## Pendência de limpeza

`client.js` ainda declara chamadas antigas que nenhuma tela usa no modo real (`/propriedades`, `/produtores`, `/auditoria`, `/monitoramento/aplicacao`). `src/data/mock.js` continua no build porque também guarda o menu e a matriz de acesso.
