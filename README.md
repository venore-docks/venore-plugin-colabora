# Colabora — chamados do Venore Docks

Repositório `venore-docks/venore-plugin-colabora` (antes `venore-plugin-zammad`), pacote `@venore/plugin-colabora`.

Plugin do [Venore Docks](https://github.com/venore-docks/venore-docks) que abre e acompanha chamados **sem o
colaborador nunca ver o sistema de atendimento por trás**: toda a experiência (solicitante, agente e gestor)
acontece no portal e no app.

## Motor: Zammad

O Colabora usa o [Zammad](https://zammad.org) como **motor**, em modo "headless":

- **O Zammad guarda e decide**: chamados, artigos e anexos, grupos (setores), funções, estados, gatilhos e
  agendador, campos customizados e Core Workflows. O formulário de cada setor é lido do Zammad, não fica no
  plugin.
- **O Colabora é a interface**: telas, fluxo guiado, validação no servidor, fila do gestor, histórico do chamado e
  as regras que a API do Zammad não aplica sozinha (as transições de estado da equipe, por exemplo).
- A conexão é por token de API (`ZAMMAD_URL`, `ZAMMAD_API_TOKEN`), sempre em nome da pessoa (`X-On-Behalf-Of`).
- A configuração do Zammad que o fluxo exige (estados, funções, gatilhos, fluxos) está em
  [`docs/zammad-fem.md`](docs/zammad-fem.md).

O repositório mudou de nome para refletir isso: o produto é o Colabora; o Zammad é o motor.

## Telas

As mesmas telas existem no portal (`/colabora/...`, dentro da casca do site) e no app (`/ext/colabora/app/...`):

| Rota | Quem | O que é |
|---|---|---|
| `/colabora` | todos | **Início**: dashboard do papel. Colaborador: "Abrir chamado" em destaque, setores liberados e resumo dos seus chamados. Agente: "Meu atendimento" (KPIs, precisam da sua resposta, em andamento). Gestor/admin: "Gestão da equipe" (fila, carga por agente, mais antigos com alocação rápida). Agente e gestor também veem o resumo de colaborador. |
| `/colabora/novo` | todos | Abertura guiada (Setor → Detalhes → Pedido → Revisão). `?setor=<id do grupo>` já começa no setor. |
| `/colabora/meus` | todos | Os chamados da pessoa ("sua vez", "em andamento", "encerrados"). |
| `/colabora/atribuidos` | agente+ | O que está com ele, com filtros e ações rápidas. |
| `/colabora/fila` | gestor+ | Os chamados dos setores que gerencia. A aba inicial, "Em aberto", agrupa todos os abertos por etapa; depois uma aba por estado (Novo … Finalizado). Filtros `?etapa=`, `?setor=` e `?ordem=idade|prioridade`; decisão e alocação na linha. |
| `/colabora/equipe`, `/colabora/equipe/:id` | gestor+ | Cartões por agente (setores, carga) e a lista de cada um. |
| `/colabora/chamado/:id` | conforme o papel | A conversa (responder, citar, anexos); para quem atende: estado, prioridade e ações rápidas; para gestor: alocação. |
| `/admin/colabora` | admin do plugin | A administração (veja abaixo). |

Os endereços antigos (`/chamados`, `/chamados/novo`, `/chamados/:id`, `/ext/zammad/app...`) redirecionam para os novos.

Nenhuma tela leva ao Zammad. Anexos são servidos pelo próprio portal
(`/api/colabora/tickets/:t/articles/:a/attachments/:id`), só para o dono do chamado. As notificações
por e-mail do Zammad continuam saindo; os links dentro dos e-mails apontam para o Zammad, então
**desligue o link/`ticket_hook` dos templates de notificação do cliente** ou troque-os por um link
para `/colabora`.

## App Colabora (PWA, fora da casca do portal)

Uma superfície própria para celular, instalável como app: **`/ext/colabora/app`**. Ela roda sob o `/ext` do
core (rotas `standalone`), então **não leva a casca do Venore Docks** (sem menu, cabeçalho nem rodapé do
portal) — só o cabeçalho e a barra de abas do app, com respeito à área segura do celular.

| Quem (papel no Zammad) | O que vê e faz |
|---|---|
| **Colaborador** | **Meus** (conversa, responder, citar) e **Novo** (o mesmo passo a passo do portal) |
| **Agente** (`ticket.agent`) | tudo isso + **Atribuídos**: SÓ os chamados que foram atribuídos a ele. Responde ao solicitante (e-mail) ou escreve nota interna, muda estado (com data nos "pendente") e prioridade. **Não vê a fila e não aloca** — nem assume chamado. |
| **Gestor** (papel com `report` + `ticket.agent`) | tudo do agente + **Fila** (sem responsável, nos setores que ele gerencia) + **Equipe** (cada agente e a carga: abertos e aguardando). **Aloca**: atribui a um agente do setor, realoca ou devolve à fila. Acompanha estado e prioridade dos chamados da equipe; só RESPONDE o que está com ele. |
| **Admin** (`admin`) | como o gestor, sobre o que a conta admin enxerga no Zammad |

Quem é agente, gestor ou admin vem dos **papéis do Zammad** (nada a configurar aqui): `admin` > `report` >
`ticket.agent`. O acesso a um setor é a união do que o usuário e os papéis dele têm; só quem tem acesso
`full`/`change` ao grupo pode receber chamados dele. Chamado atribuído a outro agente não aparece para
agente comum (quem quiser ver usa o Zammad).

**Transferir para outro setor (v1.36.0):** na tela do chamado, o responsável ou o gestor do setor manda um chamado
aberto no setor errado para o certo (ex.: aberto na Tecnologia, mas é a Manutenção que executa). Pede o motivo (nota
interna) e os campos do setor de destino, já preenchidos com o que o chamado tem. O chamado entra em Novo, sem
responsável, na fila do gestor de lá, que recebe o aviso. Só aparecem os setores onde a pessoa pode abrir chamado no
Zammad (acesso "Criar" ou mais); quem transfere e não atende o destino deixa de ver o chamado. Não vale em Concluído
nem em Finalizado.

- **Nome, ícone e instalação (v1.17.0):** o Colabora declara o app em `contributions.ts` (`installableApps`) e o
  **core** cuida do resto em **Configurações → Apps instaláveis** (`/admin/settings/apps`): liga/desliga a instalação,
  nome, nome curto e ícone. Manifest em `/api/apps/colabora.app/manifest`, ícone em `/api/apps/colabora.app/icon`. Ligado
  por padrão; o nome antigo (setting `colabora.wizard.appName`) vale como padrão até o admin trocar. Requer o core com
  Apps instaláveis (v0.9.28+). `/api/colabora/app/manifest` e `/icon` continuam no ar só para apps instalados antes.
- **Instalar:** abrir `/ext/colabora/app` no celular e usar "Instalar" (Android/Chrome) ou "Compartilhar →
  Adicionar à Tela de Início" (iOS), com o app ligado em Apps instaláveis. O service worker é o do core (escopo `/`).
- **Login:** a página de login é a do portal (mesma conta). O manifest usa `scope: "/"` para o login não
  abrir uma barra de endereço por cima do app.
- **Exige no core:** rotas `standalone` com `generateMetadata` (core ≥ commit `78b2276`).
- **Avisos push (v1.20.0):** ver "Avisos push" abaixo. **Ainda não tem:** modo offline (o core mostra a página `/offline`).

### Avisos push (v1.20.0)

A pessoa ativa em **"Ativar avisos"**, no pé do menu lateral (botão do core; gaveta do menu no celular), ou no **sino** do
cabeçalho do app. O aviso vai para a conta do portal com o mesmo e-mail da pessoa no Zammad, em todo aparelho onde ela
ativou. No iPhone só funciona com o app instalado na tela de início (iOS 16.4+), por isso o sino fica no app.

| Quem recebe | Quando |
|---|---|
| Solicitante | Mudança de estado feita por outra pessoa (Concluído pede confirmação; Não autorizado; Aguardando a resposta dele) · resposta pública da equipe |
| Responsável | Chamado atribuído a ele por outra pessoa · o solicitante respondeu · nota interna de outra pessoa |
| Gestores do setor | Chamado que entra na fila (Novo ou Reavaliação) · chamado transferido de outro setor (v1.36.0) |

Ninguém é avisado do que ele mesmo fez. Tocar no aviso abre o chamado no app, com o ícone do app (Apps instaláveis).

**De onde vem:** de toda escrita feita pelo portal (2,5 s depois, para os gatilhos do Zammad rodarem) e do **webhook do
Zammad**, que pega o que muda direto no Zammad e pelos gatilhos. Os dois podem chegar juntos: o retrato do chamado na
tabela `colabora.push_state` garante um aviso só. Chamado que nunca passou por aqui só grava o retrato (sem aviso),
exceto se foi aberto há menos de 30 min. `shared/push-diff.ts` (regras, puro) e `shared/push-notify.ts`.

**Configurar:**
1. No servidor: as chaves VAPID do core (`NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `WEB_PUSH_CONTACT`; gerar
   com `npx web-push generate-vapid-keys`) e `COLABORA_WEBHOOK_SECRET` (um texto aleatório longo). Sem as chaves VAPID o
   botão não aparece e nada é enviado; sem o segredo o webhook responde 503 (os avisos das ações do portal continuam).
2. No Zammad, **Webhook** novo: endpoint `https://<site>/api/colabora/webhook/zammad`, "Token de assinatura HMAC SHA1" =
   o mesmo `COLABORA_WEBHOOK_SECRET`, verificação SSL ligada, corpo padrão.
3. No Zammad, **Gatilho** novo: "Ação" = *atualizado* (e *criado*, se quiser), sem outra condição; execução = o
   webhook acima. O plugin decide o que vira aviso.

## Administração (`/admin/colabora`)

Exige `colabora.settings.manage`. Subrotas server-rendered, com a mesma moldura (cabeçalho + abas):

| Rota | O que faz |
|---|---|
| `/admin/colabora` | **Visão geral**: saúde da conexão com o Zammad (dono do token, última leitura dos campos, "Recarregar do Zammad"), contagens (setores ativos, grupos de pessoas, agentes/gestores, regras não suportadas) e **próximos passos** acionáveis (`shared/admin-hints.ts`). |
| `/admin/colabora/setores` | Cartões dos setores: perguntas/etapas, selo de **audiência** ("Todos", "Só: TI, RH", "Oculto"), liga/desliga e "Testar" (`/colabora/novo?setor=ID`). |
| `/admin/colabora/setores/:groupId` | Edição do setor: nome, ordem, descrição, dicas, etapas e ajudas por campo, e **quem vê o setor**. |
| `/admin/colabora/grupos` | **Grupos de pessoas** (lista + criar). |
| `/admin/colabora/grupos/:groupId` | Editor do grupo: dados, membros (busca por nome/e-mail ou colagem de e-mails), **setores liberados** e exclusão. |
| `/admin/colabora/app` | Como instalar o app e link para Configurações → Apps instaláveis (nome, ícone, ligar/desligar). |
| `/admin/colabora/textos` | Texto de abertura do assistente. |

### Grupos de pessoas e audiência dos setores

Todos os usuários são "Colaboradores", mas nem todos devem abrir chamados em todos os setores (ex.: só a equipe
de TI abre chamados para o TI). Por isso:

- **Grupo de pessoas** (`PeopleGroup`): `id`, `name`, `description`, `memberIds` (ids de usuário do Venore) e
  `createdAt`, no setting `colabora.groups`. O setting é de leitura pública no core, então guarda **só ids**; nome,
  e-mail e avatar são resolvidos na hora (`searchUsers`/`findUserByEmail` do SDK) e só chegam à tela do admin.
- **Audiência do setor** (`audience` em `GroupWizardConfig`, no setting `colabora.wizard`): `mode` = `all`
  (todos), `groups` (só os grupos de `groupIds`) ou `inherit` (usa a do setor pai; setor raiz com `inherit` = todos).
  Sem `audience` na config antiga, vale `inherit` (= todos): nada muda para quem já usava.
- **Regra** (`shared/audience.ts`, pura e testada): o setor é visível se o modo é `all`, ou se a pessoa está em algum
  dos grupos listados. `groups` sem nenhum grupo = ninguém. **Quem tem `colabora.settings.manage` vê todos os
  setores** (serve de prévia). A herança pai → filho é resolvida na árvore de grupos do Zammad.
- **Onde vale**: `getWizard` só devolve os setores permitidos, e `createTicket` recusa um setor não permitido
  ("Este setor não recebe chamados de você."), pois o servidor remonta o formulário.
- **Excluir um grupo** tira a referência dos setores; um setor que só listava esse grupo fica sem ninguém (aparece
  como "Oculto" no admin e em "Próximos passos"), nunca vira "todos" sozinho.
- **Marcar um setor** em "Setores liberados" de um grupo, quando ele era "Todos", passa a restringi-lo aos grupos
  escolhidos (o editor avisa).

### Ver como (só leitura)

Quem tem `colabora.settings.manage` vê o botão **"Ver como…"** no Início do Colabora. Escolhida uma pessoa do portal,
todas as telas passam a ser **as dela**: setores liberados (a prévia de admin é desligada), chamados, papel no
atendimento (agente/gestor), fila e equipe. Uma faixa fixa mostra "Vendo como Fulano · só leitura" com **Sair**.

- **Só leitura:** abrir, responder, encerrar/reabrir e alterar/alocar são recusados no servidor
  (`resolveRequester({ write: true })`); no detalhe, a caixa de resposta vira um aviso.
- **Cookie** `colabora_view_as`: httpOnly, assinado (HMAC com `COLABORA_VIEW_AS_SECRET`, ou `AUTH_SECRET`), vale 2 h e
  só para a sessão do admin que o criou. A permissão de admin é conferida de novo a cada request.
- **Agir como** (modo escolhido na janela do "Ver como…", só para quem tem `colabora.act-as`): as ações vão ao
  Zammad em nome da pessoa (`X-On-Behalf-Of` = id dela no Zammad), com as permissões e os gatilhos dela. Só em chamados
  com a tag `teste`; não abre chamado novo; não age como administrador do portal. Cada ação vai para a auditoria do
  core (`colabora.act-as.*`) e deixa no chamado a nota interna "Ação executada por X em nome de Y (modo Agir como)".
  Faixa vermelha fixa: "Agindo como Fulano (você: Admin). Ações são reais e registradas." com **Sair**.
  `COLABORA_ACT_AS_ALLOW_REAL=1` libera chamados reais e alvos administradores (desligado por padrão).
- A pessoa vista precisa ter conta no Zammad (mesmo e-mail) e `colabora.tickets`; senão a tela explica o motivo.

## Quem manda em quê

| O quê | Onde |
|---|---|
| Setores | **Grupos** do Zammad |
| Perguntas, opções, obrigatoriedade | **Atributos de ticket** + **Core Workflows** do Zammad, lidos pela API |
| Ordem das etapas, textos de ajuda, nome/descrição do setor, setores ocultos, audiência dos setores | Plugin (setting `colabora.wizard`) |
| Grupos de pessoas (quem pertence a quê) | Plugin (setting `colabora.groups`, só ids de usuário) |
| Quem abre chamado em qual setor (além dos grupos de pessoas) | Core Workflows do Zammad no campo **Grupo** (ex.: função `<Setor> - Cliente`) |
| Estados, transições, avisos e tags | Zammad (estados + gatilhos); o plugin só manda palavras de controle e valida a equipe — ver [docs/zammad-fem.md](docs/zammad-fem.md) |

Criar ou mudar um campo no Zammad aparece no portal em até 5 minutos, ou na hora com
"Recarregar do Zammad" no admin. Não é preciso deploy.

### Como as perguntas viram etapas

Sem configuração, `shared/form.ts` agrupa sozinho: cada pergunta de **escolha** fica sozinha, as
**datas** vão juntas, as perguntas **rápidas** (sim/não, texto) vão em lotes de 3, e tudo que é
**opcional** fica numa etapa só, no fim. O admin pode forçar números de etapa por campo.

O endpoint de Core Workflows do Zammad (`/core_workflows/perform`) não aceita token. Por isso o
plugin lê as regras e as aplica localmente (`shared/workflow.ts`). Ele suporta condições
`ticket.*` e `session.role_ids` (is, is not, is set, not set, modo expert AND/OR/NOT) e as ações
show, hide, remove, set_mandatory, set_optional, set_fixed_to, add_option, remove_option e fill_in.
No campo **Grupo** (`ticket.group_id`) ele aplica set_fixed_to, add_option e remove_option para decidir
quais setores a pessoa vê (liberar um setor libera as subcategorias).
O que estiver fora disso aparece no admin como "regra não aplicada".

## Configuração

Variáveis de ambiente do projeto (Vercel):

```
ZAMMAD_URL=https://colabora.fem.edu.br
ZAMMAD_API_TOKEN=<token de acesso>
COLABORA_WEBHOOK_SECRET=<texto aleatório longo>   # webhook do Zammad (avisos push), opcional
```

O token deve ser de um **usuário técnico** do Zammad (Perfil → Acesso por token) com as
permissões:
- `admin.user`: agir **em nome da pessoa** (`X-On-Behalf-Of: <e-mail>`). O Zammad aplica as
  permissões dela e registra tudo como feito por ela.
- `admin.object` e `admin.core_workflow`: ler atributos e Core Workflows.

O token nunca vai para o navegador nem para os settings, que têm leitura pública no core.

As contas do portal e do Zammad são casadas pelo **e-mail**. Quem não tem conta no Zammad recebe
uma mensagem para procurar o suporte.

### Segurança dos chamados

- A pessoa só vê, responde e baixa anexos de chamados em que ela é o **solicitante** (`customer_id`).
  Chamado alheio responde "não encontrado", igual a chamado inexistente.
- Só artigos **públicos** aparecem: notas internas da equipe nunca chegam ao portal.
- O HTML das mensagens (e-mails) é convertido para **texto**: nada de HTML de terceiros no portal.
- Anexos: só imagens "seguras" (png/jpg/gif/webp/bmp) abrem no navegador; o resto baixa, com
  `nosniff` e CSP restritiva.

### Permissões (RBAC do portal)

- `colabora.tickets`: usar o Colabora. Dar ao papel de todos os colaboradores (agentes e gestores inclusive: o
  papel no atendimento vem do Zammad, não do portal).
- `colabora.settings.manage`: administração, prévia de todos os setores e "ver como".
- As chaves antigas `zammad.tickets` / `zammad.settings.manage` continuam aceitas.

Coloque um item de menu apontando para `/colabora` (menus do CMS).

## Anexos

São até 5 arquivos, com 8 MB no total, tanto na abertura quanto nas respostas. Eles vão em base64
no artigo. O limite fica abaixo dos 10 MB de `serverActions.bodySizeLimit` do core.

## Desenvolvimento

O plugin não roda sozinho. Veja `CLAUDE.md`.

```powershell
.\scripts\run-tests.ps1           # testes unitários contra o recorte real em shared/__fixtures__
```
