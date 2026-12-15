# @venore/plugin-colabora — instruções para o Claude

Plugin do Venore Docks, instalado no core como dependência git (`@venore/plugin-colabora`, repositório
`venore-docks/venore-plugin-colabora`, antes `venore-plugin-zammad`). O **Zammad é o motor** (dados, regras,
gatilhos); o Colabora é a interface. Este repo não roda sozinho: typecheck, lint e build rodam **a partir do
core**. Visão geral: `README.md`.

## Regras de arquitetura

São as mesmas do core: `AGENTS.md` (camadas handler → service, `OperationResult<T>`),
`.claude/rules/plugin-routes.md` (toda rota em `routes/route-table.ts`),
`.claude/rules/css-tokens.md` (só tokens shadcn) e `.claude/rules/ui-design.md` (telas que guiam:
cor só para o que pede ação, uma ação principal por bloco, o secundário recolhido, um nível de caixa).
O Colabora é a referência dessa regra.

## Pontos que importam

- **O Zammad é a fonte da verdade dos campos.** O plugin não duplica formulário. O setting
  `colabora.wizard` guarda só a apresentação: etapas, ajudas, nomes e setores ocultos. A chave de um
  campo que sumiu do Zammad é ignorada sem erro.
- **Toda ação da pessoa vai com `X-On-Behalf-Of`** (`shared/zammad-client.ts`). O dono do token pode
  não ter acesso a nenhum grupo: no Zammad da FEM, o admin tem `group_ids: {}` e por isso enxerga
  0 tickets. Sem o header, a busca volta vazia e a criação esbarra em permissão de grupo.
  Única exceção: vínculos pai/filho (`shared/ticket-links.ts`) vão pela conta da integração (docs §3.5).
- **`/core_workflows/perform` não aceita token** (testado no 7.2.2: "Token authorization failed").
  Por isso existe `shared/workflow.ts`. Ao estender esse avaliador, adicione um caso em
  `workflow.test.ts`, que roda contra o recorte real em `shared/__fixtures__/fem-schema.ts`.
- **Campos condicionais (v1.11.0)**: o formulário NÃO é fixo por setor. `resolveForm(rules, setor, apresentação,
  respostas)` (`shared/form.ts`, puro) reavalia os Core Workflows com as respostas até estabilizar, descarta resposta de
  campo oculto e encaixa o campo dependente na etapa de quem o libera. Roda no wizard (a cada resposta), no diálogo do
  filho e no servidor (`create-ticket`, `create-child-ticket`). As regras vão ao navegador já recortadas
  (`formRules`: só atributos perguntáveis e workflows que mexem neles). Nunca montar a lista de campos de
  `sector.steps` no servidor: ela é a do formulário com as respostas VAZIAS.
- **Dicas na abertura (v1.23.0)**: booleano do Zammad com prefixo `dica_` = dica ("… Resolveu?"), mostrada por Core
  Workflow como qualquer condicional. Sim → `resolvedTip` (`shared/self-service.ts`, puro): o wizard troca "Continuar" por
  "Registrar e encerrar" e `create-ticket` cria sem título/descrição da pessoa, só com os campos até a dica
  (`fieldsUntilTip`) e `resolvido_na_abertura = true` (está em `NEVER_ASKED`); um gatilho do Zammad leva a Finalizado.
  Resolvidos na abertura ficam fora de `statsScope`. Configuração no Zammad: `docs/zammad-fem.md` §3.8. Testes contra
  `__fixtures__/support-tips-schema.ts` (recorte real + as dicas de Suporte).
- **Abrir em nome de outra pessoa (v1.25.0)**: só em setor que quem abre atende (`managedGroupsFor` em `directory.ts` =
  `full`/`change`; vai ao wizard como `openForOthersGroupIds`). Regras puras em `shared/requester-choice.ts`
  (`decideCustomer`, busca saneada para a query do Zammad, rodapé "por X, em nome de Y"). `create-ticket` recalcula o
  setor, lê a conta escolhida (`users/{id}`, ativa) e grava `customer_id` = ela; o `X-On-Behalf-Of` continua sendo quem
  abriu e o artigo vai `web`/`Customer` com `origin_by_id` = a pessoa: o Zammad a trata como AUTORA (`from`), com
  `created_by` = quem registrou. Toda leitura de autor usa `articleAuthorId` (`origin_by_id ?? created_by_id`). Busca:
  `features/search-requesters` (token da integração).
  Agente sem ser gestor não enxerga o chamado na fila (`viewerMode`): `CreatedTicket.canFollow` = false e a tela não
  mostra o link. **Alterar solicitante** (`features/change-requester`, `PUT tickets/{id}` com `customer_id`, `requesterChangeBlock`
  no servidor e em `TicketDetail.canChangeRequester`): mesma regra de setor, chamado não Finalizado, também na visão de
  solicitante de quem abriu o chamado para si; histórico = atributo `customer` do Zammad (`kind: "requester"`).
- **Transferir para outro setor (v1.36.0)**: regra pura em `shared/sector-transfer.ts` (quem atende ou o gestor, na visão da
  equipe; nunca em Concluído/Finalizado; motivo obrigatório). `features/transfer-sector` reaproveita `resolveChildTarget`
  (modo `sector`: mesma lista de destinos e mesmos campos do "pedir a outro setor") e faz UM PUT: `group_id` + campos do
  destino remontados com `resolveForm` + `owner_id` 1 + Novo (`transferTargetStep`) + nota interna com o motivo. O
  diálogo (`routes/views/sector-transfer.tsx`) carrega os campos por `getChildFormAction`. O retrato do push guarda o setor
  (`push_state.group_id`): chamado que chega já em Novo avisa os gestores do destino. Testado na FEM (2026-12-09, pela
  tela do Zammad): a troca de grupo exige `create` (ou mais) no DESTINO; só `read` é recusado. Por isso os destinos
  são `transferableGroupIds` (`team-rules.ts`), na tela (`transferGroups`) e no servidor, E o que os Core Workflows de
  grupo da tela `edit` permitem (`transferGroupsAllowedByZammad`: o Zammad recusa o resto com "Invalid value for field
  group_id"; na FEM o workflow 29 tira os setores de quem tem função de cliente e os 30–33 devolvem por função). Quem transfere e não atende o
  destino perde o acesso de equipe ao chamado. O PUT do plugin em si (com nota e Novo) ainda não rodou no real:
  `scripts/e2e-transfer-sector.mjs --confirm`.
- **Banco do plugin (v1.13.0)**: schema `colabora` (`database/schema/index.ts`, migrations em `migrations/`). O Zammad
  segue a fonte da verdade do estado ATUAL; o banco guarda eventos (idempotentes por `event_id`), intervalos
  (derivados, trocados por inteiro em transação), notas do plugin e número → id dos chamados criados pelo portal
  (`shared/ticket-number-registry.ts`: a busca do Zammad demora a indexar chamado novo). Acesso só por `shared/ticket-store.ts`. Migration
  nova: mudar o schema e rodar `scripts\db-generate.ps1 -Name <nome>` (nunca editar `_journal.json`); testar com
  `scripts\run-tests.ps1 -Integration` (PGlite). Leitura do banco que falha não pode derrubar tela (try/catch).
  Scripts `.ps1` só em ASCII.
- **Contagens (v1.14.0)**: todo número de chamado sai de `shared/ticket-state.ts` — `isOpenTicket` (só Finalizado encerra),
  `isAwaitingDecision` (Novo, Em análise, Autorizado, Reavaliação, com ou sem responsável), `isAwaitingRequester` e
  `isCustomerWaiting` ("solicitante respondeu": ignora a abertura, chamado aberto pelo próprio responsável e Aguardando
  solicitante). A tela do chamado usa `requesterRepliedAfterAgent` (pela conversa). Nunca refazer essas regras num serviço.
  Tempo ("há 3 h"), setor ("Pai > Filho") e rótulo numerado vêm de `shared/format.ts`.
- **Fila (v1.14.0)**: etapas em `shared/queue-buckets.ts` (`STAGE_GROUPS` agrupa; estado desconhecido vai para "outros" quando o
  Zammad tem o fluxo da FEM). A navegação é `routes/views/stage-nav.tsx`: gaveta no celular, coluna de `md:` em diante.
- **Select do Radix dentro de Dialog consome o primeiro clique no botão seguinte**: nos diálogos use `<select>` nativo
  (`AgentSelect` em `decision-actions.tsx`).
- **Escrita exige a pessoa**: `zammadRequest` com POST/PUT exige `onBehalfOf` no tipo e recusa e-mail vazio.
- **O servidor remonta o formulário** em `create-ticket` (setor, campos visíveis e obrigatórios)
  e não confia no que vem do navegador. As regras de validação ficam em `shared/answers.ts`, que é
  puro e é usado pelos dois lados.
- **Datas e horas**: `datetime-local` não tem fuso, e o plugin fixa `-03:00` (`LOCAL_UTC_OFFSET`).
  Booleanos nunca vêm pré-marcados, para que a pessoa responda de fato.
- **Settings são de leitura pública**: segredo nunca vai em setting, só em variável de ambiente.
- **"Ver como" tem dois modos**: só leitura (padrão) e **"agir como"** (permissão `colabora.act-as`, checada no
  servidor a cada request). No "agir como", `writeAs(requester)` (`shared/act-as.ts`) põe o id do alvo no Zammad no
  `X-On-Behalf-Of` de TODA escrita, e todo handler de escrita passa por `runActAs` (`shared/act-as-server.ts`): guarda
  (só chamado com a tag `teste`, lida sem cache; criação bloqueada; alvo que administra o portal bloqueado), auditoria
  (`recordAuditEvent`, `colabora.act-as.<ação>`) e nota interna "Ação executada por X em nome de Y" (como o admin
  real; como o alvo só se ele for da equipe, porque o Zammad torna público o artigo de cliente).
  `COLABORA_ACT_AS_ALLOW_REAL=1` libera chamados reais e alvos admin. Handler de escrita NOVO: envolver em `runActAs`
  e usar `writeAs`. E2E no Zammad real: `scripts/e2e-act-as.mjs --confirm`.
- **"Ver com o papel" (admin do portal que também atende)**: cookie `colabora_role_view` (`shared/role-view.ts`, `manager`|`agent`) só RESTRINGE: `capStaffRole` limita o papel de `staffRoleFor` e `requesterIsColaboraAdmin` vira falso (formulário deixa de liberar todos os setores). Só vale para o próprio admin, conferido a cada leitura, e não no "ver como" de outra pessoa. Seletor em `routes/views/role-view-switch.tsx`.
- **Só Finalizado encerra (v1.10.0)**: `FLOW_STEPS` marca `closed` só em Finalizado; Não autorizado (o solicitante
  reenvia) e Concluído são chamados em aberto — entram nas listas, na carga da equipe e na regra do pai com filho em
  aberto. O Zammad continua com o tipo "fechado" em Não autorizado (docs §1.1); o plugin decide pelo NOME do estado.
  O cabeçalho do chamado (`FlowProgress`) e o selo (`StateBadge`) mostram o cadeado só no que encerra.
- **Leitura da equipe em cache (v1.10.0)**: `shared/manager-snapshot.ts` guarda em memória a leitura 1 + N buscas (fila
  e cada agente) que Fila, Início do gestor, Equipe e carga por agente compartilham: fresca por
  `COLABORA_QUEUE_CACHE_SECONDS` (padrão 20 s; 0 desliga), até 1 min entrega o antigo e atualiza em segundo plano (v1.33.5;
  eram 5 min), TODA escrita do `zammadRequest` (POST/PUT) a descarta (`onZammadWrite`) e de novo 3 s depois (gatilhos),
  e o webhook do Zammad também descarta. Sem webhook, mudança feita direto no Zammad aparece em até 1 min. Cache é por processo: serve ao Coolify (processo único); em serverless valeria por instância.
- **Desempenho (v1.9.1)**: o Zammad leva 0,2–0,8 s por chamada; o que pesa é a QUANTIDADE de chamadas em
  sequência. `resolveRequester` roda uma vez por requisição (`cache` do React) e a conta no Zammad fica 5 min em
  cache; solicitante e tags (uma leitura por chamado) só para as linhas que vão para a tela. `COLABORA_TIMING=1`
  registra cada chamada ao Zammad (caminho, status, duração) no log do servidor.
- **Catálogos e buscas (medido na FEM em 2026-12-11)**: papéis, equipe, esquema, estados, prioridades e calendário ficam em
  `sharedSwrCache` (`shared/snapshot-cache.ts`, em `globalThis`): leitura ÚNICA mesmo com várias telas pedindo juntas,
  e depois de fresco entrega o antigo enquanto atualiza em segundo plano (equipe 5 min + até 15; esquema 5 + até 30;
  estados/prioridades 10 min + até 1 h; calendário 1 h + até 6). Catálogo novo = `sharedSwrCache`, nunca `let cache` no
  módulo. Toda busca de chamados passa por `searchTickets` (`shared/ticket-search.ts`): vai SEM `expand` (3x mais
  rápida; 5–14 s viram ~1,7 s com seis juntas) e os nomes de estado/setor/prioridade vêm dos catálogos
  (`shared/ticket-names.ts`, puro); formato inesperado ou id fora do catálogo refaz a busca com `expand`
  (`COLABORA_SEARCH_EXPAND=1` força o modo antigo). Nunca chamar `tickets/search` direto num serviço. Tags
  (`shared/tag-cache.ts`, puro): valem enquanto o `updated_at` do chamado não mudar (o Zammad o muda ao pôr/tirar tag),
  por até 1 h.
- **Toda ação na tela mostra que está carregando**: links de navegação com `LinkPending` (`useLinkStatus`) e
  `router.refresh()` sempre dentro da mesma transição do botão (`startTransition(() => router.refresh())`), para o
  botão seguir ocupado até a tela atualizar.

## Fluxo de atendimento da FEM (v1.1.0) — ler `docs/zammad-fem.md` antes de mexer

- Estados reconhecidos **por nome** (`shared/flow.ts`): Novo → Em análise → Autorizado → Atribuído →
  Em andamento → Concluído → Finalizado, com Não autorizado → Reavaliação. Atribuído (v1.9.0) é opcional no Zammad:
  atribuir leva a ele (`stepAfterOwnerChange`) e o agente passa a Em andamento com "Iniciar atendimento".
  Fora deles, comportamento genérico antigo.
- **Cliente nunca manda `state_id`**: decide por botões que criam artigo `web`/`Customer`/público com a
  palavra de controle no ASSUNTO (`[APROVADO]` `[AJUSTAR]` `[REJEITADO]` `[NAO_RESOLVIDO]` `[REENVIAR]`);
  os gatilhos do Zammad mudam o estado (`features/customer-respond`). Mudar uma palavra = mudar o gatilho.
- A API não aplica os Core Workflows de ESTADO: as transições da equipe são validadas no servidor (`canMoveTo` em
  `agent-update-ticket`). "Não autorizar" exige motivo, enviado como nota PÚBLICA no mesmo PUT.
- **Mas a API aplica os OBRIGATÓRIOS** (422 "Missing required value"). Antes do PUT, `missingForChange`
  (`shared/transition.ts`) avalia a tela `edit` com o estado de destino: motivo da pausa vem do diálogo; tempo previsto
  e prazo sem valor ganham 1 dia útil (`DEFAULT_ESTIMATE`, `defaultDeadline` pelo calendário do Zammad,
  `shared/calendar.ts`); qualquer outro vira erro claro. Nunca fixar no código quais campos cada estado exige.
- **Papel é do chamado (v1.15.0)**: `viewerMode` (`shared/access-rules.ts`) — quem abriu o chamado e não é o responsável é
  solicitante nele (agente, ou gestor/admin de OUTRO setor), sem painel de equipe nem cronômetro; só decide em
  Concluído. EXCEÇÃO (v1.25.0): gestor/admin que abre chamado do setor que ele ATENDE (`managesGroup`, calculado em
  `loadTicketForViewer` por `managedGroupsFor`) mantém os controles de gestão. Antes disso, valia também no próprio setor.
  Prioridade (`canSetPriority`), tempo previsto, prazo e "Mudar estado manualmente" são só de gestor/admin, na
  tela E no servidor. A resposta PÚBLICA de quem abriu e não atende é sempre de solicitante, mesmo com os controles de
  gestão (`repliesAsRequester`: artigo `web`/Cliente, sem o diálogo da resposta). Cronômetro por etapa: `shared/stage-timers.ts` (puro, do histórico do Zammad; gestor, admin e
  agente veem todas as etapas e o total desde a v1.26.1, solicitante nada: o dado nem sai do servidor).
- **Cronômetros registrados (v1.16.0)**: `shared/timer-sync.ts` lê o histórico do Zammad e grava eventos
  (`timer-events.ts`, puro) e intervalos corridos+úteis (`intervals.ts`, puro) no banco; roda a cada leitura da
  equipe (`get-ticket`) e em "Atualizar registros" (`features/sync-sector-timers`). Sem responsável é o usuário 1
  (`null` no evento = "não informado", herda o anterior). Painel do setor: `features/get-sector-timers` +
  `shared/sector-timers.ts` (puro) + `routes/views/sector-timers-view.tsx`. O cronômetro ao vivo da tela do chamado
  (`stage-timers.ts`) segue calculado do histórico; o painel do setor lê SÓ o que foi registrado.
- **Tempo e prazo (v1.19.0)**: `shared/time-budget.ts` (puro, servidor e navegador). Previsto = esforço em horas úteis
  consumido SÓ em Em andamento; prazo em horas úteis até vencer e corrido depois; "em risco" = previsto − trabalhado > horas
  úteis até o prazo. Só nas `BUDGET_STEPS` (= `DEADLINE_STEPS`). O servidor mede até `measuredAt` (`buildTimeBudget`: no
  chamado pelo histórico, `effortFromHistory`; nas listas pelos intervalos do banco, `shared/ticket-budgets.ts`, uma leitura
  por lista) e a tela soma só o que passou desde então (`liveBudget`, barato a cada segundo). O calendário vai ao navegador
  serializado (`serializeCalendar`). Telas: `routes/views/time-budget.tsx` (`TimeBudgetPanel`, `BudgetInline`, `useNow`
  começando em `measuredAt` para a hidratação bater, `LiveRefresh` 60 s) e `dashboards/manager/now-panel.tsx` (Agora no
  setor, também na página do agente). Fila ordena por `?ordem=prazo`.
- **Início do gestor com gráficos (v1.18.0)**: regras puras em `shared/manager-insights.ts` (prazos, entraram × finalizados,
  tempo até finalizar, gargalo por etapa, carga por estado, "Precisa de você"); o serviço é `getManagerDashboard` (junta a
  leitura da equipe e o banco) e os gráficos são componentes cliente em `routes/views/dashboards/manager/charts/` com
  `ChartContainer` do core (`recharts` é peer). Prazo só vale com responsável em `DEADLINE_STEPS`. Finalizado = intervalo
  atual em Finalizado no banco; sem registro, `close_at`/`updated_at` do Zammad. A leitura da equipe é UMA (abertos +
  encerrados); "só abertos" filtra. Registro pendente = sem registro OU estado/setor/responsável diferente do Zammad
  (`shared/history-coverage.ts`); o handler registra até 12 com `after()` e "Atualizar registros" até 40 por clique.
  **Recorte das contas (v1.22.0)**: toda estatística (Início, Tempos do setor, registro pendente) passa por `statsScope`
  (`shared/manager-snapshot.ts`): só chamados que a pessoa ENXERGA na leitura da equipe e que não são de teste. Os
  intervalos do banco passam por `countableRows` (o banco guarda o setor antigo; chamado que saiu do alcance da pessoa
  deixava um intervalo aberto contando até agora). "Finalizados" só de chamados do mesmo conjunto de "entraram".
  Chamado de teste = `isTestTicket` (`shared/test-tickets.ts`, puro): exceções por número, setores de teste, tags (busca
  `tags:<tag>` na leitura da equipe) e título "TESTE" (padrão do gatilho 25). Regras no setting `colabora.test-rules`
  (`/admin/colabora/testes`), classificadas a cada leitura — nada gravado em chamado ou banco; salvar descarta o cache.
  Nunca das listas. A guarda do "Agir como" NÃO usa essas regras (continua só a tag `teste`, lida sem cache).
  Filtro de setores: `shared/sector-tree.ts` (puro; `?setor=<id>` exato ou `?area=<principal>` inteiro) +
  `routes/views/sector-filter.tsx` (cliente, "+N") + `sector-filter-links.ts`; vale no Início, Tempos e Fila (`countOf` dá o número de chamados); a Equipe só entende `?setor=`.
- **Diálogo da resposta (v1.29.0)**: resposta PÚBLICA da equipe em Novo/Em análise (gestor) e Atribuído/Em andamento
  (responsável) abre um diálogo que bloqueia (`ReplyOutcomeDialog` em `routes/public/ticket-actions.tsx`): aguardar o
  solicitante, só responder ou concluir (só o responsável em Em andamento; filho aberto desabilita). Novo/Atribuído
  iniciam a etapa (Em análise/Em andamento) pelo `agentUpdateTicket`. Regra pura ÚNICA em `shared/reply-outcome.ts`
  (`replyPlan`, tela via `AgentControls.replyChoice` e servidor em `reply-ticket`). Aguardar grava `retorno_espera` (volta)
  e `aguardando_desde` no mesmo PUT; gatilhos e agendador do Zammad fazem a volta, o lembrete diário e o Finalizado em 7
  dias (tag `sem-respostas-do-solicitante`). Sem os campos no Zammad, Em análise não aguarda. Não há mais botão
  "Aguardar solicitante" no Próximo passo; "Retomar sem resposta" volta à origem. Plano: `docs/plano-responder-e-aguardar.md`.
- **Hierarquia da tela do chamado (v1.48.0)**: a coluna tem três seções com título (`SectionHeading` em `ticket-view.tsx`):
  **Pedido** (a 1ª mensagem, fora da conversa: `splitOpening` + `OpeningRequest`, respostas do formulário abertas),
  **Divisão do trabalho** (só equipe: pai, `ChildTickets` com `id="filhos"` e o Planner; os filhos SAÍRAM da barra de
  propriedades) e **Conversa** (`#conversa`: o resto das mensagens e a caixa de resposta). No topo, o atalho "Ir para a
  conversa" (`conversationJump`, `shared/conversation-jump.ts`, puro): com resposta nova (`customerWaiting` na equipe,
  `awaitingYou` no solicitante) vira o aviso âmbar, no lugar dos antigos banners "respondeu". "Ver filhos" no Próximo
  passo rola até `#filhos`. Mockup: `docs/mockups/chamado-hierarquia.html`.
- **Em pausa (v1.12.0)**: só sai para Em andamento; responsável e gestor pausam/retomam. Um Em andamento por agente
  (`inProgressToPause`): iniciar/retomar pausa os outros do responsável (motivo `urgencia`) ANTES do PUT e os
  devolve se ele falhar. Tempo previsto só a equipe vê; prazo de entrega, todos.
- Audiência dos setores também vem do Zammad: workflows da máscara de criação em `ticket.group_id`
  (`allowedGroupIds` + `groupsAllowedByZammad`).
- Gestor = `report` OU função `<Setor> - Administrador`.
- Cores do fluxo: `FLOW_BADGE` em `routes/public/palette.ts` (só tokens; só a bolinha do selo e o ícone da tag).
  Botões de decisão por peso (`FlowEmphasis` em `public/flow-actions.tsx`: 1º cheio, 2º contorno, resto texto),
  nunca na cor do estado.

## Verificar contra o core

**Sempre pelo PowerShell** (no Git Bash o vitest do core falha com erros enganosos) e **com o script**, que é
seguro para uso em paralelo (mutex global; restaura o core ao fim; nunca faz build nem toca banco):

```powershell
powershell -NoProfile -File scripts\verify.ps1                      # testes + tsc + lint deste repo
powershell -NoProfile -File scripts\verify.ps1 -Plugin C:\caminho   # de outra cópia/worktree do plugin
powershell -NoProfile -File scripts\verify.ps1 -Only tsc            # só uma etapa (tests | tsc | lint)
```

Dura 1–2 min (e pode esperar a vez de outra verificação). Termina com o bloco `VERIFY` e código de saída
diferente de zero se algo falhou. Não rode `npm install`/`npm run build` e não crie junctions à mão.

## Estrutura do Colabora (v1.0)

Chave do plugin: **`colabora`** (a rota de admin é `/admin/<chave>`). Antes era `zammad`; as permissões
`zammad.*` e o setting `zammad.wizard` antigos ainda são aceitos/lidos como reserva (`shared/permissions.ts`,
`shared/wizard-config.ts`).

Uma só base de telas, **duas superfícies**: o **portal** (`/colabora/…`, dentro da casca do Venore Docks) e o **app
PWA** (`/ext/colabora/app/…`, sem a casca). Mesmos caminhos relativos, mesmas telas, moldura diferente
(`shared/routes.ts`: `PORTAL_SURFACE`/`APP_SURFACE`; o código recebe só `surfaceKey: "portal" | "app"`).

- `routes/views/*` — as telas (server components) compartilhadas: `dashboard-view`, `my-tickets-view`,
  `new-ticket-view`, `ticket-view`, `assigned-view`, `queue-view`, `team-view`, `team-agent-view`;
  `dashboards/{customer,agent,manager}-dashboard`; moldura `frame.tsx` (portal = pílulas, app = `routes/app/shell.tsx`
  com abas); navegação por papel `nav.ts`; entrada com login+papel `context.ts` (`enterSurface`); consulta
  `query.ts`.
- `routes/entries.tsx` liga rota → view; `routes/route-table.ts` declara as rotas; `routes/legacy.tsx` redireciona
  os endereços antigos (`/chamados…`, `/ext/zammad/app…`).
- `routes/public/*` — peças de UI compartilhadas (conversa, caixa de resposta, wizard, lista, paleta). O nome da
  pasta é histórico.
- **Papéis** (`shared/access-rules.ts`): `customer` | `agent` | `manager` | `admin` (viewer do `getAppViewer`).
  Todos têm `colabora.tickets` (papel "Colaborador"); agente/gestor/admin vêm dos papéis do **Zammad**.
- **Dashboards por papel**: colaborador → `CustomerDashboard`; agente → `AgentDashboard` + `CustomerDashboard compact`;
  gestor/admin → `ManagerDashboard` + `CustomerDashboard compact`.
- Regras de UI: tokens do tema apenas (nunca hex/rgb), Tailwind com classes literais, mobile-first (base sem prefixo
  e depois `sm:` `md:` `lg:`), propriedades lógicas (`ms-`/`ps-`/`start-`), acessível (labels, aria, foco visível).
  As telas servem ao desktop (`max-w-5xl`) E ao celular (`max-w-2xl`, PWA).

## Frentes de trabalho em paralelo (branch `feat/colabora`)

Cada frente trabalha numa worktree própria (`C:\dev\venore\_wt\colabora-<frente>`) e só edita os SEUS arquivos;
compartilhados (`routes/route-table.ts` fora do `admin:`, `entries.tsx`, `legacy.tsx`, `views/{frame,nav,context,
query,dashboard-view,ticket-view}`, `routes/app/shell.tsx`, `index.ts`) ficam com o dono da integração.

## Versão

`package.json#version` = tag `vX.Y.Z` = `manifest.ts#version`. O workflow `tag-release` cria a tag
quando a versão nova chega no `main`. O repo precisa ser **público**, senão o install na Vercel falha.

## Conversa do chamado (v0.2.0)

- **Zammad headless**: nenhuma tela linka para o Zammad. Todo acesso a UM chamado passa por
  `shared/own-ticket.ts` (`loadOwnTicket` exige `customer_id` = a pessoa; 404 igual para alheio) e só
  lê artigos públicos (`loadPublicArticles`). A rota de anexo (`routes/api/attachment.ts`) revalida
  ticket + artigo público + anexo antes de repassar o stream.
- **Autor da mensagem** = `created_by_id` do artigo (não `sender`: um agente que abre o próprio
  chamado aparece como `Agent`). HTML dos artigos vira texto em `shared/html-text.ts` (nunca renderize
  o HTML do Zammad).
- **Escrita NÃO testada contra o Zammad real** (responder, encerrar, reabrir). Encerrar/reabrir só
  para quem tem `ticket.agent`/`admin` (`canManageTicketState` em `shared/own-ticket.ts`, lê
  `GET /roles?expand=true`; vale no botão e no servidor). Estados via `new`/`closed` por nome.
  Resposta em chamado encerrado tenta reabrir (best-effort). **Só fora do fluxo da FEM** — dentro dele,
  `change-ticket-state` recusa e a reabertura não acontece (ver a seção do fluxo acima).
- **Resumo das respostas** no 1º artigo (`composeBody`) é extraído por `extractFormAnswers`
  (`shared/html-text.ts`) e exibido como lista; mudar o formato do resumo exige mudar os dois.
- **"Responder" a uma mensagem da equipe** (como no WhatsApp): o navegador manda só o `quoteArticleId`;
  o servidor lê a mensagem e monta o bloco `<blockquote><p><strong>autor</strong></p><p>trecho</p>
  </blockquote>` no INÍCIO do corpo (`composeReplyBody` em `answers.ts`). Para a equipe é uma citação
  normal no Zammad; o portal a extrai (`extractReplyQuote`, só em mensagens da própria pessoa) e
  mostra como cartão, linkando (`#msg-<id>`) à mensagem original achada por autor + trecho
  (`linkQuotes`). Os dois lados dependem desse formato — mude os dois juntos.
- **App do agente/gestor (PWA)** em `routes/app/`. Papéis (`shared/access-rules.ts`, puro e testado):
  `customer` | `agent` | `manager` | `admin`, derivados dos papéis do Zammad por `staffRoleOf` (`admin` >
  `report` > `ticket.agent`). **Agente só vê/trabalha o que está COM ele; NÃO vê a fila (owner_id 1) nem
  aloca.** Só gestor/admin veem fila e equipe, alocam (`ownerId` em `agent-update-ticket`, destino validado
  por `assigneesFor`) e mexem em estado/prioridade de chamado alheio; responder/nota só no chamado dele
  (`canWorkTicket`). Toda leitura de chamado: `loadTicketForViewer(requester, id, asAgent)`; notas
  internas só com `includeInternal`. Resposta pública do agente = artigo `email` com `to`; nota = `note`
  interna; **nunca** citar nota interna em resposta pública. Escritas do agente/gestor NÃO foram testadas
  no Zammad real (só leituras: busca `owner_id:`, papéis, `users/search?query=role_ids:`).
- **Diretório** (`shared/directory.ts` + `team-rules.ts`): papéis (`roles?expand=true`) e a EQUIPE por busca
  `users/search?query=role_ids:N` (lista completa de usuários passa de 500 e leva ~10 s/página — não usar).
  Acesso a grupo = usuário ∪ papéis; "dono" do grupo = `full`/`change`. Cache fresco por 5 min (até 15 min entrega o
  antigo e atualiza em segundo plano); "Recarregar do Zammad" no admin zera todos os catálogos.
- **App instalável (v1.17.0)**: nome, ícone, manifest, convite e `<head>` do iOS são do CORE (Configurações → Apps
  instaláveis, `platform/installable-apps`). O plugin só declara o app em `contributions.ts` (`installableApps`) e o
  `generateMetadata` do app (`routes/app/metadata.ts`) NÃO pode declarar `manifest`/`icons`/`appleWebApp` (substituiria o
  do core). `/api/colabora/app/manifest` e `/icon` (+ `shared/app-manifest.ts`, `icon-source.ts`) ficam só para apps
  instalados antes da v1.17. Caminhos das duas superfícies em `shared/routes.ts`; o wizard recebe só
  `surface: "portal" | "app"` (função não atravessa servidor→cliente). Actions revalidam as DUAS superfícies.
- **Avisos push (v1.20.0)**: `shared/push-diff.ts` (puro: quem recebe o quê, comparando o retrato do banco
  `colabora.push_state` com o chamado atual) e `shared/push-notify.ts` (lê chamado/artigos em nome do responsável ou do
  solicitante, grava o retrato ANTES de enviar, uma mudança por vez por chamado). Entradas: toda escrita do
  `zammadRequest` (`notifyWrite` → `scheduleFromWrite`, 2,5 s depois) e o webhook `routes/api/zammad-webhook.ts` (HMAC SHA1
  com `COLABORA_WEBHOOK_SECRET`). Botão do menu do portal: é do CORE (sistema de notificações, core 0.9.54); o plugin só tem o sino no `AppShell`. Regra
  nova de aviso = caso em `push-diff.test.ts`.
- **Quadro de TV (v1.39.0)**: `/ext/colabora/app/tv` (standalone, SEM login de pessoa) entra por PIN de 6 dígitos. Admin em `routes/admin/tvs`
  (`features/manage-tv-screens`, `settings.manage`); tabelas `tv_screens`/`tv_sessions` (PIN só como hash scrypt; cookie `colabora_tv` com token
  aleatório, só o hash no banco; `shared/tv-auth.ts`, `tv-store.ts`). Regras puras: `shared/tv-pin.ts` (PIN, limite de 5 erros/1 min em memória) e
  `shared/tv-board.ts` (buckets, sinal do cartão, `settleScale`). Só o administrador do Colabora (`settings.manage`) cria telas, para QUALQUER setor, e repassa link e PIN aos administradores de setor. A leitura é em nome de GESTORES dos setores da tela (`shared/tv-reading.ts` + `tv-readers.ts`: escolha gulosa de quem tem `full`/`change` no grupo; setor sem gestor ativo aparece como aviso no admin e some do quadro) pela MESMA `loadManagerSnapshot` em cache, recortada por `statsScope` e pelos setores da tela; o cartão NÃO traz solicitante (seria uma leitura
  por chamado), só o resumo do clique (`/api/colabora/tv/ticket`, só mensagens públicas, só de setor da tela). Rotas `tv/pair|board|ticket` são públicas no
  roteador e conferem o cookie/PIN a cada chamada. O quadro (`routes/views/tv/tv-board.tsx`) busca de 30 em 30 s e acha a escala por bucket (`useFit`).
- **Planner (v1.21.0)**: plugin `venore-plugin-planner`, usado nos dois sentidos, sempre por
  `importActivePluginBarrel` (nunca import direto). Só o Planner declara a dependência (opcional, para o Colabora):
  declarar também aqui fecha um ciclo, e o core bloqueia os dois plugins (`resolve-dependencies.ts`). Daqui para lá: `shared/planner-bridge.ts` (contrato estrutural do
  barrel dele; mudar lá = mudar aqui), aba `planner` em `nav.ts` (só equipe e só com `viewer.hasPlanner`, preenchido em
  `context.ts`), telas `routes/views/planner-view.tsx` (moldura do Colabora + conteúdo do Planner) e a seção no chamado
  `routes/views/ticket-planner.tsx` (desde a v1.48.0 na seção "Divisão do trabalho" de `ticket-view.tsx`, não nas
  propriedades nem na barra contextual; o bloco recolhe e o "Editar planner" abre um diálogo, tudo do lado do Planner). De lá para cá: o barrel exporta
  `getPlannerTicketContext` (`features/get-planner-context`: equipe do chamado pela mesma regra da tela, `viewerMode`
  "agent", e a equipe do setor com e-mail; "ver como" = null) e `PORTAL_TICKET_BASE`.
  Com tarefa ligada a chamado (Planner v0.4): o barrel exporta também `getPlannerTickets` (estado, responsável e prazo
  de vários chamados, em nome de quem vê; sem acesso = fora da lista) e `recordPlannerEvent` (eventos do Planner no
  Histórico: `plugin_notes` com `kind = "planner"`, juntados ao histórico do Zammad em `loadHistory`; nada vai ao
  Zammad). Do Planner o Colabora usa ainda `countOpenTicketTasks` (aviso de tarefas abertas no "Concluir",
  `shared/conclude-warning.ts` + `routes/views/ticket-data.ts`; nunca bloqueia), opcional no tipo: um Planner antigo
  segue funcionando. As tarefas do chamado em outros planners, "Nova tarefa…" e "Vincular…" ficam dentro do
  `TicketPlannerSection` (Planner v0.5; o `TicketPlannedIn` separado saiu).
  Para o SOLICITANTE: `routes/views/ticket-requester-plan.tsx` desenha a seção "Plano de atendimento" com
  `getRequesterPlan` + `RequesterPlanView` do Planner (só leitura; some sem nada a mostrar; fora do "ver como").
  Avisos do Planner: o barrel exporta `getPlannerTicketAudience` (e-mails de quem pode abrir o chamado: responsável,
  solicitante e gestores do setor; conta de integração, só para decidir quem RECEBE aviso, nunca para exibir) e
  `shared/push-notify.ts` chama `onTicketStateChange` do Planner quando o chamado entra em pausa ou é finalizado
  (por isso o retrato `push_state` é mantido mesmo com o push desligado, se o Planner estiver ativo).
- **Cores**: só tokens do tema (`chart-1/2/6/7`, `success`, `warning`, `primary`) em
  `routes/public/palette.ts` e `shared.tsx`. Classes do Tailwind por extenso (nunca montadas por
  string). Ícone por nome do setor via `sectorIcon()` (função de renderização, não componente).
- **Etapas automáticas**: `autoSteps` em `shared/form.ts` (escolhas sozinhas, datas juntas, rápidas em
  lotes de 3, opcionais no fim); mudar a regra exige atualizar `form.test.ts`.
- **Heredoc no Bash**: código com `\s`, `\n` ou crases em `cat <<EOF`/`node -` perde as barras — use a
  ferramenta Write/Edit.
