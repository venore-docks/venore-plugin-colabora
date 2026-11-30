// E2E do "Agir como": executa o fluxo da FEM num chamado de TESTE do Zammad, cada passo em nome da pessoa certa
// (X-On-Behalf-Of = id dela no Zammad), com os MESMOS payloads que o plugin envia. Confere estado final e autoria
// de cada artigo. Nao apaga nada: o chamado termina Finalizado e continua com a tag `teste`.
//
// Uso (ESCREVE no Zammad real; exige --confirm):
//   $env:ZAMMAD_URL="https://colabora.fem.edu.br"; $env:ZAMMAD_API_TOKEN="..."   # token com admin.user
//   node scripts/e2e-act-as.mjs --confirm [--ticket 175] [--reset]
// Opcional: E2E_FELIPE, E2E_GABRIEL, E2E_DANIARA = e-mail ou id no Zammad (padrao: busca pelo nome completo).
// --reset: se o chamado nao estiver em Novo, Felipe o devolve a Novo (sem responsavel) antes de comecar.
// Mensagens so em ASCII (encoding do console).

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 && args[at + 1] ? args[at + 1] : fallback;
};

const BASE = (process.env.ZAMMAD_URL ?? "").trim().replace(/\/+$/, "");
const TOKEN = (process.env.ZAMMAD_API_TOKEN ?? "").trim();
const TICKET_ID = Number(option("ticket", process.env.E2E_TICKET_ID ?? "175"));
const TEST_TAG = "teste";
const RUN = `e2e-${Date.now()}`; // marca unica desta execucao, para achar cada artigo

function fail(message) {
  console.error(`[e2e] ERRO: ${message}`);
  process.exit(1);
}
const log = (message) => console.log(`[e2e] ${message}`);

if (!BASE || !TOKEN) fail("defina ZAMMAD_URL e ZAMMAD_API_TOKEN.");
if (!flag("confirm")) fail(`este script ESCREVE no chamado ${TICKET_ID} do Zammad real. Rode de novo com --confirm.`);

const normalize = (value) => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

async function zammad(path, { method = "GET", body, as } = {}) {
  const headers = { Authorization: `Token token=${TOKEN}`, Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (as !== undefined) headers["X-On-Behalf-Of"] = String(as);
  const response = await fetch(`${BASE}/api/v1/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!response.ok) {
    const human = data && typeof data === "object" ? (data.error_human ?? data.error ?? text) : text;
    throw new Error(`${method} ${path.split("?")[0]} -> HTTP ${response.status}: ${normalize(human).slice(0, 300)}`);
  }
  return data;
}

async function findUser(envValue, fullName) {
  if (envValue) {
    if (/^\d+$/.test(envValue)) return zammad(`users/${envValue}`);
    const found = await zammad(`users/search?query=${encodeURIComponent(`email:"${envValue}"`)}&limit=5`);
    const user = found.find((candidate) => normalize(candidate.email) === normalize(envValue));
    if (user) return user;
    fail(`usuario ${envValue} nao encontrado no Zammad.`);
  }
  const found = await zammad(`users/search?query=${encodeURIComponent(fullName)}&limit=10`);
  const matches = found.filter((candidate) => normalize(`${candidate.firstname} ${candidate.lastname}`) === normalize(fullName) && candidate.active);
  if (matches.length !== 1) fail(`esperava 1 usuario ativo "${normalize(fullName)}", achei ${matches.length}. Use E2E_* com e-mail ou id.`);
  return matches[0];
}

const STEP_NAMES = {
  novo: "novo",
  em_analise: "em analise",
  autorizado: "autorizado",
  atribuido: "atribuido",
  em_andamento: "em andamento",
  aguardando: "aguardando solicitante",
  concluido: "concluido",
  finalizado: "finalizado",
};

async function main() {
  const [felipe, gabriel, daniara] = await Promise.all([
    findUser(process.env.E2E_FELIPE, "Felipe Cardoso"),
    findUser(process.env.E2E_GABRIEL, "Gabriel Negri"),
    findUser(process.env.E2E_DANIARA, "Daniara Castro"),
  ]);
  log(`Felipe=${felipe.id} Gabriel=${gabriel.id} Daniara=${daniara.id}`);

  const states = await zammad("ticket_states");
  const stateId = {};
  for (const [key, name] of Object.entries(STEP_NAMES)) {
    const state = states.find((candidate) => candidate.active && normalize(candidate.name).startsWith(name));
    if (!state) fail(`estado "${name}" nao existe no Zammad.`);
    stateId[key] = state.id;
  }
  const stepOf = (id) => Object.keys(stateId).find((key) => stateId[key] === id) ?? `estado ${id}`;

  // Leituras em nome de Felipe (o dono do token pode nao enxergar o grupo).
  const readTicket = () => zammad(`tickets/${TICKET_ID}`, { as: felipe.id });
  const readTags = async () => (await zammad(`tags?object=Ticket&o_id=${TICKET_ID}`, { as: felipe.id })).tags ?? [];

  // Guarda igual a do plugin: so chamado com a tag `teste`.
  let ticket = await readTicket();
  if (!(await readTags()).some((tag) => normalize(tag) === TEST_TAG)) fail(`chamado ${TICKET_ID} sem a tag "${TEST_TAG}". Nada foi feito.`);
  if (ticket.customer_id !== gabriel.id) fail(`o cliente do chamado ${TICKET_ID} nao e Gabriel (customer_id ${ticket.customer_id}).`);
  log(`chamado #${ticket.number} (id ${TICKET_ID}), estado atual: ${stepOf(ticket.state_id)}`);

  if (ticket.state_id !== stateId.novo) {
    if (!flag("reset")) fail(`o chamado precisa comecar em Novo (esta em ${stepOf(ticket.state_id)}). Rode com --reset para Felipe devolve-lo a Novo.`);
    await zammad(`tickets/${TICKET_ID}`, { method: "PUT", as: felipe.id, body: { state_id: stateId.novo, owner_id: 1 } });
    log("reset: chamado devolvido a Novo, sem responsavel.");
  }

  const before = new Set((await zammad(`ticket_articles/by_ticket/${TICKET_ID}`, { as: felipe.id })).map((article) => article.id));
  const expected = []; // { label, userId }
  const failures = [];

  async function step(label, run) {
    try {
      await run();
      log(`ok  - ${label}`);
    } catch (error) {
      failures.push(`${label}: ${error.message}`);
      log(`FALHOU - ${label}: ${error.message}`);
      throw error;
    }
  }
  const html = (text) => `<p>${text} [${RUN}]</p>`;
  const putState = (user, target, extra = {}) => zammad(`tickets/${TICKET_ID}`, { method: "PUT", as: user.id, body: { state_id: stateId[target], ...extra } });
  // Resposta publica da equipe = e-mail ao solicitante (reply-ticket, modo agente).
  const staffReply = (user, text) => {
    expected.push({ label: `${user.firstname}: ${text}`, userId: user.id, marker: text });
    return zammad("ticket_articles", {
      method: "POST",
      as: user.id,
      body: { ticket_id: TICKET_ID, subject: `Re: ${ticket.title}`, body: html(text), content_type: "text/html", type: "email", sender: "Agent", internal: false, to: gabriel.email },
    });
  };
  // Resposta / decisao do solicitante = artigo web de Cliente (reply-ticket e customer-respond).
  const customerArticle = (subject, text) => {
    expected.push({ label: `Gabriel: ${subject}`, userId: gabriel.id, marker: text });
    return zammad("ticket_articles", {
      method: "POST",
      as: gabriel.id,
      body: { ticket_id: TICKET_ID, subject, body: html(text), content_type: "text/html", type: "web", sender: "Customer", internal: false },
    });
  };
  // Os gatilhos do Zammad mudam o estado depois da escrita do cliente: espera um pouco.
  async function waitState(target, seconds = 15) {
    for (let i = 0; i < seconds; i++) {
      ticket = await readTicket();
      if (ticket.state_id === stateId[target]) return true;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    return false;
  }

  try {
    // 1. Felipe abre, coloca Em analise e pergunta ao solicitante. (No plugin, "Aguardar solicitante" so existe a
    //    partir de Em andamento; em Em analise o gestor responde e o chamado segue Em analise.)
    await step("1a Felipe: Iniciar analise", () => putState(felipe, "em_analise"));
    await step("1b Felipe: pergunta ao solicitante", () => staffReply(felipe, "E2E agir como: pode detalhar o pedido?"));
    // 2. Gabriel responde.
    await step("2 Gabriel: responde", () => customerArticle(`Re: ${ticket.title}`, "E2E agir como: segue o detalhe."));
    // 3. Felipe autoriza e atribui a Daniara (Autorizado -> Atribuido), com tempo previsto e prazo se faltarem.
    await step("3a Felipe: Autorizar", () => putState(felipe, "autorizado"));
    await step("3b Felipe: atribuir a Daniara", async () => {
      ticket = await readTicket();
      const extra = { owner_id: daniara.id };
      if (!ticket.tempo_previsto) {
        const attributes = await zammad("object_manager_attributes");
        const field = attributes.find((attribute) => attribute.object === "Ticket" && attribute.name === "tempo_previsto");
        const options = field?.data_option?.options ?? {};
        const key = (Array.isArray(options) ? options.map((option) => option.value) : Object.keys(options)).find((value) => String(value).trim() === "1d");
        if (key) extra.tempo_previsto = key;
      }
      if (!ticket.prazo_entrega) extra.prazo_entrega = new Date(Date.now() + 2 * 86400000).toISOString();
      await putState(felipe, "atribuido", extra);
    });
    // 4. Daniara inicia, pergunta (Aguardando solicitante), Gabriel responde (gatilho volta a Em andamento), conclui.
    await step("4a Daniara: Iniciar atendimento", () => putState(daniara, "em_andamento"));
    await step("4b Daniara: enviar e aguardar resposta", () => {
      expected.push({ label: "Daniara: pergunta (aguardando)", userId: daniara.id, marker: "E2E agir como: confirma o ajuste?" });
      return zammad(`tickets/${TICKET_ID}`, {
        method: "PUT",
        as: daniara.id,
        body: {
          state_id: stateId.aguardando,
          article: { subject: `Re: ${ticket.title}`, body: html("E2E agir como: confirma o ajuste?"), content_type: "text/html", type: "email", sender: "Agent", internal: false, to: gabriel.email },
        },
      });
    });
    await step("4c Gabriel: responde", () => customerArticle(`Re: ${ticket.title}`, "E2E agir como: confirmo."));
    await step("4d volta a Em andamento", async () => {
      if (!(await waitState("em_andamento"))) {
        log("aviso: o gatilho nao devolveu a Em andamento; Daniara usa Retomar sem resposta.");
        await putState(daniara, "em_andamento");
      }
    });
    await step("4e Daniara: Concluir", () => putState(daniara, "concluido"));
    // 5. Gabriel pede ajustes (gatilho: Concluido -> Em andamento, tag ajustes).
    await step("5 Gabriel: Pedir ajustes", () => customerArticle("[AJUSTAR]", "E2E agir como: falta um ajuste."));
    // 6. Daniara volta a Em andamento (se o gatilho ainda nao levou) e conclui de novo.
    await step("6a Em andamento de novo", async () => {
      if (!(await waitState("em_andamento"))) await putState(daniara, "em_andamento");
    });
    await step("6b Daniara: Concluir de novo", () => putState(daniara, "concluido"));
    // 7. Gabriel aprova (gatilho: Concluido -> Finalizado).
    await step("7 Gabriel: Aprovar", () => customerArticle("[APROVADO]", "Aprovado."));
  } catch {
    // o passo que falhou ja foi registrado; segue para o relatorio
  }

  // Verificacao: estado final, tag e autoria de cada artigo novo (em ordem).
  const finished = await waitState("finalizado");
  const tags = await readTags();
  const articles = (await zammad(`ticket_articles/by_ticket/${TICKET_ID}`, { as: felipe.id }))
    .filter((article) => !before.has(article.id) && article.sender !== "System" && !article.internal)
    .sort((a, b) => a.id - b.id);

  console.log("");
  console.log("============ E2E AGIR COMO ============");
  console.log(`estado final: ${stepOf(ticket.state_id)} ${finished ? "(OK)" : "(ESPERADO finalizado)"}`);
  console.log(`tag teste: ${tags.some((tag) => normalize(tag) === TEST_TAG) ? "OK" : "SUMIU"}`);
  let authorship = true;
  expected.forEach((item) => {
    const article = articles.find((candidate) => String(candidate.body ?? "").includes(`${item.marker} [${RUN}]`));
    const ok = article && article.created_by_id === item.userId;
    if (!ok) authorship = false;
    console.log(`${ok ? "OK  " : "ERRO"} ${item.label} -> artigo ${article?.id ?? "-"} autor ${article?.created_by_id ?? "-"} (esperado ${item.userId})`);
  });
  failures.forEach((message) => console.log(`falha: ${message}`));
  const ok = finished && authorship && failures.length === 0;
  console.log(ok ? "RESULTADO: OK" : "RESULTADO: FALHOU");
  process.exit(ok ? 0 : 1);
}

main().catch((error) => fail(error.message));
