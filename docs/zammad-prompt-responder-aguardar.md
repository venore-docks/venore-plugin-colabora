# Prompt — configurar no Zammad o "responder e aguardar o solicitante" (Colabora v1.29.0)

Para colar num agente com acesso ao navegador (logado como administrador no Zammad da FEM). Os nomes abaixo (campos
`retorno_espera` e `aguardando_desde`, valores `em_analise` e `em_andamento`, tag `sem-respostas-do-solicitante`)
são o contrato com o Colabora: não mude sem mudar o plugin (`shared/reply-outcome.ts`).

---

Você vai configurar o Zammad da FEM (https://colabora.fem.edu.br, versão 7.2) para o novo fluxo de **pergunta ao
solicitante**. Contexto, para você entender o que está montando:

- A equipe usa o portal **Colabora**, não a tela do Zammad. Quando um gestor (chamado **Em análise**) ou um agente
  (chamado **Em andamento**) envia uma pergunta ao solicitante, o Colabora muda o chamado para o estado
  **Aguardando solicitante** e, no mesmo envio, grava dois campos novos no chamado:
  - `retorno_espera`: a etapa para onde o chamado deve voltar (`em_analise` ou `em_andamento`);
  - `aguardando_desde`: a data e hora em que a espera começou.
- O Zammad precisa: (1) devolver o chamado à etapa certa quando o solicitante responder; (2) lembrar o solicitante
  **todo dia**; (3) **finalizar** o chamado com a tag `sem-respostas-do-solicitante` se ninguém responder em **7 dias**.
- O Colabora também pode **concluir** o chamado junto com a mensagem do agente: a mensagem vai como **nota pública**
  no mesmo envio que muda o estado para Concluído.

Antes de mudar qualquer coisa, abra **Administração → Gatilho**, **Agendador**, **Objetos** e **Fluxos de trabalho
principais** e anote o que existe sobre "Aguardando solicitante" (nome, id, condições, ações). Eu preciso disso no
relatório final.

## 1. Objetos (Administração → Objetos → Ticket)

Crie dois atributos e, ao final, clique em **Atualizar** (o Zammad aplica as mudanças de objeto só depois disso):

1. **Volta da espera**
   - Nome: `retorno_espera` (exatamente)
   - Formato: **Seleção** (select), sem valor padrão, não obrigatório
   - Opções (chave → rótulo): `em_analise` → `Em análise`; `em_andamento` → `Em andamento`
   - Telas: **não** aparece na criação (nem para cliente, nem para agente). Na edição, aparece para **agentes**
     (para conferência) e **não** para clientes.
2. **Aguardando desde**
   - Nome: `aguardando_desde` (exatamente)
   - Formato: **Data e hora** (datetime), sem padrão, não obrigatório
   - Telas: as mesmas do anterior (só agentes, só na edição).

Em **Fluxos de trabalho principais**, crie um fluxo `Espera do solicitante - somente leitura` (objeto Ticket, telas
criação e edição, sem condição) com a ação: `Volta da espera` e `Aguardando desde` → **somente leitura**. Quem grava
os dois campos é o Colabora, pela API.

## 2. Estado para o gestor (Fluxos de trabalho principais)

Os fluxos `Estado - Habilitado para … - Administrador` (ids 601, 603, 605, 607, um por setor) fixam quais estados o
gestor vê. Em cada um:

- na condição **Estado é**, inclua **Aguardando solicitante**;
- na ação **fixar opções** do Estado, inclua **Aguardando solicitante**.

Confira os fluxos do agente (602, 604, 606…): Aguardando solicitante já deve estar lá (vindo de Em andamento). Se não
estiver, **não mude**: só me conte.

## 3. Gatilhos (Administração → Gatilho)

1. **Ache o gatilho que hoje leva Aguardando solicitante → Em andamento** quando o cliente responde (id 30). Acrescente
   a condição `Ticket > Volta da espera` **não é** `Em análise`. Ele passa a valer para a volta a Em andamento e para
   os chamados antigos (campo vazio). Não mude as outras condições nem as ações.
2. **Crie** um gatilho igual a esse, mas para a análise:
   - Nome: `Estado do Ticket - Solicitante respondeu (Aguardando solicitante → Em análise)`
   - Ativado quando: **ação** (chamado atualizado)
   - Condições: as mesmas do gatilho 30 (Estado é Aguardando solicitante; Artigo > Remetente é Cliente; e as que
     excluem as palavras de controle, se houver) **E** `Ticket > Volta da espera` **é** `Em análise`
   - Ação: Estado → **Em análise**. Se o gatilho 30 manda e-mail interno, faça o mesmo aqui, mas para os **gestores do
     setor** (o chamado em análise pode não ter responsável). Se não manda, não mande.
3. **Aviso de "concluído" ao cliente**: no gatilho `Notificação - Chamado concluído` (Estado foi alterado + Estado é
   Concluído), acrescente ao corpo do e-mail a mensagem da equipe, como já é feito no de Não autorizado:
   `Mensagem da equipe: #{article.body_as_text}`. Confira no teste como fica quando o chamado é concluído **sem**
   mensagem (o Zammad pode imprimir `-`); se ficar estranho, me diga em vez de inventar outra solução.
4. **Confira** se existe gatilho que manda e-mail ao cliente ao **entrar** em Aguardando solicitante. O Colabora já
   envia a pergunta por e-mail; um aviso a mais faria o solicitante receber dois e-mails. Se existir, **não apague**:
   me diga o nome e o que ele faz.

## 4. Agendador (Administração → Agendador)

1. **Lembrete diário**
   - Nome: `Lembrete - Aguardando solicitante`
   - Executar: **todos os dias às 09:00**
   - Condições: Estado é **Aguardando solicitante** **E** `Aguardando desde` **antes de (relativo) 1 dia** (para não
     lembrar no mesmo dia da pergunta)
   - Ação: **Notificação → E-mail** ao **Cliente**, visibilidade **pública**
     - Assunto: `Lembrete: o chamado ##{ticket.number} aguarda a sua resposta`
     - Corpo: `Olá, #{ticket.customer.firstname}. A equipe está aguardando a sua resposta no chamado ##{ticket.number}
       (#{ticket.title}) para continuar o atendimento. Responda pelo portal Colabora ou respondendo este e-mail. Sem
       resposta em 7 dias, o chamado será finalizado.` Não inclua link para o Zammad.
2. **Finalizar sem resposta**
   - Nome: `Finalizar - sem resposta do solicitante (7 dias)`
   - Executar: **todos os dias às 09:30** (depois do lembrete)
   - Condições: Estado é **Aguardando solicitante** **E** `Aguardando desde` **antes de (relativo) 7 dias**
   - Ações: Estado → **Finalizado**; Tags → **adicionar** `sem-respostas-do-solicitante`; Notificação → E-mail ao
     **Cliente** (pública): assunto `Chamado ##{ticket.number} finalizado sem resposta`, corpo
     `O chamado ##{ticket.number} (#{ticket.title}) foi finalizado porque não recebemos a sua resposta em 7 dias. Se
     ainda precisar, abra um novo chamado pelo portal Colabora.`

Não altere o agendador `Finalizar chamados concluídos após 48h`.

## 5. O que não fazer

Não altere estados, funções, permissões, outros gatilhos ou agendadores além dos citados. Não crie nem copie tokens
de API. Não apague nada.

## 6. Teste

Use um chamado **de teste** (com a tag `teste`; crie um se não houver, com você mesmo como cliente).

1. Mude o chamado para Em análise, preencha `Volta da espera` = Em análise e `Aguardando desde` = agora, e mude para
   Aguardando solicitante (se o campo estiver somente leitura, desative o fluxo de somente leitura só durante o teste
   e reative depois). Responda como cliente: o chamado deve voltar para **Em análise**.
2. Repita com `Volta da espera` = Em andamento: deve voltar para **Em andamento**. Repita com o campo vazio: Em andamento.
3. Ponha `Aguardando desde` = 2 dias atrás, em Aguardando solicitante, e execute o agendador do lembrete (ou espere a
   hora): o e-mail de lembrete deve sair. Com 8 dias atrás, o de finalizar: Finalizado + tag
   `sem-respostas-do-solicitante` + e-mail ao cliente.
4. No fim, deixe o chamado de teste em Finalizado.

## O que me devolver

- O que existia antes sobre "Aguardando solicitante" (gatilhos, agendadores, fluxos), com nome e id.
- O que você criou e alterou (nome, id, condições e ações de cada item).
- O resultado de cada passo do teste.
- O que você deixou de fazer e por quê (passos 2, 3.3 e 3.4).
