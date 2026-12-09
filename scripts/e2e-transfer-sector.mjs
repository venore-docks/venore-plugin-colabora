// E2E da transferencia de setor (features/transfer-sector, v1.36.0) num chamado de TESTE do Zammad real.
// Envia o MESMO PUT do plugin, em nome de quem transfere (X-On-Behalf-Of): group_id + owner_id 1 + Novo + nota interna.
// Responde a pergunta que so o Zammad real responde: quem transfere pode mover o chamado para um grupo ao qual NAO tem
// acesso? E depois disso ainda enxerga o chamado? Ao fim devolve o chamado ao setor, responsavel e estado de origem.
//
// Diferenca para o plugin: o script NAO preenche os campos do setor de destino (o plugin os remonta com resolveForm).
// Se o Zammad recusar por campo obrigatorio (422), isso e o que o dialogo do plugin pede antes de enviar.
//
// Uso (ESCREVE no Zammad real; exige --confirm):
//   $env:ZAMMAD_URL="https://colabora.fem.edu.br"; $env:ZAMMAD_API_TOKEN="..."
//   node scripts/e2e-transfer-sector.mjs --confirm --ticket 175 --as gestor@fem.edu.br --to 12
//     --ticket   id do chamado (precisa ter a tag `teste`)
//     --as       e-mail ou id de quem transfere (gestor do setor atual ou o responsavel)
//     --to       id do grupo de destino, ou o nome (ex.: "Manutencao")
//     --back-as  quem devolve o chamado ao fim (padrao: --as; use um gestor do destino se --as perder o acesso)
//     --keep     nao devolve (deixa o chamado no destino)
// Mensagens so em ASCII (encoding do console).

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 && args[at + 1] && !args[at + 1].startsWith("--") ? args[at + 1] : fallback;
};

const BASE = (process.env.ZAMMAD_URL ?? "").trim().replace(/\/+$/, "");
const TOKEN = (process.env.ZAMMAD_API_TOKEN ?? "").trim();
const TICKET_ID = Number(option("ticket", ""));
const AS = option("as", "");
const TO = option("to", "");
const BACK_AS = option("back-as", AS);
const TEST_TAG = "teste";
const RUN = `e2e-transfer-${Date.now()}`;

function fail(message) {
  console.error(`[e2e] ERRO: ${message}`);
  process.exit(1);
}
const log = (message) => console.log(`[e2e] ${message}`);

if (!BASE || !TOKEN) fail("defina ZAMMAD_URL e ZAMMAD_API_TOKEN.");
if (!Number.isInteger(TICKET_ID) || TICKET_ID <= 0) fail("informe --ticket <id> (chamado com a tag teste).");
if (!AS) fail("informe --as <e-mail ou id> de quem transfere.");
if (!TO) fail("informe --to <id ou nome do grupo de destino>.");
if (!flag("confirm")) fail(`este script ESCREVE no chamado ${TICKET_ID} do Zammad real. Rode de novo com --confirm.`);

const normalize = (value) => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

class HttpError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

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
    throw new HttpError(`${method} ${path.split("?")[0]} -> HTTP ${response.status}: ${normalize(human).slice(0, 300)}`, response.status);
  }
  return data;
}

async function findUser(value) {
  if (/^\d+$/.test(value)) return zammad(`users/${value}`);
  const found = await zammad(`users/search?query=${encodeURIComponent(`email:"${value}"`)}&limit=5`);
  const user = found.find((candidate) => normalize(candidate.email) === normalize(value));
  if (!user) fail(`usuario ${value} nao encontrado no Zammad.`);
  return user;
}

const escapeHtml = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

async function main() {
  const actor = await findUser(AS);
  const backUser = BACK_AS === AS ? actor : await findUser(BACK_AS);
  log(`quem transfere: ${actor.firstname} ${actor.lastname} (id ${actor.id}); quem devolve: id ${backUser.id}`);

  const groups = await zammad("groups");
  const destination = /^\d+$/.test(TO)
    ? groups.find((group) => group.id === Number(TO))
    : groups.find((group) => normalize(group.name_last ?? group.name.split("::").pop()) === normalize(TO) || normalize(group.name) === normalize(TO));
  if (!destination) fail(`grupo de destino "${TO}" nao encontrado.`);
  if (!destination.active) fail(`grupo de destino ${destination.name} esta inativo.`);
  if (groups.some((group) => group.active && group.parent_id === destination.id)) fail(`${destination.name} tem subgrupos: escolha o assunto (um subgrupo), como no plugin.`);

  const readAs = (user) => zammad(`tickets/${TICKET_ID}`, { as: user.id });
  const readTags = (user) => zammad(`tags?object=Ticket&o_id=${TICKET_ID}`, { as: user.id }).then((data) => data.tags ?? []);

  // Guarda igual a do "agir como": so chamado com a tag `teste`.
  const original = await readAs(actor);
  if (!(await readTags(actor)).some((tag) => normalize(tag) === TEST_TAG)) fail(`chamado ${TICKET_ID} sem a tag "${TEST_TAG}". Nada foi feito.`);
  if (original.group_id === destination.id) fail(`o chamado ja esta em ${destination.name}. Escolha outro destino.`);
  const originGroup = groups.find((group) => group.id === original.group_id);
  log(`chamado #${original.number}: grupo ${originGroup?.name ?? original.group_id} (id ${original.group_id}), responsavel ${original.owner_id}, estado ${original.state_id}`);
  log(`destino: ${destination.name} (id ${destination.id})`);
  const actorAccess = actor.group_ids?.[String(destination.id)] ?? actor.group_ids?.[destination.id] ?? null;
  log(`acesso direto de quem transfere ao destino: ${actorAccess ? JSON.stringify(actorAccess) : "nenhum"} (papeis tambem podem dar acesso)`);

  const states = await zammad("ticket_states");
  const novo = states.find((state) => state.active && normalize(state.name) === "novo");
  const originState = states.find((state) => state.id === original.state_id);
  if (originState && /^(conclu|finaliz)/.test(normalize(originState.name))) {
    fail(`chamado em ${originState.name}: o plugin nao transfere. Use outro chamado, ou volte-o a Em analise antes.`);
  }

  const checks = [];
  const check = (label, ok, detail = "") => {
    checks.push(ok);
    console.log(`${ok ? "OK  " : "ERRO"} ${label}${detail ? ` (${detail})` : ""}`);
  };

  // 1. O PUT do plugin.
  const reason = `E2E: teste da transferencia de setor [${RUN}]`;
  const note = `Transferido de ${originGroup?.name ?? "?"} para ${destination.name} por ${actor.firstname} ${actor.lastname}.\nMotivo: ${reason}`;
  const body = {
    group_id: destination.id,
    owner_id: 1,
    article: {
      subject: `Transferido para ${destination.name}`,
      body: note.split("\n").map((line) => `<p>${escapeHtml(line)}</p>`).join(""),
      content_type: "text/html",
      type: "note",
      internal: true,
    },
  };
  if (novo && original.state_id !== novo.id) body.state_id = novo.id;

  console.log("");
  console.log("============ E2E TRANSFERIR SETOR ============");
  let transferred = false;
  try {
    await zammad(`tickets/${TICKET_ID}`, { method: "PUT", as: actor.id, body });
    transferred = true;
    check("PUT em nome de quem transfere foi aceito", true);
  } catch (error) {
    check("PUT em nome de quem transfere foi aceito", false, error.message);
  }

  // 2. Quem transferiu ainda enxerga? (403/404 = deixou de ver; o plugin leva para o inicio.)
  let after = null;
  let reader = actor;
  try {
    after = await readAs(actor);
    log("quem transferiu ainda enxerga o chamado.");
  } catch (error) {
    log(`quem transferiu NAO enxerga mais o chamado (${error.status ?? "?"}); lendo como ${backUser.id}.`);
    reader = backUser;
    after = await readAs(backUser).catch((inner) => {
      log(`leitura como ${backUser.id} tambem falhou: ${inner.message}. Use --back-as com um gestor do destino.`);
      return null;
    });
  }

  // 3. Conferencia.
  if (transferred && after) {
    check("grupo = destino", after.group_id === destination.id, `group_id ${after.group_id}`);
    check("sem responsavel (fila)", after.owner_id === 1, `owner_id ${after.owner_id}`);
    if (novo) check("estado = Novo", after.state_id === novo.id, `state_id ${after.state_id}`);
    const articles = await zammad(`ticket_articles/by_ticket/${TICKET_ID}`, { as: reader.id }).catch(() => []);
    const noteArticle = articles.find((article) => String(article.body ?? "").includes(RUN));
    check("nota interna gravada", Boolean(noteArticle && noteArticle.internal), noteArticle ? `artigo ${noteArticle.id}` : "nao achei");
    if (noteArticle) check("nota com autoria de quem transferiu", noteArticle.created_by_id === actor.id, `created_by ${noteArticle.created_by_id}`);
    const tags = await readTags(reader).catch(() => []);
    check("tag teste continua", tags.some((tag) => normalize(tag) === TEST_TAG));
  }

  // 4. Devolve ao estado de origem (setor, responsavel e estado), com nota interna.
  if (transferred && !flag("keep")) {
    try {
      await zammad(`tickets/${TICKET_ID}`, {
        method: "PUT",
        as: backUser.id,
        body: {
          group_id: original.group_id,
          owner_id: original.owner_id,
          state_id: original.state_id,
          article: { subject: "E2E: devolvido", body: `<p>E2E: devolvido ao setor de origem [${RUN}]</p>`, content_type: "text/html", type: "note", internal: true },
        },
      });
      const restored = await readAs(backUser).catch(() => null);
      check("devolvido ao setor/responsavel/estado de origem", Boolean(restored && restored.group_id === original.group_id && restored.owner_id === original.owner_id && restored.state_id === original.state_id));
    } catch (error) {
      check("devolvido ao setor/responsavel/estado de origem", false, `${error.message}. Devolva manualmente ou rode com --back-as <gestor do destino>.`);
    }
  }

  const ok = checks.length > 0 && checks.every(Boolean);
  console.log(ok ? "RESULTADO: OK" : "RESULTADO: FALHOU");
  process.exit(ok ? 0 : 1);
}

main().catch((error) => fail(error.message));
