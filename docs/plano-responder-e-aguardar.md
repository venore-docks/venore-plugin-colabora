# Responder e aguardar o solicitante — plano

Status: **aprovado em 03/12/2026 (mockup testado), implementado no plugin na v1.29.0.** A parte do Zammad (campos,
gatilhos, agendador) está em `docs/zammad-prompt-responder-aguardar.md`; a referência em `docs/zammad-fem.md`.

## O caso real

Um gestor, com o chamado em **Em análise**, precisou pedir uma informação ao solicitante. O estado não mudou: o
relógio de Em análise continuou correndo enquanto o chamado esperava a pessoa.

## Princípio

O gestor e o agente decidem **só o que a mensagem faz**, no momento em que a enviam, e não podem esquecer: o envio
para e pergunta. Todo o resto é automático. O Colabora grava a intenção no mesmo envio; o Zammad (motor) devolve o
chamado, lembra o solicitante e finaliza quando ninguém responde.

## Decisões

| # | Pergunta | Decisão |
|---|---|---|
| 1 | Chave ou diálogo | **Diálogo que bloqueia** ao clicar em Enviar (uma chave seria esquecida). Clicar fora não fecha; Esc e "Voltar e editar a mensagem" voltam sem enviar; o foco começa em "Voltar" |
| 2 | Onde o diálogo aparece | Resposta **pública** da equipe em **Em análise** e **Em andamento**, e nas etapas que levam a elas: **Novo** (gestor: responder = iniciar a análise) e **Atribuído** (responsável: responder = iniciar o atendimento). Nota interna e as demais etapas enviam direto |
| 3 | Saídas | **Sim, aguardar a resposta** · **Não, só responder** · **Concluir o atendimento** (só o responsável, só em Em andamento; filho aberto deixa a saída desabilitada com o motivo) |
| 4 | Quem muda o estado | **O plugin**, no envio (não um gatilho do Zammad): a pessoa vê a mudança no diálogo antes de confirmar |
| 5 | Volta | O Zammad devolve à etapa de origem (`retorno_espera`) quando o solicitante responde |
| 6 | Lembrete | **Todo dia** até responder (agendador do Zammad, e-mail ao solicitante) |
| 7 | Sem resposta | Em **7 dias** (corridos, desde `aguardando_desde`): **Finalizado** com a tag `sem-respostas-do-solicitante` |
| 8 | Botão "Aguardar solicitante" do Próximo passo | **Removido**: a espera é só pelo diálogo (pergunta e espera vão juntas). "Retomar sem resposta" continua, para a etapa de origem. O botão **Concluir** continua como atalho para concluir sem mensagem |
| 9 | Testes | Todos os caminhos: unitários no plugin e roteiro no Zammad real em chamado com a tag `teste` (abaixo) |

## Como funciona (plugin)

- Regra pura: `shared/reply-outcome.ts` (`replyPlan`, `outcomeAllowed`, `waitFields`, `waitOrigin`), testada em
  `reply-outcome.test.ts`. A tela (`get-ticket` → `AgentControls.replyChoice`) e o servidor (`reply-ticket`) usam a mesma.
- Envio (`features/reply-ticket`):
  1. Novo/Atribuído: a etapa base começa pelo mesmo caminho do botão (`agentUpdateTicket`: valida, preenche tempo
     previsto e prazo exigidos, pausa o outro Em andamento do agente). Se a mensagem falhar depois disso, o erro diz
     que o estado já mudou.
  2. **Só responder**: artigo `email` ao solicitante (como antes).
  3. **Aguardar**: UM `PUT tickets/{id}` com o artigo `email`, o estado Aguardando solicitante, `retorno_espera` = etapa
     base e `aguardando_desde` = agora.
  4. **Concluir**: UM `PUT` com o estado Concluído e a mensagem como nota **pública** (o aviso "concluído" do Zammad a
     inclui; como e-mail seriam dois e-mails).
- Sem os campos no Zammad, o plugin se adapta: sem `retorno_espera`, Em análise não oferece aguardar (o gatilho de
  reserva levaria a Em andamento); Em andamento continua aguardando como antes.
- A mudança manual de estado para Aguardando solicitante (seletor do gestor) grava os mesmos campos.
- Tela: diálogo em `routes/public/ticket-actions.tsx` (`ReplyOutcomeDialog`); o indicador de etapas mostra a espera na
  etapa de origem; a dica do passo diz para onde volta, o lembrete e os 7 dias.

## Relógios e contagens (sem cálculo novo)

Os cronômetros por etapa medem cada estado: o tempo de Em análise para enquanto o chamado aguarda e retoma na volta.
Aguardando solicitante já é espera do solicitante (cinza no gargalo, fora de "Aguardando decisão"). Novo → Em análise
na primeira resposta cumpre a meta "sair de Novo".

## Roteiro de teste no Zammad real (chamados com a tag `teste`)

1. Gestor, chamado Novo: Enviar → diálogo → "Não, só responder" → Em análise; o solicitante recebe o e-mail.
2. Gestor, Em análise: "Sim, aguardar" → Aguardando solicitante, `retorno_espera` = em_analise, `aguardando_desde` preenchido.
   O solicitante responde pelo portal → volta para **Em análise**. Repetir respondendo por e-mail.
3. Agente, Atribuído: "Sim, aguardar" → Em andamento → Aguardando solicitante (tempo previsto e prazo padrão se vazios);
   o solicitante responde → **Em andamento**.
4. Agente, Em andamento: "Concluir" → Concluído; o e-mail de concluído traz a mensagem. Com filho aberto: saída desabilitada.
5. "Retomar sem resposta" em espera vinda de Em análise → Em análise.
6. Agendador: com `aguardando_desde` ajustado para 2 dias atrás, o lembrete sai; ajustado para 8 dias atrás, o chamado
   vai para Finalizado com a tag `sem-respostas-do-solicitante`.
7. Nota interna em Em análise: salva direto, sem diálogo, estado inalterado.
