// Recorte REAL da FEM (fem-schema-live) + a configuração das dicas de Tecnologia::Suporte pedida ao Zammad em 01/12/2026
// (campos `dica_*` e `resolvido_na_abertura`, workflows "Suporte - Dicas ocultas por padrão" e "Suporte - Dica …").
// Os workflows de exibição estão ATIVOS aqui (no Zammad nascem desativados até o plugin publicar o suporte). Usado só
// nos testes de shared/self-service.ts.
import type { ZammadAttribute, ZammadSchema, ZammadWorkflow } from "../../contracts/zammad";
import { FEM_SCHEMA_LIVE } from "./fem-schema-live";

export const SUPORTE = 19;

const shownEverywhere = {
  create_middle: { "ticket.customer": { shown: true, required: false }, "ticket.agent": { shown: true, required: false } },
  edit: { "ticket.customer": { shown: true, required: false }, "ticket.agent": { shown: true, required: false } },
};

function boolean(name: string, display: string, position: number): ZammadAttribute {
  return {
    name,
    object: "Ticket",
    display,
    data_type: "boolean",
    active: true,
    editable: true,
    position,
    // Sem valor padrão: a métrica conta Não como "viu e não resolveu".
    data_option: { options: { true: "Sim", false: "Não" }, null: true },
    screens: shownEverywhere,
  };
}

const TIPS: [string, string, number][] = [
  ["dica_computador_reiniciar", "Reinicie o computador (salve o que estiver aberto antes). Resolveu?", 920],
  ["dica_computador_cabos", "Confira se os cabos de energia e do monitor estão bem encaixados. Resolveu?", 921],
  ["dica_projetor_energia", "Confira se o projetor ou a TV está na tomada e com a luz acesa. Resolveu?", 922],
  ["dica_projetor_entrada", "Confira o cabo HDMI nas duas pontas e escolha a entrada certa no aparelho (botão Source ou Input). Resolveu?", 923],
  ["dica_projetor_controle", "Se usa controle, troque as pilhas ou use os botões do próprio aparelho. Resolveu?", 924],
  ["dica_internet_wifi", "Desligue e ligue o Wi-Fi do seu aparelho e confira se ele está na rede da FEM. Resolveu?", 925],
  ["dica_internet_reiniciar", "Reinicie o aparelho e tente de novo. Resolveu?", 926],
];

const attributes: ZammadAttribute[] = [...TIPS.map(([name, display, position]) => boolean(name, display, position)), boolean("resolvido_na_abertura", "Resolvido na abertura", 930)];

function workflow(id: number, name: string, priority: number, screens: string[], condition: Record<string, unknown>, perform: ZammadWorkflow["perform"]): ZammadWorkflow {
  return { id, name, active: true, object: "Ticket", priority, stop_after_match: false, preferences: { screen: screens }, condition_selected: condition, condition_saved: {}, perform };
}

const inSupport = { "ticket.group_id": { operator: "is", value: [String(SUPORTE)] } };
const item = (value: string) => ({ "ticket.item_atendimento": { operator: "is", value: [value] } });
// O Zammad grava a condição de booleano como texto ("false"); o avaliador compara como texto dos dois lados.
const answeredNo = (name: string) => ({ [`ticket.${name}`]: { operator: "is", value: ["false"] } });
const show = (name: string): ZammadWorkflow["perform"] => ({ [`ticket.${name}`]: { operator: ["show", "set_mandatory"], show: "true", set_mandatory: "true" } });

const workflows: ZammadWorkflow[] = [
  workflow(
    9001,
    "Suporte - Dicas ocultas por padrão",
    505,
    ["create_middle", "edit"],
    {},
    Object.fromEntries(attributes.map((attribute) => [`ticket.${attribute.name}`, { operator: "hide", hide: "true" }])),
  ),
  workflow(9002, "Suporte - Dica computador 1", 730, ["create_middle"], { ...inSupport, ...item("computador") }, show("dica_computador_reiniciar")),
  workflow(9003, "Suporte - Dica computador 2", 731, ["create_middle"], { ...inSupport, ...item("computador"), ...answeredNo("dica_computador_reiniciar") }, show("dica_computador_cabos")),
  workflow(9004, "Suporte - Dica projetor 1", 732, ["create_middle"], { ...inSupport, ...item("projetor_tv") }, show("dica_projetor_energia")),
  workflow(9005, "Suporte - Dica projetor 2", 733, ["create_middle"], { ...inSupport, ...item("projetor_tv"), ...answeredNo("dica_projetor_energia") }, show("dica_projetor_entrada")),
  workflow(9006, "Suporte - Dica projetor 3", 734, ["create_middle"], { ...inSupport, ...item("projetor_tv"), ...answeredNo("dica_projetor_entrada") }, show("dica_projetor_controle")),
  workflow(9007, "Suporte - Dica internet 1", 735, ["create_middle"], { ...inSupport, ...item("internet_wifi") }, show("dica_internet_wifi")),
  workflow(9008, "Suporte - Dica internet 2", 736, ["create_middle"], { ...inSupport, ...item("internet_wifi"), ...answeredNo("dica_internet_wifi") }, show("dica_internet_reiniciar")),
];

export const SUPPORT_TIPS_SCHEMA: ZammadSchema = {
  ...FEM_SCHEMA_LIVE,
  attributes: [...FEM_SCHEMA_LIVE.attributes, ...attributes],
  workflows: [...FEM_SCHEMA_LIVE.workflows, ...workflows],
};
