# Changelog

Versões anteriores: ver o histórico do git (tags `vX.Y.Z`).

## v1.53.0

- **Incluir equipamento em chamado aberto**: na tela do chamado, a equipe (o agente com o chamado, ou o gestor/admin
  que o enxerga) tem o botão "Incluir equipamento" na seção Equipamento: lê o QR ou digita o código, como na
  abertura. A seção aparece para a equipe mesmo sem equipamento ainda. O servidor relê o chamado, confere quem pede,
  recusa chamado encerrado, equipamento repetido e mais de 5; quem decide se o equipamento pode entrar continua sendo
  o Patrimônio (recurso "Chamados (Colabora)" do setor dele). Não depende da opção "Pedir o equipamento na abertura"
  do setor do Colabora. Fora do "ver como". Nada é escrito no Zammad (o vínculo fica no Patrimônio). Sem migration.

## v1.52.0

- **Equipamento no chamado** (plugin Patrimônio, opcional): o setor ganha a opção "Pedir o equipamento na
  abertura" (`/admin/colabora`, editor do setor). Com ela ligada e o Patrimônio ativo, a etapa "Conte o que você
  precisa" mostra o bloco **Equipamento**: a pessoa lê o QR da etiqueta com a câmera ou digita o código (até 5). O
  equipamento vai escrito no pedido (número, nome, local e setor), aparece na revisão, na tela do chamado (seção
  "Equipamento", com link para a ficha para a equipe) e o chamado aparece na ficha do equipamento no Patrimônio.
  O servidor confere cada equipamento com o Patrimônio (o navegador manda só os ids); sem o plugin, ou em setor que
  não pede, nada muda. O bloco é opcional: o chamado abre sem equipamento.
- Ligação pelo barrel do Patrimônio (`shared/patrimonio-bridge.ts`, tipos estruturais). O Colabora **não** declara
  o Patrimônio no manifest (ele já declara o Colabora como opcional; as duas declarações formam ciclo). Precisa do
  Patrimônio v0.5.0 ou mais novo; com um anterior, o bloco não aparece.
- Sem migration: a opção fica na config do setor (`askEquipment`, ausente = desligada).

## v1.51.0

- Card "Planner" do chamado: deixa de desenhar a linha "Planejado em" separada. As tarefas do chamado em outros
  planners, "Nova tarefa em um planner meu" e "Vincular tarefa existente" ficam dentro do `TicketPlannerSection`
  (Planner v0.5.0). Sem migration.

## v1.50.0

Integração com o Planner v0.4.0 (tudo opcional: com um Planner anterior, nada muda). Migration `0006` (reversão
manual em `migrations/down/`).

- Novo: o Planner lê estado, responsável e prazo dos chamados em nome de quem está vendo (`getPlannerTickets`) e procura chamados para ligar a uma tarefa. Quem não pode abrir o chamado não recebe nada dele.
- Novo: eventos do Planner no **Histórico** do chamado (planner criado, tarefa ligada, concluída…), com quem fez. Ficam no Colabora; nada vai ao Zammad.
- Novo: ao **Concluir** um chamado com tarefas abertas no Planner, o diálogo avisa quantas são. Não bloqueia.
- Novo: **"Planejado em"** na Divisão do trabalho (outros planners com tarefa ligada ao chamado) e **Plano de atendimento** na tela do solicitante, quando a equipe escolhe mostrar.
- Novo: quando o chamado entra em pausa ou é finalizado, o Planner avisa quem tem tarefa aberta dele (só quem pode abrir o chamado). Com o Planner ativo, o retrato do chamado é acompanhado mesmo com o push desligado.

## v1.49.0

- Correção: na Visão da direção, "Em pausa agora" mostrava "Sem motivo informado" em todos os chamados. O motivo agora vem do campo do próprio chamado no Zammad.
- Novo: ao pausar com o motivo "Outro", o diálogo pede "Qual é o motivo?" (obrigatório, até 200 caracteres). O texto vai como nota interna no chamado e aparece como "Outro: <texto>" no relatório e na linha "Motivo da pausa" do chamado.

## v1.48.0

- Novo: a tela do chamado foi reorganizada em três partes com título: **Pedido** (o que foi pedido, com as respostas do formulário abertas, fora da conversa), **Divisão do trabalho** (só a equipe: o chamado pai, os chamados filhos e o Planner) e **Conversa** (as mensagens e a caixa de resposta).
- Novo: no topo da tela, o atalho "Ir para a conversa" mostra quantas mensagens há e quem falou por último. Quando chega resposta nova (do solicitante, para a equipe; da equipe, para o solicitante), ele vira o aviso com o trecho da mensagem, no lugar dos antigos avisos "respondeu".
- Mudança: os chamados filhos saíram da barra lateral e ficam na Divisão do trabalho. No Próximo passo, "Ver filhos" leva até eles quando há filho em aberto.

## v1.47.0

- Melhoria: as telas de chamados abrem mais rápido. As buscas no Zammad deixaram de pedir os dados expandidos (cerca de 3 vezes mais rápidas, e muito mais quando várias telas carregam juntas); os nomes de estado, setor e prioridade vêm de listas que o portal já guarda em memória. Se o Zammad responder num formato inesperado, a busca volta sozinha ao modo antigo; a variável `COLABORA_SEARCH_EXPAND=1` força esse modo.
- Melhoria: papéis, equipe, campos, estados, prioridades e calendário do Zammad são lidos uma vez só, mesmo com várias telas abrindo ao mesmo tempo (antes, logo depois de uma atualização do portal, cada tela aberta refazia a leitura inteira). Depois do prazo, a tela recebe o que já está guardado e a atualização acontece em segundo plano. Mudança de papel ou de setor feita no Zammad pode levar até 15 minutos para aparecer; "Recarregar do Zammad" no admin atualiza na hora.
- Melhoria: as tags de um chamado só são lidas de novo quando o chamado muda (eram relidas a cada minuto).

## v1.46.2

- Correção: a tela diz sempre "chamado", nunca "ticket". Textos que vêm do Zammad (descrição do setor tirada da nota do grupo, nome dos campos do formulário e dos campos obrigatórios ao mudar de estado) trocam "ticket" por "chamado".

## v1.46.1

- Correção: clicar em link ou item e a tela demorar não deixa mais a pessoa sem resposta. Todos os links do portal, do app e do admin mostram carregamento e travam cliques repetidos; os gráficos do gestor também.
- Melhoria: aviso escrito "Carregando… aguarde, não precisa clicar de novo" quando a tela demora mais de 0,4 s.

## v1.46.0

- Mudança: na Visão da direção, o indicador de tempo para finalizar e o bloco "De quem é a vez" deram lugar à lista "Chamados abertos no período": quantos chamados estão com o gestor, em atendimento, aguardando o solicitante, concluídos e finalizados. O período da lista é a última semana, os últimos 30 dias ou um intervalo informado (de/até). O tempo para finalizar segue na tabela "Por setor".
- Melhoria: nos chamados em aberto de cada setor, o estado aparece em selo e há quanto tempo o chamado está nele.

## v1.45.3

- Melhoria: "Atribuídos a mim" agora agrupa os chamados por estado, na ordem do fluxo e com a cor de cada etapa, no mesmo padrão da Fila.
- Correção: o menu do portal não quebra mais o layout (rótulos em duas linhas, contador desalinhado) quando o número da Fila aparece.

## v1.45.2

- Melhoria: o indicador de tempo para finalizar da Visão da direção ficou mais claro: valor com unidade certa ("1 dia útil"), explicação sem termo técnico e o motivo quando não há comparação.

## v1.45.1

- Correção: a barra inferior do app (gestor e administrador, que têm muitas abas) não quebra mais. Com mais de 5 abas, as últimas vão para uma aba "Mais".

## v1.45.0

- Melhoria: a Visão da direção explica "Horas úteis" e "Tempo corrido" e o que é o tempo até finalizar; o título do card "Por setor" voltou ao recuo certo.
- Novo: o tempo médio em cada etapa tem seletor "Geral" ou por setor.
- Novo: a seta de cada setor abre também os chamados em aberto dele (número, título, subsetor, estado, responsável, idade e prazo vencido; nunca o solicitante).
- Novo: "Em pausa agora" por setor; o setor abre os chamados e o chamado mostra o motivo da pausa.

## v1.44.0

- Melhoria: a Visão da direção virou um painel. No topo, quatro indicadores: em aberto (com a curva do período), sem responsável (com a idade do mais antigo), prazo vencido e tempo até finalizar. Abaixo, os gráficos de entraram e finalizados e de quem é a vez, a tabela de todos os setores (com gestor, barra de em aberto dividida em com e sem responsável, ordenável pela coluna e com os subsetores na própria tabela), o tempo médio em cada etapa e as pausas em curso por motivo.
- Removido: a frase "O maior problema está em…" e o card dela, os selos Crítico/Atenção/Em dia (e o setting colabora.director-thresholds) e os blocos recolhidos. A tela mostra os números e não dá veredito sobre setor.

## v1.43.0

- Melhoria: em /admin/colabora/relatorios, a flag Relatório Geral agora se dá buscando a pessoa do portal por nome ou e-mail e clicando em "Dar acesso" (o e-mail do portal é o mesmo do Zammad). Colar vários e-mails ficou recolhido, a conta de leitura virou uma linha de status com "Trocar a conta" recolhido, e o aviso só aparece quando há problema.

## v1.42.0

- Novo: flag "Relatório Geral". Quem a tem abre a Visão da direção (só números por setor, nenhum chamado individual) sem ter o papel Diretor Geral no Zammad e até sem conta no Zammad; nesse caso vê só a aba Relatório. Quem tem conta soma o relatório ao que o papel já dá.
- Novo: tela /admin/colabora/relatorios para dar e tirar a flag por e-mail e escolher a conta do Zammad que lê os números (acionada por X-On-Behalf-Of, sem outro token). Sem escolha, vale a conta dona do token de integração. A tela mostra quantos setores a conta enxerga e avisa quando não enxerga nenhum.
- Interno: tabela colabora.report_viewers (migration 0005) e setting colabora.report-reader. Nada muda no Zammad: a conta de leitura precisa ter acesso de leitura aos setores lá.

## v1.41.0

- Melhoria: as telas de TV são criadas só por quem administra o Colabora, para qualquer setor, e o administrador repassa o link e o PIN aos administradores de setor (que não acessam Administração, TVs). A TV lê os chamados em nome de gestores dos setores escolhidos; a tela mostra um aviso quando um setor não tem gestor ativo no Zammad. O link tem botão de copiar.

## v1.40.0

- Melhoria: a Visão da direção agora responde, em poucos segundos, se está tudo bem, onde não está e quem resolve. Abre com uma frase do maior problema (considera prazos vencidos e chamados sem responsável), com o setor e o gestor; depois três números de agora (sem responsável, vencidos e em aberto, com a variação sobre o período anterior ou "sem comparação").
- Novo: a tabela mostra só os setores que pedem atenção, com situação (Crítico, Atenção, Em dia), sem responsável, vencidos, há quanto tempo o mais antigo espera, tendência e gestor. "Detalhar" abre os subsetores na própria tela, sem trocar de página. Os setores em dia ficam numa linha só.
- Novo: os limites de Crítico e Atenção ficam no setting `colabora.director-thresholds` (padrão: 5 ou mais vencidos, ou sem responsável há mais de 3 dias). Ainda não há tela de administração para editá-los.
- Melhoria: os gráficos (saldo em aberto ao longo do tempo, entraram × finalizados e onde o fluxo demora) ficam em "Ver detalhes", e os indicadores secundários e as notas de cálculo em outro bloco recolhido. A variação de vencidos e sem responsável aparece como "sem comparação" até haver histórico registrado.
- Correção: plurais ("2 setores", "1 vence em breve"), frase com um só prazo vencido, o setor de teste fora da visão, o setor pai zerado fora dos subsetores, e a pergunta que aparecia duas vezes no "Novo chamado" (ex.: "Sistema ou área afetada").

## v1.39.0

- Novo: quadro do setor para TV (/ext/colabora/app/tv), em tela cheia e só leitura, sem a casca do portal. Três colunas fixas (Esperando decisão, Em atendimento, Aguardando retorno); cada chamado é um cartão com o estado, o número, o título e o responsável. Vencido pulsa em vermelho, em risco fica âmbar e chamado novo (menos de 10 min) pisca em azul. Todos os chamados aparecem sempre, sem rolar: quanto mais chamados, menores os cartões. Clicar num cartão abre um resumo só com o que é público.
- Novo: a TV entra por um PIN de 6 dígitos (sem login de pessoa) e fica pareada por cerca de 30 dias. Em Administração, TVs, quem administra cria a tela (nome e setores), vê o PIN uma única vez, renova o PIN, desconecta aparelhos ou apaga a tela. 5 PINs errados travam a entrada por 1 minuto.
- A TV busca o quadro a cada 30 s da mesma leitura em cache da Fila e do Início do gestor (não pesa mais no Zammad por TV), mantém o último quadro se a rede cair e não deixa a tela apagar.
- Banco: migration 0004 (tabelas tv_screens e tv_sessions; o PIN fica só como hash).

## v1.38.1

- Correção: "Acompanhar este chamado" logo após abrir mostrava "Chamado não encontrado" até a busca do Zammad indexar o chamado. O portal agora grava número e id na criação (normal e filho) e usa o registro enquanto a busca não acha.
- Banco: migration `0003_ticket_numbers` (tabela `colabora.ticket_numbers`).

## v1.38.0

- Melhoria: a tela do Diretor Geral (aba Relatório) virou a "Visão da direção". Abre com uma frase do que pede atenção ("3 setores concentram 26 dos 32 prazos vencidos") e os setores responsáveis, depois cinco números do período (em aberto, prazo vencido, sem responsável, entraram × finalizados e tempo até finalizar, já comparado ao período anterior).
- Novo: dois gráficos na visão da direção. "A fila cresce ou encolhe?" (entraram × finalizados por dia ou semana) e "Onde o fluxo demora?" (tempo médio por etapa, com o gargalo e o motivo de pausa mais comum). Valem para todos os setores ou só para o setor aberto.
- Melhoria: a lista por setor mostra onde estão os abertos (decisão, equipe, solicitante), vencidos, sem responsável, entrou − saiu e a tendência do tempo. Continua só com números, nenhum chamado individual.

## v1.37.0

- Novo: busca de chamados. O botão "Buscar" no cabeçalho do Colabora (ou Ctrl K / "/") abre uma paleta que acha por número (#37117, ou só o começo), por título e, para a equipe, pelo nome de quem pediu ou de quem atende. Mostra o trecho encontrado, tem filtros (Todos, Em aberto, Finalizados), buscas recentes e teclado completo. Só aparece o que a pessoa pode abrir; a busca por texto olha os chamados recentes e a por número também os antigos.
- Novo: o número do chamado (#37117) aparece, de forma discreta, em todas as listas de chamados (Meus chamados, Atribuídos, Fila, Início do gestor, Tempos do setor, chamados filhos e o painel "Agora no setor").
- Melhoria: no portal, o cabeçalho do Colabora virou uma barra com o nome, a navegação em pílulas e a busca; o título e o "Novo chamado" ficam logo abaixo. O app instalado não mudou.

## v1.36.6

- Melhoria: o seletor "Ver com o papel" ficou discreto. Em qualquer papel é só uma linha pequena ("Vendo como Gestor do setor") que abre o menu de papéis; a faixa amarela de aviso saiu.

## v1.36.5

- Correção: a tela de Plugins mostrava a versão 1.36.3 (o `manifest.ts` não tinha sido atualizado). Sem mudança de comportamento.

## v1.36.4

- Correção: "Pedir a outro setor" criava o chamado filho mas falhava ao vinculá-lo ("Not authorized") quando quem pedia não tinha leitura no setor de destino. O vínculo e a leitura de pai/filhos agora vão pela conta da integração, que precisa ter Ler e Alterar nos setores no Zammad. Assim o filho também aparece (e segura a conclusão do pai) para quem não enxerga o setor dele.
- A conta da integração não aparece como opção de responsável nem como equipe do setor.

## v1.36.3

- Correção: em "Atribuídos a mim" (e no Início) a badge de estado agora aparece também no celular.
- Melhoria: o Início do agente separa "Concluídos" (falta só o solicitante aceitar) de "Em andamento".

## v1.36.2

- Correção: Fila, Início e Tempos do gestor mostravam chamados de setores que ele não atende (por exemplo, a Manutenção para o gestor da Tecnologia, que tem só acesso de criação lá pela função "Abrir chamado em todo setor"). A leitura da equipe agora fica só com os chamados dos setores onde a pessoa tem acesso Completo ou Alterar, inclusive em "Ver com o papel".
- Correção: "Transferir para outro setor" só oferece os destinos que os Core Workflows de grupo da tela de edição do Zammad permitem; o Zammad recusava o resto com "Invalid value for field group_id".

## v1.36.1

- Melhoria: o seletor "Ver com o papel" foi redesenhado para desktop e celular. Na visão de administrador é um botão discreto ("Ver com o papel") que abre um menu com os três papéis e a explicação de cada um. Na visão restrita (gestor ou agente) aparece uma faixa de aviso com a ação principal "Voltar a administrador" e a troca recolhida em "Trocar"; no celular a faixa empilha e o botão ocupa a largura toda.
- Correção: a faixa de visão restrita agora aparece em todas as telas, não só no Início.

## v1.36.0

- Novo: "Transferir para outro setor" na tela do chamado. O responsável ou o gestor do setor manda o chamado aberto no setor errado para o certo (ex.: aberto na Tecnologia, mas é a Manutenção que passa o cabo pela eletrocalha). Pede o motivo, gravado como nota interna, e os campos do setor de destino, já preenchidos com o que o chamado tem; o servidor remonta e revalida o formulário. O chamado volta a Novo, sem responsável, na fila do gestor de lá. Só aparecem os setores onde a pessoa tem acesso "Criar" (ou mais) no Zammad, que é o que o Zammad exige para trocar o grupo. Não vale em Concluído nem em Finalizado.
- Correção: o aviso push "Novo chamado na fila" nunca chegava aos gestores do setor (o setor do chamado não era passado ao aviso, desde a v1.31.0). Agora chega, e o chamado transferido para outro setor avisa os gestores do destino ("transferido para o seu setor"), mesmo quando já estava em Novo.
- Banco: migration `0002_push_state_grupo` (coluna `group_id` em `colabora.push_state`, anulável).
- `scripts/e2e-transfer-sector.mjs`: teste da transferência num chamado de teste do Zammad real (exige `--confirm`).

## v1.35.0

- App do Colabora (APK e app instalado): botão "Sair da conta" no cabeçalho das telas de topo. O app não tem o menu do usuário do portal e ficava sem logoff. Depois de sair, o próximo login volta para o Início do app. Exige o core com `SignOutButton` em `@venore/plugin-sdk/ui`.

## v1.34.0

- Novo seletor "Ver com o papel" (Administrador, Gestor do setor, Agente) para quem administra o portal e também atende: vê o Colabora só com o papel do Zammad, sem os setores e poderes de administrador. Só restringe e vale por 8 h.

## v1.33.6

- Início do gestor: o número ao lado de cada setor no filtro passa a ser o de chamados em aberto (como na Fila), e não mais a quantidade de subsetores. Conta como o resto do Início: sem os chamados de teste. Em Tempos por etapa, os setores ficam sem número.

## v1.33.5

- Correção: Início (agente), Atribuídos a mim, Meus chamados e a página de cada agente da Equipe montavam o link do chamado com o id interno do Zammad no lugar do número (/colabora/chamado/196 em vez de /colabora/chamado/37195). A lista passa o número. "Agora no setor" e Tempos do setor também linkam direto pelo número, sem o redirecionamento.
- Início com dados antigos: a leitura da equipe em cache era entregue até 5 min depois (o Início, primeira tela depois de um tempo parado, mostrava o retrato velho). Agora: até 1 min; o webhook do Zammad descarta o cache (mudança feita direto no Zammad ou por gatilho aparece na próxima tela); e toda escrita do portal descarta de novo 3 s depois, para pegar o que os gatilhos mudam em seguida.
- As actions revalidam todo o /colabora (e o app) por layout: antes revalidavam /chamado/id/:id, que não alcançava a conversa aberta pelo número, nem /equipe/:id e Tempos.

## v1.33.4

- O botão "Ativar avisos" do menu lateral saiu do plugin: passou a ser do sistema de notificações do core (0.9.54), que o mostra no site e no admin. Requer core 0.9.54 ou superior para o botão aparecer.

## v1.33.3

- Correção: quem abriu o chamado e não é o responsável (ex.: gestor do próprio setor) responde como solicitante: sem o diálogo da resposta, e o Zammad devolve o chamado de Aguardando solicitante. Os controles de gestão e a nota interna continuam.

## v1.33.2

Corrige o build de produção: o formulário de avisos do admin importava código de servidor (settings) no navegador. O catálogo de avisos passou para `shared/push-events.ts`, sem dependências de servidor.

## v1.33.1

Corrige o tipo do resumo "Meus chamados" do painel do solicitante, que ainda esperava o id numérico ao montar o link do chamado.

## v1.33.0

O endereço do chamado passa a levar o número (#37117) em vez do id interno do Zammad: /colabora/chamado/37117. Links antigos por id (push, Planner, /chamados/:id) seguem funcionando e redirecionam.

## v1.32.0

Nova aba Avisos no admin (/admin/colabora/notificacoes): liga/desliga cada situação de aviso push. Novo aviso: o responsável é avisado quando perde o chamado. Respostas e notas internas passam a mostrar o título do chamado.

## v1.31.0

- Avisos push: o responsável é avisado de mudança de estado feita por outra pessoa; o solicitante, quando o chamado troca de responsável; os gestores do setor, quando um chamado entra na fila (Novo ou Reavaliação).

## v1.30.1

- Alinha a versão do manifesto (a v1.30.0 saiu com o manifesto em 1.29.0). Mesmo conteúdo da v1.30.0.

## v1.30.0

### Novidades
- **Convite para ativar os avisos**: um cartão no topo das telas (app e portal) convida a pessoa a ativar os avisos neste aparelho. Some ao ativar ou dispensar; no iPhone fora do app instalado explica como instalar.

### Mudanças
- Os avisos push agora passam pelo `notify` do core e respeitam o liga/desliga do admin (`/admin/settings/notifications`, global e por plugin). Com o global desligado, o sino e o convite somem e nada é enviado. **Requer core 0.9.50.**

## v1.29.0

### Novidades
- **Responder pergunta o que a mensagem faz com o chamado.** Ao clicar em Enviar uma resposta ao solicitante, a equipe
  escolhe num diálogo que bloqueia (clicar fora não fecha; Esc e "Voltar e editar a mensagem" voltam sem enviar):
  - **Sim, aguardar a resposta**: o chamado vai para Aguardando solicitante e o tempo da etapa para. Quando o
    solicitante responde, o Zammad devolve o chamado à etapa de origem (Em análise ou Em andamento). Ele é lembrado
    todo dia; sem resposta em 7 dias, o chamado é finalizado com a tag `sem-respostas-do-solicitante`.
  - **Não, só responder**: a etapa continua e o tempo segue contando.
  - **Concluir o atendimento** (só o responsável, em Em andamento): a mensagem vai como texto de conclusão e o chamado
    passa para Concluído. Com chamado filho aberto, a saída aparece desabilitada com o motivo.
  - Vale para o **gestor** em Em análise e para quem atende em Em andamento. Em **Novo**, responder já inicia a análise
    (Novo → Em análise); em **Atribuído**, responder já inicia o atendimento (Atribuído → Em andamento). O diálogo diz a
    mudança antes do envio.
- **O gestor pode aguardar o solicitante a partir de Em análise** (antes, só de Em andamento). "Retomar sem resposta"
  volta para a etapa de origem, e o indicador de etapas e a dica do passo mostram para onde o chamado volta.

### Mudanças
- Saiu o botão **Aguardar solicitante** do Próximo passo e o botão **Enviar e aguardar resposta** da caixa de resposta:
  a espera é só pelo diálogo, junto da pergunta. O botão Concluir continua, para concluir sem mensagem.
- A mudança manual para Aguardando solicitante também grava a etapa de volta e o início da espera.

### Zammad (configurar junto com o deploy)
- Campos `retorno_espera` e `aguardando_desde`, gatilho de volta para Em análise, condição nova no gatilho 30,
  lembrete diário, finalização em 7 dias e a mensagem no aviso de concluído. Passo a passo para um agente no navegador:
  `docs/zammad-prompt-responder-aguardar.md`. Sem os campos, o plugin segue funcionando: em Em análise o diálogo só
  oferece responder, e em Em andamento aguardar volta para Em andamento, como antes.

### Limites conhecidos
- Escritas novas testadas só contra regras puras e o recorte do Zammad, não contra o Zammad real (roteiro em
  `docs/plano-responder-e-aguardar.md`).
- Em Novo e Atribuído são dois envios (iniciar a etapa e depois a mensagem); se a mensagem falhar, o erro avisa que o
  estado já mudou.

## v1.28.0

### Mudanças
- **Planner no topo da conversa do chamado.** O bloco do Planner saiu das propriedades (barra contextual no desktop) e
  passou a ser o primeiro item da coluna da conversa, em todas as larguras e nas duas superfícies. O bloco recolhe e
  lembra a escolha no navegador. Pede o Planner v0.3.0 (sem ele, o bloco segue funcionando, só sem recolher).

## v1.27.0

### Novidades
- **Relatório dos setores para o Diretor Geral.** Quem tem o papel "Diretor Geral" no Zammad passa a ter a aba
  Relatório (e só ela, mais os próprios chamados): uma linha por setor principal com em aberto, prazo vencido, sem
  responsável, entraram, finalizados e tempo mediano até finalizar, com filtro de período (7/30/90 dias) e de tempo
  (úteis/corrido). Clicar no setor abre os subsetores. Só números, nenhum chamado individual; chamados de teste e
  resolvidos na abertura ficam fora. O papel precisa de acesso de leitura aos grupos no Zammad. Regras puras em
  `shared/sector-report.ts`; tela em `routes/views/director-report-view.tsx`.

## v1.26.2

### Correções
- **Hover de linha e de cartão quase invisível no modo claro.** As listas (Fila, Equipe, Meus chamados, Início do
  gestor, tempos do setor, filhos do chamado, admin) usavam `hover:bg-muted/50` (e `/40`, `/60`): meio `muted` sobre o
  cartão dá cerca de 1,06:1. Agora é `hover:bg-muted` (e `focus-visible:bg-muted`) cheio, que com o Aurora 0.2.7 separa
  do cartão. Só classes; nenhum comportamento muda.

## v1.26.1

### Correções
- **Cronômetros contavam todo o tempo na etapa atual.** O Zammad 7.x devolve o histórico (`GET /ticket_history/:id`)
  com as chaves `type`/`object`/`attribute`, e o plugin lia só `history_type`/`history_object`/`history_attribute`: o
  histórico chegava vazio, a seção Histórico ficava sem as mudanças e o cronômetro punha o tempo desde a abertura na
  etapa atual (ex.: ao passar de Novo para Em análise, as horas de Novo iam junto). Agora as duas formas são lidas
  (`historyItems` em `shared/ticket-history.ts`), também no registro dos cronômetros do setor (`timer-events.ts`).
  Os registros antigos se corrigem na próxima leitura do chamado ou em "Atualizar registros".

### Mudanças
- **Agentes veem todos os cronômetros do chamado.** O card mostra o tempo de cada estado e o total do chamado para
  gestor, admin e agente (antes o agente via só as etapas do trabalho dele, sem o total). O solicitante segue sem ver.

## v1.25.0

### Novidades
- **Abrir chamado em nome de outra pessoa.** Na etapa "Pedido", quem atende o setor (acesso `full`/`change` no Zammad,
  a mesma regra de quem pode ser responsável) vê "Abrir em nome de outra pessoa" e busca a pessoa por nome ou e-mail
  (contas ativas do Zammad). O chamado nasce com ela como solicitante: aparece em "Meus chamados" dela, os avisos vão
  para o e-mail dela e é ela quem decide no Concluído. A escrita continua indo ao Zammad em nome de quem abriu, e o
  rodapé da primeira mensagem registra "Aberto pelo … por X, em nome de Y". No Zammad o autor da mensagem é a pessoa
  solicitante (`origin_by_id`), e a conversa, as citações e os avisos já a tratam assim. Em setor que a pessoa não atende, nada
  muda. O servidor confere de novo o setor e a conta escolhida (`shared/requester-choice.ts`).
  - Gestor e admin acompanham o chamado na hora. Um agente (sem ser gestor) só o vê quando for atribuído a ele (regra
    de leitura de sempre); a tela de sucesso diz isso no lugar do link "Acompanhar este chamado".
- **Gestor/admin mantém os controles no chamado que abre no PRÓPRIO setor.** O bloqueio da v1.15.0 (quem abriu e não é o
  responsável vira só solicitante) vale agora para agente e para gestor/admin de OUTRO setor. Quem administra o setor do
  chamado continua vendo os cards de gestão (alocar, estado, prioridade, tempo previsto), também em chamado aberto por ele.
- **Alterar o solicitante de um chamado aberto.** Na tela do chamado, a equipe do setor (e quem abriu o chamado para si e o
  vê como solicitante) tem "Alterar solicitante": busca a pessoa, confirma o que muda e o Zammad passa o chamado a ela
  (quem era solicitante deixa de vê-lo). Não vale para Finalizado. O histórico ganhou a linha "Solicitante: A → B", com
  quem trocou. Se quem trocou deixa de enxergar o chamado, a tela volta ao início em vez de mostrar "não encontrado".

## v1.24.0

### Mudanças
- **Início do gestor reorganizado.** "Precisa de você" vem primeiro, com o total ao lado do título (até 5 chamados, o
  resto na Fila). Depois o momento: "Agora no setor" (quem não tem chamado vira uma linha só), prazos e carga (somem
  quando ninguém tem chamado aberto). Por fim "Últimos N dias", com o filtro 7/30/90 só ali: Entraram, Finalizados,
  Saldo da fila (sem cor de alerta) e Tempo até finalizar. Saíram os números "Aguardando decisão" e "Prazo vencido",
  que repetiam a lista e o gráfico de prazos. Com menos de 5 chamados no período, "A equipe está dando conta?" mostra
  uma frase no lugar do gráfico.

## v1.23.1

### Correções
- **"Dependência cíclica" em /admin/plugins com o Planner instalado.** O manifesto não declara mais o Planner em
  `dependencies` (quem declara é o Planner, opcional para o Colabora). O core conta dependência opcional no grafo, e as
  duas declarações formavam o ciclo colabora → planner, que bloqueava os dois plugins. A aba e a seção Planner seguem
  iguais (o Planner continua carregado só se estiver ativo).

## v1.23.0

### Novidades
- **Dicas de autoatendimento na abertura do chamado**, configuradas no Zammad, por setor (`docs/zammad-fem.md` §3.8):
  - campo booleano com o prefixo `dica_` = uma dica ("Desligou e ligou na tomada. Resolveu?"), mostrada e encadeada
    por Core Workflows como qualquer campo condicional;
  - com **Sim**, "Continuar" vira **"Registrar e encerrar"**: o chamado é criado sem Pedido nem Revisão, com título e
    descrição gerados e `resolvido_na_abertura = true`. Um gatilho do Zammad o leva a Finalizado com a tag
    `resolvido-na-abertura`. A tela final diz "Tudo certo, registramos!";
  - métricas pela busca do Zammad: `dica_x:true` resolveu, `dica_x:false` viu e não resolveu;
  - os chamados resolvidos na abertura ficam fora das contas do gestor (Início e Tempos do setor) e continuam nas listas.

### Observações
- Sem campos `dica_*` no Zammad, nada muda. Sem o campo `resolvido_na_abertura`, o chamado é criado normalmente (em
  aberto) e a equipe o encerra.
- `resolvido_na_abertura` nunca é perguntado (`NEVER_ASKED`).

## v1.22.0

### Correções
- **Chamados de teste e registros órfãos fora do Início do gestor e dos Tempos do setor.** O histórico do banco era lido
  por setor, sem conferir se a pessoa ainda enxerga o chamado. Um teste movido para um setor sem vínculo com ela ficava
  no banco com o setor antigo e o intervalo aberto, contando até agora: médias de ~150 h em "Em análise", números que
  mudavam a cada recarga e "finalizados" sem "entraram" (ex.: 1 × 19). Agora:
  - o histórico só conta chamados que a pessoa enxerga no Zammad (a mesma leitura da Fila e da Equipe). Nada é apagado
    do banco;
  - "Finalizados" sai do mesmo conjunto de "Entraram" (setor escolhido, sem testes);
  - os Tempos do setor avisam quando não conseguem ler os chamados, em vez de contar sem filtro.

### Novidades
- **Administração › Chamados de teste** (`/admin/colabora/testes`, setting `colabora.test-rules`). O que é teste, sem
  depender só do gatilho que põe a tag:
  - **setores de teste** (todo chamado neles);
  - **tags de teste** (padrão `teste`);
  - **título começando com "TESTE"** (ligado por padrão; o mesmo padrão do gatilho 25 do Zammad);
  - **exceções por número**: "tratar como teste" e "tratar como real" (vence todas as regras);
  - **"Incluir chamados de teste nas contas"** (desligado por padrão), para conferir os painéis com dados de teste.
  Nada é gravado nos chamados nem no banco: as regras valem a cada leitura e podem ser desfeitas. Salvar atualiza os
  painéis na próxima tela. Os testes continuam nas listas (Fila, Equipe, Atribuídos).

### Observações
- A guarda do "Agir como" não muda: só chamados com a tag `teste`.
- O histórico respeita o limite da leitura da equipe (os 100 chamados mais recentes de cada responsável e da fila).

## v1.21.0

### Novidades
- **Planner no Colabora** (com o plugin `@venore/plugin-planner` instalado e ativo; sem ele, nada muda):
  - **Aba Planner** para a equipe (agente, gestor, admin), no portal (`/colabora/planner`) e no app
    (`/ext/colabora/app/planner`), com a moldura do Colabora: "Minhas tarefas", os planners de que a pessoa participa e
    "Novo planner". Não há link do Planner no menu principal do portal.
  - **Seção Planner no chamado**, logo abaixo de "Chamados filhos": "Criar planner" (um por chamado, com o nome do
    chamado), as tarefas em aberto e "Abrir planner". Só a equipe do chamado vê; o solicitante, não.
  - No app, o gestor fica com Início, Fila, Equipe, Atribuídos e Planner ("Novo" sai da barra dele; abrir chamado segue
    pelo atalho do app instalado e pelo portal).

### Mudanças
- O barrel exporta `getPlannerTicketContext` (o chamado e a equipe do setor, se quem vê é da equipe) e
  `PORTAL_TICKET_BASE`, para o Planner. "Ver como" não mostra o Planner (ele usa a conta do portal).

## v1.20.0

### Novidades
- **Avisos push no celular e no computador.** "Ativar avisos" no pé do menu principal do portal (gaveta no celular) e um sino no cabeçalho do app. O solicitante é avisado de mudança de estado e de resposta da equipe; o responsável, de chamado atribuído a ele, de resposta do solicitante e de nota interna. Ninguém recebe aviso do que ele mesmo fez. O aviso abre o chamado no app e usa o ícone do app.
  - Vem de toda escrita feita pelo portal e do **webhook do Zammad** (`POST /api/colabora/webhook/zammad`, assinado com HMAC SHA1 = `COLABORA_WEBHOOK_SECRET`), que pega o que muda direto no Zammad e pelos gatilhos. Configuração no README ("Avisos push").
  - Migration nova: tabela `colabora.push_state` (retrato por chamado, para não avisar duas vezes). Aplicada sozinha no deploy.
  - Exige o core v0.9.33+ (ícone no aviso e variantes do botão de avisos).

## v1.19.1

### Mudanças
- **Carregamento mais claro e sem clique repetido.** Ao clicar numa aba, chip ou número, aparece uma barra fina no topo da página, o conteúdo atual fica esmaecido e um traço corre na base do link clicado (no lugar do ícone girando). Enquanto a próxima tela não chega, novos cliques e Enter/Espaço dentro do Colabora são ignorados; a trava solta sozinha depois de 10 s. Leitor de tela ouve "Carregando…". Com "reduzir movimento", as animações ficam mais lentas.

## v1.19.0

### Novidades
- **Tempo e prazo ao vivo no chamado (equipe).** Um bloco aberto acima do "Próximo passo", nas etapas de atendimento (Atribuído, Em andamento, Em pausa, Aguardando solicitante):
  - **Tempo previsto:** barra com o tempo trabalhado em **Em andamento**, em **horas úteis** do calendário (1 dia = uma jornada), contra o previsto. Conta a cada segundo enquanto o chamado está Em andamento e dentro do expediente; pausa e espera não consomem. Amarelo a partir de 80%, vermelho acima do previsto ("passou 1h 05m do previsto").
  - **Prazo de entrega:** quanto falta em horas úteis; amarelo com 2 dias úteis ou menos e, vencido, "prazo estourou há …" em vermelho, contando.
  - **Em risco:** aviso quando o trabalho que falta (previsto − trabalhado) não cabe nas horas úteis até o prazo.
  - A etapa atual e há quanto tempo, no título do bloco.
- **Agora no setor** (Início do gestor): cada agente com o chamado Em andamento agora, há quanto tempo, a barra do previsto e o prazo, contando na tela; quem não tem nada Em andamento aparece com há quanto tempo está parado e quantos estão em pausa. O resumo diz quantos estão em atendimento e soma os prazos estourados, acima do previsto e em risco de cada um.
- **Listas com tempo e prazo:** linhas da Fila, de "Precisa de você", da página do agente (Equipe › agente, que também ganhou o "agora" dele) e dos Atribuídos a mim / Meu atendimento mostram o prazo (vence em / estourou há), o consumo do previsto e, nas listas do agente, a etapa e há quanto tempo.
- **Fila: ordenar por "Prazo estourando"** (`?ordem=prazo`): o que estourou há mais tempo primeiro, depois o prazo mais próximo; sem prazo no fim.
- **Tempo real:** Início do gestor, Fila e página do agente buscam os dados de novo a cada 60 s com a aba visível (a leitura da equipe segue 20 s em cache); entre uma busca e outra, os relógios contam no navegador.

### Mudanças
- Nas listas, o consumo do previsto vem dos intervalos registrados no banco (uma leitura para a lista toda); chamado sem registro mostra só o prazo até ser registrado.
- O formatador de fuso das horas úteis é criado uma vez por fuso (a conta roda a cada segundo nas telas).

## v1.18.1

### Mudanças
- **Filtro de setores em uma linha** (Início do gestor, Tempos do setor e Fila; na Fila cada chip mostra quantos chamados tem). Os setores principais ficam numa linha, com o número de subsetores; escolher um filtra o setor inteiro (`?area=<nome>`) e abre uma segunda linha só com os subsetores dele (e "Geral", para os chamados do próprio setor principal). Cada linha mostra até 4 e recolhe o resto em "+N"; o escolhido sempre aparece.
- **Chamados de teste (tag `teste`) não entram nas contas.** Ficam fora de todos os números, gráficos e da lista "Precisa de você" do Início do gestor e dos Tempos do setor (e não pedem registro de histórico). Continuam nas listas (Fila, Equipe, Atribuídos), para o "Agir como" seguir funcionando. Os ids vêm de uma busca só (`tags:teste`) junto com a leitura da equipe.

## v1.18.0

### Novidades
- **Início do gestor com gráficos** (gráficos do shadcn/Recharts, cores do tema, claro e escuro). Filtros na URL: setor, período (7, **30** ou 90 dias) e horas úteis ou corridas (`?setor=&periodo=&tempo=`).
  - **Quatro números clicáveis:** aguardando decisão (com o mais antigo), **prazo vencido** (e quantos vencem em até 2 dias úteis), **entraram × finalizados** no período e **tempo até finalizar** (mediana, comparada com o período anterior).
  - **A equipe está dando conta?** Barras de entraram e finalizados por dia (7 dias) ou por semana.
  - **O que está atrasado?** Rosca com os prazos dos chamados em atendimento (vencido, vence em breve, no prazo, sem prazo). Cada faixa abre a Fila filtrada.
  - **Onde os chamados param?** Tempo médio por etapa. Só o gargalo da equipe fica em vermelho; as etapas que dependem do solicitante (Aguardando solicitante, Concluído, Não autorizado) aparecem em cinza claro.
  - **Quem está sobrecarregado?** Abertos de cada agente divididos por estado, com a média da equipe. Quem está sem chamado vira uma linha de texto.
  - **Precisa de você:** um motivo por chamado, o mais grave primeiro (prazo vencido, sem responsável, sua decisão, pausa há mais de 1 dia útil, solicitante respondeu), com a ação na linha.
- **Fila: filtro de prazo** (`?prazo=vencido|em_breve|no_prazo|sem_prazo`), usado pelos gráficos do Início.

### Mudanças
- **Registro do histórico mais completo.** O "Atualizar registros" e o Início do gestor passam a pegar também os chamados encerrados nos últimos 90 dias e os que têm registro **desatualizado** (ex.: o solicitante aprovou, o Zammad finalizou e ninguém abriu o chamado depois). O Início registra uns poucos sozinho depois de responder (sem atrasar a tela).
- **Leitura da equipe única:** a busca do Zammad já traz abertos e encerrados, e o modo "só abertos" passou a filtrar essa mesma leitura. A aba Finalizado e o Início não custam buscas a mais.
- Dependência `recharts >=3` declarada (o core já a tem).

## v1.17.0

### Mudanças
- **App no celular passa a ser configurado no core**, em **Configurações → Apps instaláveis** (`/admin/settings/apps`, core v0.9.28+). O Colabora só declara o app em `contributions.ts` (`installableApps`: `/ext/colabora/app`, atalho "Abrir chamado", ligado por padrão); manifest, ícone, convite de instalação e o `<head>` do iOS vêm do core. O admin liga/desliga a instalação e escolhe nome, nome curto e ícone próprio do app.
  - O nome dado antes em "App no celular" vale como padrão até ser trocado lá. O campo de nome e a dica "O app ainda não tem um nome" saíram do admin do Colabora.
  - O `id` do manifest continua `/ext/colabora/app`: quem já instalou continua com o mesmo app. `/api/colabora/app/manifest` e `/icon` seguem no ar só para essas instalações antigas.

## v1.16.1

### Novidades
- **"Ver como" com modo "Agir como"** (já presente no código da v1.16.0, documentado aqui). Quem tem a permissão `colabora.act-as` (checada no servidor a cada request) escolhe o modo na janela do "Ver como…": as ações vão ao Zammad em nome da pessoa (`X-On-Behalf-Of` = id dela), com as permissões e os gatilhos dela.
  - **Travas:** só em chamados com a tag `teste`; não abre chamado novo; não age como administrador do portal. `COLABORA_ACT_AS_ALLOW_REAL=1` libera chamados reais e alvos administradores (desligado por padrão).
  - **Rastro:** cada ação vai para a auditoria do core (`colabora.act-as.*`) e deixa no chamado a nota interna "Ação executada por X em nome de Y (modo Agir como)". Faixa vermelha fixa enquanto o modo está ligado, com **Sair**.
  - E2E contra o Zammad real: `scripts/e2e-act-as.mjs --confirm` (escreve num chamado de teste).

## v1.16.0

### Novidades
- **Cronômetro de cada etapa, registrado.** Cada mudança de estado, setor ou responsável de um chamado vira um **evento** no banco do Colabora (tabelas `ticket_events` e `ticket_intervals`, que já existiam desde a v1.13.0; sem migration nova) e o tempo em cada estado é gravado em **horas corridas e em horas úteis** (calendário do Zammad). A fonte é o histórico do Zammad; gravar de novo o mesmo evento não duplica.
  - **Quando registra:** a cada leitura de um chamado pela equipe (a tela do chamado) e pelo botão **Atualizar registros** do painel do setor. Banco fora do ar não derruba a tela.
- **Tempos do setor** (gestor/admin; link "Tempos por etapa" na Equipe, `/colabora/tempos` e `/colabora/app/tempos`):
  - **Por etapa:** quantos chamados passaram, tempo **médio por chamado**, o maior e o total, com barra proporcional.
  - **Há mais tempo na etapa atual:** os 5 chamados parados há mais tempo, com link.
  - **Trabalho por responsável:** tempo em Em andamento e quantos chamados.
  - **Filtros:** setor (só os que a pessoa gerencia), 7/30/90 dias e **horas úteis** (padrão) ou **tempo corrido**.
  - **Atualizar registros:** registra, em lotes (até 40 por clique), o histórico dos chamados abertos do setor que ainda não têm tempo gravado; mostra quantos faltam.

### Atenção
- Os tempos só existem a partir do que foi registrado. Chamados que ninguém abriu desde a v1.16.0 aparecem como "sem registro" até o clique em **Atualizar registros**. Chamados encerrados antes disso não entram (o botão cobre só os abertos).
- O histórico do Zammad traz nomes; os ids de estado, setor e responsável vêm de `id_from`/`id_to` quando o Zammad os manda e, senão, de mapas por nome. Se algum nome não casar, o intervalo fica sem responsável ou sem setor (e some do filtro por setor). Vale conferir com chamados reais.
- Escrita **não testada contra o Zammad real**: a leitura do histórico e o recorte de intervalos foram testados com recortes e com Postgres em memória (PGlite).
- O webhook do Zammad (etapa 5 do plano) vai tornar o registro imediato, sem depender de alguém abrir o chamado.

## v1.15.0

### Novidades
- **Cronômetro por etapa** no chamado (seção recolhida "Cronômetros", com a etapa em curso no resumo, contando ao vivo). Calculado do histórico do Zammad, em tempo **corrido** (horas úteis vêm com a etapa 4 do plano). Quem vê o quê:
  - **Gestor/admin:** todas as etapas por onde o chamado passou e o total do chamado.
  - **Responsável:** só as etapas do trabalho dele (Atribuído, Em andamento, Em pausa, Aguardando solicitante), sem total.
  - **Solicitante:** nenhum (o servidor nem envia o dado).
- **Prazo vencido** aparece na linha de status do chamado ("Prazo vencido há 4 d") para todos que veem o prazo; some quando o chamado é finalizado.

### Governança
- **O papel é do chamado, não da conta.** Quem abriu o chamado e não é o responsável é o **solicitante** nele, seja qual for o papel global (admin, gestor de outro setor, agente): não vê painel de equipe, só acompanha e, em Concluído, aprova, pede ajustes ou rejeita. Antes a regra dependia do acesso a grupos do Zammad e deixava o painel aparecer para um admin no próprio chamado (`supervisesGroup` removido). O gestor do setor aloca e autoriza pela Fila; se o chamado está com a pessoa, ela o atende normalmente.
- **Prioridade só do gestor/admin** (`canSetPriority`, também no servidor: "forbidden_priority"). O responsável vê a prioridade, o tempo previsto e o prazo, mas não os altera.
- **"Mudar estado manualmente" só do gestor/admin.** O responsável usa os botões do fluxo (as mesmas transições, já validadas no servidor).

### Correções
- **Ícones do Próximo passo** pelo destino da ação: Pausar com pausa e Aguardar solicitante com ampulheta (antes Pausar herdava a lupa de "Iniciar análise" por ter a mesma cor). Toda ação que abre diálogo leva "…".
- **Pausar e Aguardar solicitante nunca são o botão cheio**: o caminho esperado (Concluir, Iniciar atendimento, Retomar) é o principal.

### Atenção
- A regra nova muda o gestor que abre chamado no **próprio** setor: na tela do chamado ele passa a ser solicitante. Ele segue alocando e autorizando pela Fila.
- Os cronômetros dependem do histórico do Zammad (`ticket_history`, papel de agente); sem ele a seção some. Relógio de prazo/SLA com pausa e horas úteis continua na etapa 6 do plano.

## v1.14.0

### Novidades
- **Estado "Aguardando solicitante"** (id 12 no Zammad). A equipe pergunta e espera: o chamado volta sozinho para Em andamento quando o solicitante responde (gatilho 30 do Zammad).
  - **Chamado:** botão **Aguardar solicitante** no "Próximo passo" (pede a pergunta, que vai como nota pública no mesmo envio) e **Enviar e aguardar resposta** na caixa de resposta (um só envio: a mensagem e o estado juntos). Saída manual: "Retomar sem resposta".
  - **Fila:** etapa própria ao lado de Em pausa. O card mostra **Abrir** (não mais "Escolher agente"). Estado que o Colabora não reconhece vai para **Outros estados** (a aba só aparece com chamado) em vez de cair em silêncio em Em andamento.
  - **Equipe e Início:** "aguardando solicitante" é contado à parte de "com resposta nova"; o indicador de etapas mostra "Etapa 5 de 7 · aguardando solicitante".
  - **Solicitante:** o chamado aparece em "Aguardando você" com a pergunta da equipe.
- **Navegação da Fila por etapa, mobile-first.** No celular, um botão com a etapa atual (e quantos chamados) abre uma **gaveta** com a lista completa; de tablet em diante vira uma **coluna lateral** fixa. As etapas ficam em grupos (Decisão do gestor, Com o agente, Esperando o solicitante, Encerrado) com bolinha de cor e contagem. "Aguardando a sua decisão: N" no topo.
- **Abrir chamado:** o card do setor se abre com o **assunto dentro dele** (antes aparecia depois de toda a lista); campo de **e-mail** validado como e-mail (atributo `acesso_email` do Zammad); a ajuda da etapa Pedido (exemplo e perguntas) é **do setor** (Acesso a sistemas, Desenvolvimento, Infraestrutura, Suporte, Marketing, Manutenção, RH); a revisão mostra "Tecnologia > Acesso a sistemas".

### Correções
- **Fila → "Autorizar e atribuir"** não disparava no primeiro clique depois de escolher o agente (a lista do Radix dentro do diálogo consumia o clique). O seletor de agente passa a ser nativo, e o botão mostra carregamento e o erro, se houver, além do aviso.
- **"Ver como"**: ao trocar de pessoa, a tela e o cache do navegador são refeitos (não mostra mais a pessoa anterior até recarregar).
- **"Solicitante respondeu"**: não conta a mensagem de abertura, nem chamado que o próprio responsável abriu, nem chamado Aguardando solicitante; só mensagem do solicitante depois da última resposta pública da equipe.
- **Contadores com uma regra só** (`isOpenTicket`, `isAwaitingDecision`, `isCustomerWaiting` em `shared/ticket-state.ts`): o Início ("Aguardando decisão" e o "mais antigo") passa a usar o mesmo critério da Fila (Novo, Em análise, Autorizado e Reavaliação, com ou sem responsável), então o Novo atribuído há 50 dias aparece; Equipe, Início e Fila contam "aberto" da mesma forma.
- **Meus chamados**: as abas formam uma partição (Aguardando você + Em andamento + Encerrados = Todos, sem repetir) e uma legenda explica o recorte de 30 dias do Início.
- Novo/Em análise/Reavaliação **com responsável** ganham o selo "atribuído sem iniciar".
- Mensagens e rótulos: "Escolha o assunto para continuar." (era "o setor"); erros somem quando o valor passa a valer e a altura da mensagem é reservada (o botão não pula); "Detalhes · pergunta N de M"; a etapa opcional só de datas chama "Alguma data de preferência?" e a palavra "opcional" aparece uma vez; prioridade sem número ("Baixa", e sem o hífen que sobrava); o item do menu suspenso não fica mais salmão; setor sempre "Pai > Filho"; tempo sempre "há 2 min / há 3 h / há 7 d" (`shared/format.ts`); botão do cabeçalho "Novo chamado"; "Assumir análise" (Novo), "Continuar análise" (Em análise) e "Reavaliar"; a Equipe esconde o filtro por setor quando todo agente atende todos; o número da aba Fila ganha espaço e legenda.

### Atenção
- **Zammad (fora do plugin):** os atributos `acesso_nome` e `acesso_email` já existem, mas as regras ainda não os escondem fora de "Acesso a sistemas" nem os tornam obrigatórios lá, e a regra 61 ainda exige `acesso_para_quem`. Enquanto isso os dois campos aparecem em **todos** os setores. O plugin só lê as regras; falta criá-las no Zammad.
- A fila agora traz uma suposição sobre o gatilho: Aguardando solicitante → Em andamento pelo gatilho 30 não passa pela regra "um Em andamento por agente" (o plugin não vê essa transição).
- Escritas novas (Aguardar solicitante, Enviar e aguardar resposta) testadas só contra o recorte do Zammad, não contra o Zammad real.

## v1.13.0

### Novidades
- **Banco próprio do Colabora** (schema Postgres `colabora`, migration `0000_colabora_inicial`):
  - `ticket_events`: cada mudança de um chamado vinda do Zammad (histórico ou webhook), com chave natural única
    (`event_id`): evento repetido não duplica; fora de ordem não importa (os intervalos são recalculados pela data);
  - `ticket_intervals`: tempo em cada estado (chamado, estado, setor, agente, início, fim, motivo da pausa, nota do
    plugin, segundos corridos e úteis), trocados por inteiro numa transação a cada recálculo;
  - `plugin_notes`: anotações só do plugin.
- **"Interrompido por #N"**: o chamado pausado automaticamente (um Em andamento por agente) ganha essa anotação do
  plugin, que a equipe vê no chamado. Falha no banco não desfaz o atendimento.
- `scripts/run-tests.ps1 -Integration`: testes do banco contra Postgres em memória (PGlite). `scripts/db-generate.ps1`
  gera migrations com o drizzle-kit do core.

### Atenção
- **No próximo deploy o core cria o schema `colabora`** no banco do portal (o `prebuild` aplica as migrations dos
  plugins instalados; migration com erro falha o build).
- Os eventos e intervalos ainda não são preenchidos: a ingestão (webhook e conferência pelo histórico) é a próxima
  versão.
- Correção nos scripts: `run-tests.ps1` sobrescrevia a variável automática `$args` do PowerShell (o vitest não rodava)
  e passa a usar o mesmo mutex do `verify.ps1`; scripts `.ps1` só em ASCII (o PowerShell 5.1 lê arquivo sem BOM como
  ANSI).

## v1.12.0

### Novidades
- **Em pausa**: botões **Pausar** (em Em andamento) e **Retomar** (em Em pausa), para o responsável e para o gestor do
  setor. Pausar pede o motivo (opções do campo `motivo_pausa` do Zammad) e vai num único envio com o estado. Em pausa só
  volta para Em andamento. Aparece na Fila (aba e contador próprios, entre Em andamento e Concluído), no selo e na barra
  de etapas ("Etapa 5 de 7 · em pausa"); a equipe vê o motivo no chamado.
- **Um chamado Em andamento por agente**: ao iniciar ou retomar um chamado, os outros Em andamento do mesmo
  responsável são pausados (motivo "Urgência / outro chamado") antes, e o aviso diz quais. Se o chamado novo não
  puder iniciar, os pausados voltam. Retomar é sempre explícito.
- **O que a mudança exige vem do Zammad**: antes de mudar o estado, o plugin avalia os Core Workflows da tela de
  edição (na FEM, a regra 810 exige tempo previsto e prazo ao entrar em Atribuído ou Em andamento; a 800, o motivo ao
  pausar) e coleta ou preenche no mesmo envio — o Zammad não devolve mais 422. Sem tempo previsto ou prazo definidos
  pelo administrador do setor, o plugin preenche **1 dia útil** (tempo previsto "1 dia"; prazo = agora + 1 dia útil
  pelo calendário do Zammad) e avisa. Outro campo exigido que o plugin não sabe preencher vira uma mensagem clara.
- **Prazo de entrega** (`prazo_entrega`): todos veem no chamado; o administrador do setor edita ao lado do tempo
  previsto. Fila e Início do gestor mostram prazo e tempo previsto em cada linha.
- **Horas úteis pelo calendário do Zammad** (`shared/business-hours.ts`, puro): dias, faixas, feriados e fuso do
  calendário padrão ("Horário comercial FEM", seg–sex 9h–17h). Base dos relógios das próximas versões.

### Mudanças
- O **tempo previsto** passa a ser visto só pela equipe (como no Zammad, onde o campo é oculto para o cliente).
- Mudar o estado à mão para Em pausa sai do seletor manual: só pelo botão Pausar, que pede o motivo.

### Atenção
- A anotação "interrompido por #N" no chamado pausado automaticamente fica para a versão com o banco do plugin; por
  ora o aviso aparece só na tela de quem iniciou.
- O token do Zammad precisa de `admin.calendar` para ler o calendário; sem ele, vale seg–sex 9h–17h (o log avisa).
- Escritas do agente/gestor (pausar, retomar, padrões) testadas só contra o recorte do Zammad, não contra o Zammad real.

## v1.11.0

### Correções
- **Campos condicionais por valor (Core Workflows).** O formulário era montado uma vez só, com o setor, e regras como
  "Sistema afetado = Portal do Colaborador → pergunta Ferramenta do portal" ou "= Broadcast e TVs → Telas afetadas"
  nunca casavam: o assistente não perguntava, o servidor também não, e o Zammad recusava (422). Agora o assistente
  reavalia as regras a cada resposta e o campo liberado aparece **na mesma etapa, logo abaixo** da pergunta que o
  liberou. Resposta de campo que volta a ficar oculto (ou opção que deixa de valer) é descartada. O servidor refaz a
  mesma avaliação com as respostas finais antes de criar o chamado. Vale também para o **chamado filho**, que herda do
  pai o valor que libera o campo e o próprio campo condicional.

### Novidades
- **Avaliador dos Core Workflows completo**: condições do ticket em edição e do ticket salvo (`condition_saved`), pela
  função (`session.role_ids`), com os operadores is / is not (e `is_not`, is any of, is none of), is set / not set,
  contains (all, one, not), starts/ends with e regex; ações show, hide, set_mandatory, set_optional, set_readonly,
  unset_readonly, set_fixed_to, add_option e remove_option, por prioridade (o número maior roda depois e vence).
- **Admin → Setores**: a lista de perguntas mostra também os campos condicionais ("condicional"), para receberem
  texto de ajuda e número de etapa.
- **Prioridade sugerida** (`prioridade_cliente`): o assistente pergunta quando o Zammad a torna obrigatória para quem
  abre; opcional, continua de fora.
- `scripts/export-zammad-schema.mjs`: exporta o recorte do Zammad (grupos, atributos, Core Workflows; só leituras e
  sem dados pessoais) para os testes.

### Segurança
- Toda escrita no Zammad exige, no tipo e na execução, a pessoa que age (`X-On-Behalf-Of`): o histórico do Zammad
  mostra sempre o autor real.

### Atenção
- **A Prioridade sugerida passa a ser perguntada ao solicitante**: no Zammad da FEM ela é obrigatória para o cliente
  na criação (o portal não a enviava, e o Zammad a exigia).
- Conferido contra o recorte REAL do Zammad da FEM de 27/11/2026 (`shared/__fixtures__/fem-schema-live.ts`, testes em
  `form-live.test.ts`): Desenvolvimento (ferramenta e telas condicionais), Suporte, Infraestrutura e Acesso a sistemas,
  e as regras da tela de edição que a próxima versão usa (tempo/prazo ao atribuir ou iniciar, motivo da pausa).
- `pre_condition: current_user.id` nas condições (regra 612 da FEM) passa a ser avaliada.
- `tempo_previsto`, `prazo_entrega` e `motivo_pausa` nunca são perguntados na abertura (nem no chamado filho).

## v1.10.1

### Correções
- **Voltar no chamado filho** leva ao chamado pai (e, numa cadeia de filhos, passo a passo até o chamado raiz, que
  então volta para a lista), em vez de ir sempre para "Atribuídos a mim". O botão diz para onde leva ("Voltar ao
  chamado pai #N").

## v1.10.0

### Novidades
- **Fila: aba "Em aberto"**, a primeira e a padrão: todos os chamados abertos, agrupados por etapa (Novo, Em análise,
  Autorizado, Não autorizado, Reavaliação, Atribuído, Em andamento, Concluído), cada etapa com subtítulo na sua cor, o
  total e até 10 linhas, com o atalho "Ver todos os N" para a aba da etapa. Filtro de setor e ordem valem dentro de
  cada etapa.
- **Só Finalizado encerra de verdade.** Não autorizado e Concluído passam a contar como em aberto (listas, carga dos
  agentes, regra do pai). O cabeçalho do chamado mostra o caminho completo com o cadeado no fim ("Etapa N de M · em
  aberto" / "Encerrado"), e o selo de Finalizado ganha cadeado. O caminho após "Não autorizado" agora mostra
  Reavaliação → Autorizado → … até Finalizado.

### Desempenho
- A leitura mais cara (fila e cada agente: 1 + N buscas no Zammad) fica em memória e é compartilhada por Fila, Início do
  gestor, Equipe e carga por agente. Trocar de aba, setor ou ordem na Fila não volta ao Zammad. Fresca por 20 s
  (`COLABORA_QUEUE_CACHE_SECONDS`, 0 desliga); depois entrega o antigo na hora e atualiza em segundo plano; toda
  escrita do plugin no Zammad descarta o cache.

### Atenção
- Um chamado filho "Não autorizado" agora conta como filho em aberto e impede concluir o pai até ser resolvido.

## v1.9.1

### Correções
- **Desempenho**: a pessoa logada era buscada no Zammad 2–3 vezes por página, em sequência e sem cache; agora é
  uma vez por requisição, com cache de 5 min da conta. A Fila só lê solicitante e tags das linhas da aba aberta (a
  v1.9.0 lia de todos os chamados, inclusive os finalizados), não repete a busca da fila sem responsável e só busca
  os encerrados na aba Finalizado (os 50 mais recentes). 25 linhas por vez, com "Mostrar mais".
- **Retorno visual**: abas, filtros, menu e "Mostrar mais" mostram que estão carregando; os botões de ação
  (atribuir, iniciar atendimento, concluir, responder…) ficam ocupados até a tela atualizar, evitando o clique
  repetido.
- `COLABORA_TIMING=1` registra no log do servidor o tempo de cada chamada ao Zammad (diagnóstico).

## v1.9.0

### Novidades
- **Estado Atribuído**, entre Autorizado e Em andamento. Atribuir um responsável a um chamado Autorizado o leva a
  Atribuído; o agente passa a Em andamento com **"Iniciar atendimento"** (de Atribuído ele não conclui direto).
  Devolver à fila um Atribuído volta a Autorizado. A subtarefa (chamado filho) nasce Atribuída. **Exige configurar o
  Zammad** (estado, gatilho de atribuição e avisos — `docs/zammad-fem.md` §1 e §4); sem o estado no Zammad, o
  comportamento antigo continua (atribuir leva a Em andamento).
- **Histórico do chamado** na visão da equipe: abertura e cada mudança de estado, responsável, setor, prioridade e
  tempo previsto, com data, hora e quem mudou. Lido do histórico do Zammad (`GET /ticket_history/:id`).

### Mudanças
- **Fila com todos os estados**: uma aba por estado, na ordem do fluxo — agora também Atribuído, Em andamento,
  Concluído e Finalizado (a aba "Atribuídos", que juntava os estados com agente, saiu; `?etapa=atribuidos` abre Em
  andamento).
- **Repositório renomeado** para `venore-plugin-colabora` (antes `venore-plugin-zammad`); README e CLAUDE.md
  descrevem o Zammad como motor do Colabora. O nome do pacote (`@venore/plugin-colabora`) não muda.

## v1.8.0

### Novidades
- **Chamado filho com os campos do setor de destino.** O diálogo "Criar chamado filho" busca os campos customizados
  do setor que vai receber (lidos do schema e dos Core Workflows do Zammad, papel `ticket.agent`) e os mostra com o
  mesmo componente do wizard. Os campos que o pai já tem (ex.: Local de uso) vêm preenchidos. Resolve o erro do
  Zammad "Missing required value for field 'local_fisico'".
- Nova feature `get-child-form` (server action `getChildFormAction`), com a mesma checagem de permissão da criação.
- A criação remonta o formulário no servidor, valida as respostas e inclui o resumo delas no artigo, mantendo a
  primeira linha "Chamado filho de #N — título".

### Mudanças
- "Pedir a outro setor" lista e aceita só setores folha; setor com subgrupos é recusado com "Escolha o assunto em
  <setor> para continuar.".
- `FieldInput` saiu do wizard para `routes/public/field-input.tsx` (usado pelo wizard e pelo chamado filho).
