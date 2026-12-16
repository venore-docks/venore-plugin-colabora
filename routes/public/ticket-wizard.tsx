"use client";

import Link from "./nav-link";
import { Fragment, useMemo, useRef, useState, useTransition } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BellRing,
  Check,
  ChevronRight,
  CircleCheck,
  Inbox,
  Lightbulb,
  MessagesSquare,
  Paperclip,
  Pencil,
  Search,
  Send,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button, Input, Textarea, cn } from "@venore/plugin-sdk/ui";
import type { CreatedTicket, FormRules, SectorForm, TicketEquipment, WizardData, WizardStep } from "../../contracts/types";
import {
  DESCRIPTION_MIN,
  SECTOR_REQUIRED_MESSAGE,
  SUBJECT_REQUIRED_MESSAGE,
  TITLE_MAX,
  displayAnswer,
  formatBytes,
  hasSubsectors,
  isEmptyAnswer,
  validateAttachments,
  validateDescription,
  validateField,
  validateFields,
  validateTitle,
  type Answers,
} from "../../shared/answers";
import { matchesSearch } from "../../shared/customer-stats";
import { resolveForm, showFieldLabel } from "../../shared/form";
import { bodyGuidanceFor, type BodyGuidance } from "../../shared/hints";
import { APP_SURFACE, PORTAL_SURFACE } from "../../shared/routes";
import { fieldsUntilTip, resolvedTip } from "../../shared/self-service";
import type { RequesterOption } from "../../shared/requester-choice";
import { createTicketAction } from "./actions";
import { EquipmentPicker, type EquipmentSlot } from "./equipment-picker";
import { FieldError, FieldInput, OptionChip } from "./field-input";
import { accentFor, sectorIcon, type Accent } from "./palette";
import { RequesterPicker } from "./requester-picker";

type StepDef =
  | { kind: "sector"; title: string }
  | { kind: "fields"; title: string; step: WizardStep }
  | { kind: "details"; title: string }
  | { kind: "review"; title: string };

const DEFAULT_INTRO = "Escolha o setor que pode ajudar. Se não tiver certeza, escolha o mais próximo — a equipe encaminha se for preciso.";
// Com mais setores que isto, o passo de setor ganha uma busca.
const SEARCH_FROM = 8;
// Espaço do cabeçalho fixo (casca do site ou cabeçalho do app) + respiro, ao rolar até o topo do formulário.
const HEADER_OFFSET = 88;

// Respostas iniciais: o padrão do Zammad nos campos visíveis (com as regras condicionais já aplicadas).
function initialAnswers(rules: FormRules, sector: SectorForm | undefined): Answers {
  return sector ? resolveForm(rules, sector.groupId, sector.presentation).answers : {};
}

// surface: onde o wizard roda — decide para onde levam "Cancelar" e "Acompanhar este chamado" (função não
// atravessa a fronteira servidor→cliente, por isso só a chave).
// equipmentSlot: o botão de câmera e o contrato do plugin Patrimônio (opcional); null = sem o bloco "Equipamento".
export function TicketWizard({
  data,
  initialGroupId,
  surface = "portal",
  equipmentSlot = null,
}: {
  data: WizardData;
  initialGroupId: number | null;
  surface?: "portal" | "app";
  equipmentSlot?: EquipmentSlot | null;
}) {
  const paths = surface === "app" ? APP_SURFACE : PORTAL_SURFACE;
  const sectors = data.sectors;
  const byId = useMemo(() => new Map(sectors.map((sector) => [sector.groupId, sector])), [sectors]);
  // Pai "aberto" (o que mostra a escolha do assunto) de um setor: ele mesmo, se tiver subdivisões; senão o pai.
  const parentOf = (sector: SectorForm | undefined): number | null =>
    sector && sector.parentId !== null && byId.has(sector.parentId) ? sector.parentId : null;
  const requested = initialGroupId ? byId.get(initialGroupId) : undefined;
  // `?setor=<pai com subdivisões>` (atalho da Home) abre a escolha do assunto; nunca pula direto para as perguntas.
  const requestedIsParent = requested ? hasSubsectors(sectors, requested.groupId) : false;
  const initialSector = requestedIsParent ? undefined : requested;

  const [groupId, setGroupId] = useState<number | null>(initialSector?.groupId ?? null);
  const [parentId, setParentId] = useState<number | null>(requestedIsParent ? (requested?.groupId ?? null) : parentOf(initialSector));
  const [answers, setAnswers] = useState<Answers>(() => initialAnswers(data.rules, initialSector));
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [index, setIndex] = useState(initialSector ? 1 : 0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [created, setCreated] = useState<CreatedTicket | null>(null);
  // Solicitante escolhido pela equipe do setor ("Abrir em nome de outra pessoa"); null = quem abre.
  const [onBehalf, setOnBehalf] = useState<RequesterOption | null>(null);
  // Equipamentos lidos pela etiqueta (plugin Patrimônio), em setor que pede isso.
  const [equipment, setEquipment] = useState<TicketEquipment[]>([]);
  const [pending, startTransition] = useTransition();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const sector = groupId ? byId.get(groupId) : undefined;
  // Subgrupo (ex.: "Eventos::Som e Projeção") usa a cor do setor-pai.
  const rootId = sector ? (sector.parentId !== null && byId.has(sector.parentId) ? sector.parentId : sector.groupId) : 0;
  const accent = accentFor(rootId);
  // Etapas reavaliadas a cada resposta: um campo liberado por outra resposta (ex.: "Ferramenta do portal" quando o
  // sistema é o Portal) aparece na mesma etapa, logo abaixo da pergunta que o liberou.
  // (o React Compiler memoiza o cálculo)
  const sectorSteps = sector ? resolveForm(data.rules, sector.groupId, sector.presentation, answers).steps : [];
  const hasQuestions = sectorSteps.length > 0;
  // Setor com o pai ("Tecnologia > Acesso a sistemas"): a revisão e a etiqueta dizem de onde é.
  const parentSector = sector && sector.parentId !== null ? byId.get(sector.parentId) : undefined;
  const sectorPath = sector ? [parentSector?.label, sector.label].filter(Boolean).join(" > ") : "";
  const guidance = bodyGuidanceFor(sector ? [sector.label, parentSector?.label ?? ""].filter(Boolean) : []);
  // Outra pessoa como solicitante só em setor que quem abre atende; trocou para outro setor, a escolha deixa de valer.
  const canChooseRequester = sector ? data.openForOthersGroupIds.includes(sector.groupId) : false;
  const requesterChoice = canChooseRequester ? onBehalf : null;

  const steps: StepDef[] = [
    { kind: "sector", title: "Com qual setor você precisa falar?" },
    ...sectorSteps.map((step): StepDef => ({ kind: "fields", title: step.title, step })),
    { kind: "details", title: "Agora, conte o que está precisando" },
    { kind: "review", title: "Tudo certo? Confira e envie" },
  ];
  const current = steps[Math.min(index, steps.length - 1)];
  // Fluxo anterior = perguntas do setor que a pessoa respondeu. Sem nenhuma, o Pedido é a primeira etapa depois do
  // setor: não há resumo e as dicas da descrição já vêm abertas (são o único roteiro que a pessoa tem).
  const previousAnswers = answerRows(steps, answers).filter((row) => row.answered);
  const firstQuestionIndex = steps.findIndex((step) => step.kind === "fields");
  const questionSteps = steps.filter((step) => step.kind === "fields");
  const questionNumber = current.kind === "fields" ? questionSteps.indexOf(current) + 1 : 0;
  // Dica (`dica_*`) respondida com Sim nesta etapa: o resto da etapa some e "Continuar" vira "Registrar e encerrar" (o
  // chamado é criado já resolvido, sem Pedido nem Revisão; o servidor confere a mesma regra).
  const stepTip = current.kind === "fields" ? resolvedTip(current.step.fields, answers) : null;
  const stepFields = current.kind === "fields" ? (stepTip ? fieldsUntilTip([current.step], stepTip.name) : current.step.fields) : [];

  // Troca de etapa: a nova etapa costuma ser mais curta que a anterior e o navegador ficaria no fim da página.
  // Depois de pintar a etapa nova, volta ao topo do formulário (descontando o cabeçalho fixo do site) e foca o
  // título sem deixar o foco mexer na rolagem.
  function goTo(next: number) {
    setErrors({});
    setIndex(next);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        headingRef.current?.focus({ preventScroll: true });
        const form = formRef.current;
        if (!form) return;
        const top = form.getBoundingClientRect().top + window.scrollY - HEADER_OFFSET;
        if (Math.abs(window.scrollY - top) > 8) window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
      }),
    );
  }

  // `advance`: a escolha é final (setor sem subdivisões, ou um assunto da subdivisão) → segue direto para a
  // próxima etapa, sem a pessoa ter de descer até "Continuar". Setor com subdivisões só abre a sub-escolha e
  // NÃO conta como escolhido: o chamado vai para um subgrupo (o servidor também recusa o pai).
  function chooseSector(id: number, advance: boolean) {
    if (hasSubsectors(sectors, id)) {
      if (id !== parentId) {
        setParentId(id);
        setGroupId(null);
        setAnswers({});
      }
      setErrors({});
      return;
    }
    if (id !== groupId) {
      setGroupId(id);
      setParentId(parentOf(byId.get(id)));
      setAnswers(initialAnswers(data.rules, byId.get(id)));
      setErrors({});
    }
    if (advance) goTo(1);
  }

  // Grava a resposta e reavalia: resposta de campo que voltou a ficar oculto (ou opção que deixou de valer) sai.
  function setAnswer(name: string, value: Answers[string]) {
    setAnswers((prev) => {
      const next = { ...prev, [name]: value };
      return sector ? resolveForm(data.rules, sector.groupId, sector.presentation, next).answers : next;
    });
    // O erro some assim que o valor passa a valer (não espera o próximo "Continuar").
    const field = sectorSteps.flatMap((step) => step.fields).find((candidate) => candidate.name === name);
    if (field) clearErrorIfValid(name, validateField(field, value));
  }

  function clearErrorIfValid(key: string, problem: string | null) {
    if (problem) return;
    setErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function validateCurrent(): boolean {
    let next: Record<string, string> = {};
    // Com o setor aberto (tem subdivisões) falta o ASSUNTO, não o setor.
    if (current.kind === "sector" && !sector) next = { sector: parentId !== null ? SUBJECT_REQUIRED_MESSAGE : SECTOR_REQUIRED_MESSAGE };
    if (current.kind === "fields") next = validateFields(stepFields, answers);
    if (current.kind === "details") {
      const titleError = validateTitle(title);
      const descriptionError = validateDescription(description);
      const attachmentError = validateAttachments(files, data.limits);
      if (titleError) next.title = titleError;
      if (descriptionError) next.description = descriptionError;
      if (attachmentError) next.attachments = attachmentError;
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  function handleNext(event?: React.FormEvent) {
    event?.preventDefault();
    if (current.kind === "review") return submit();
    if (!validateCurrent()) return;
    if (stepTip) submit();
    else goTo(index + 1);
  }

  function submit() {
    if (!sector) return;
    const formData = new FormData();
    const equipmentIds = equipmentSlot && sector.askEquipment ? equipment.map((item) => item.id) : [];
    formData.set("payload", JSON.stringify({ groupId: sector.groupId, title, description, answers, customerId: requesterChoice?.id ?? null, equipmentIds }));
    files.forEach((file) => formData.append("attachments", file));
    startTransition(async () => {
      const result = await createTicketAction(formData);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setCreated(result.data);
    });
  }

  function restart() {
    setCreated(null);
    setGroupId(null);
    setParentId(null);
    setAnswers({});
    setTitle("");
    setDescription("");
    setFiles([]);
    setOnBehalf(null);
    setEquipment([]);
    setErrors({});
    setIndex(0);
  }

  if (created) return <CreatedScreen ticket={created} onRestart={restart} detailHref={paths.detail(created.number)} />;

  if (sectors.length === 0) {
    return (
      <div className="space-y-2 rounded-lg border border-warning-border bg-warning-soft p-8 text-center text-sm text-foreground">
        <p className="font-medium">Nenhum setor está liberado para você ainda.</p>
        <p className="text-foreground/80">Fale com o gestor da sua área para pedir acesso.</p>
      </div>
    );
  }

  const phase = current.kind === "sector" ? 0 : current.kind === "fields" ? 1 : current.kind === "details" ? (hasQuestions ? 2 : 1) : hasQuestions ? 3 : 2;
  const phases = ["Setor", ...(!sector || hasQuestions ? ["Detalhes"] : []), "Pedido", "Revisão"];

  return (
    <form ref={formRef} onSubmit={handleNext} className="space-y-6" noValidate>
      <PhaseBar phases={phases} current={phase} />

      <section className={cn("space-y-6 rounded-lg border border-t-4 bg-card p-6 shadow-sm sm:p-8", sector ? accent.top : "border-t-primary")}>
        {sector && current.kind !== "sector" && <SectorTag label={sectorPath} sector={sector} accent={accent} />}

        <div className="space-y-1.5">
          {current.kind === "fields" && (
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Detalhes · pergunta {questionNumber} de {questionSteps.length}
              {current.step.optional && <span className="ms-2 rounded-full bg-warning-soft px-2 py-0.5 text-warning normal-case">opcional</span>}
            </p>
          )}
          <h2 ref={headingRef} tabIndex={-1} className="text-xl font-semibold tracking-tight text-foreground outline-none sm:text-2xl">
            {current.title}
          </h2>
        </div>

        {current.kind === "sector" && (
          <SectorStep
            intro={data.intro ?? DEFAULT_INTRO}
            sectors={sectors}
            selectedId={groupId}
            openParentId={parentId}
            onSelect={chooseSector}
            error={errors.sector}
          />
        )}

        {current.kind === "fields" && (
          <div className="space-y-8">
            {stepFields.map((field) => (
              <FieldInput
                key={field.name}
                field={field}
                optionalTag={!current.step.optional}
                showLabel={showFieldLabel(current.step.title, field.label)}
                value={answers[field.name]}
                error={errors[field.name]}
                onChange={(value) => setAnswer(field.name, value)}
              />
            ))}
            {stepTip && <ResolvedTipNotice />}
          </div>
        )}

        {current.kind === "details" && (
          <DetailsStep
            hint={sector?.bodyHint ?? null}
            guidance={guidance}
            previous={previousAnswers}
            onEditPrevious={() => goTo(firstQuestionIndex)}
            title={title}
            onTitle={(value) => {
              setTitle(value);
              clearErrorIfValid("title", validateTitle(value));
            }}
            description={description}
            onDescription={(value) => {
              setDescription(value);
              clearErrorIfValid("description", validateDescription(value));
            }}
            files={files}
            onFiles={setFiles}
            limits={data.limits}
            errors={errors}
            requester={canChooseRequester ? <RequesterPicker value={onBehalf} onChange={setOnBehalf} /> : null}
            equipment={equipmentSlot && sector?.askEquipment ? <EquipmentPicker slot={equipmentSlot} value={equipment} onChange={setEquipment} /> : null}
          />
        )}

        {current.kind === "review" && sector && (
          <ReviewStep
            sector={sector}
            sectorPath={sectorPath}
            accent={accent}
            answers={answers}
            description={description}
            title={title}
            files={files}
            steps={steps}
            onEdit={goTo}
            onBehalf={requesterChoice}
            equipment={equipmentSlot && sector.askEquipment ? equipment : []}
          />
        )}
      </section>

      <div className="flex items-center justify-between gap-3">
        {index > 0 ? (
          <Button type="button" variant="ghost" onClick={() => goTo(index - 1)} disabled={pending}>
            <ArrowLeft className="size-4" />
            Voltar
          </Button>
        ) : (
          <Button type="button" variant="ghost" asChild>
            <Link href={paths.home}>Cancelar</Link>
          </Button>
        )}
        <Button type="submit" size="lg" disabled={pending} className="min-w-40">
          {current.kind === "review" ? (
            <>
              <Send className="size-4" />
              {pending ? "Enviando…" : "Enviar chamado"}
            </>
          ) : stepTip ? (
            <>
              <CircleCheck className="size-4" />
              {pending ? "Registrando…" : "Registrar e encerrar"}
            </>
          ) : (
            <>
              Continuar
              <ArrowRight className="size-4" />
            </>
          )}
        </Button>
      </div>
    </form>
  );
}

// Fases do fluxo: concluída = verde com visto, atual = cor primária com halo, próxima = neutra.
function PhaseBar({ phases, current }: { phases: string[]; current: number }) {
  return (
    <ol className="flex items-start" aria-label="Etapas do chamado">
      {phases.map((label, position) => {
        const done = position < current;
        const active = position === current;
        return (
          <li key={label} className="flex flex-1 flex-col items-center gap-1.5 last:flex-none" aria-current={active ? "step" : undefined}>
            <div className="flex w-full items-center">
              {position > 0 && <span aria-hidden className={cn("h-0.5 flex-1 rounded-full", position <= current ? "bg-success" : "bg-border")} />}
              <span
                className={cn(
                  "grid size-8 shrink-0 place-items-center rounded-full text-sm font-semibold transition-colors",
                  done && "bg-success text-success-foreground",
                  active && "bg-primary text-primary-foreground ring-4 ring-primary/20",
                  !done && !active && "bg-muted text-muted-foreground",
                )}
              >
                {done ? <Check className="size-4" /> : position + 1}
              </span>
              {position < phases.length - 1 && <span aria-hidden className={cn("h-0.5 flex-1 rounded-full", position < current ? "bg-success" : "bg-border")} />}
            </div>
            <span className={cn("text-xs", active ? "font-semibold text-foreground" : "text-muted-foreground", !active && "hidden sm:block")}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function SectorTag({ label, sector, accent }: { label: string; sector: SectorForm; accent: Accent }) {
  return (
    <span className={cn("inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium text-foreground", accent.soft, accent.border)}>
      {sectorIcon(sector.label, "size-3.5")}
      {label}
    </span>
  );
}

function SectorStep({
  intro,
  sectors,
  selectedId,
  openParentId,
  onSelect,
  error,
}: {
  intro: string;
  sectors: SectorForm[];
  selectedId: number | null;
  /** Setor com subdivisões aberto (mostra "Qual é o assunto…"); null = nenhum. */
  openParentId: number | null;
  onSelect: (id: number, advance: boolean) => void;
  error?: string;
}) {
  const [search, setSearch] = useState("");
  const subRef = useRef<HTMLDivElement>(null);
  const ids = new Set(sectors.map((sector) => sector.groupId));
  const allTopLevel = sectors.filter((sector) => sector.parentId === null || !ids.has(sector.parentId));
  const searchable = allTopLevel.length > SEARCH_FROM;
  // O setor já escolhido (ou pai do escolhido) nunca some da lista ao filtrar.
  const topLevel = searchable && search.trim() ? allTopLevel.filter((sector) => matchesSearch(`${sector.label} ${sector.description ?? ""}`, search)) : allTopLevel;
  const childrenOf = (id: number) => sectors.filter((sector) => sector.parentId === id);
  // Cartão marcado na grade: o pai aberto (com subdivisões) ou o setor escolhido (sem subdivisões).
  const activeTopId = openParentId ?? selectedId;

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">{intro}</p>
      {searchable && (
        <div className="space-y-1.5">
          <label htmlFor="sector-search" className="sr-only">
            Buscar setor
          </label>
          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="sector-search"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.preventDefault();
              }}
              placeholder="Buscar setor pelo nome…"
              autoComplete="off"
              className="h-11 ps-9"
            />
          </div>
          {search.trim() && topLevel.length === 0 && (
            <p role="status" className="text-sm text-muted-foreground">
              Nenhum setor encontrado para “{search.trim()}”. Tente outra palavra.
            </p>
          )}
        </div>
      )}
      <div className="grid gap-3">
        {topLevel.map((sector) => {
          const active = activeTopId === sector.groupId;
          const subOptions = childrenOf(sector.groupId);
          const hasChildren = subOptions.length > 0;
          // O assunto aparece DENTRO do card do setor aberto (não depois de toda a lista de setores).
          const expanded = hasChildren && openParentId === sector.groupId;
          const accent = accentFor(sector.groupId);
          return (
            <div
              key={sector.groupId}
              ref={expanded ? subRef : undefined}
              className={cn(
                "scroll-mt-24 rounded-lg border bg-background transition-all",
                active ? cn("ring-2", accent.border, accent.ring, accent.soft) : "hover:border-foreground/30",
              )}
            >
              <button
                type="button"
                onClick={() => {
                  onSelect(sector.groupId, !hasChildren);
                  // Com subdivisões, o card se abre com a pergunta "qual assunto": rola até ele.
                  if (hasChildren) requestAnimationFrame(() => subRef.current?.scrollIntoView({ block: "center", behavior: "smooth" }));
                }}
                aria-pressed={active}
                aria-expanded={hasChildren ? expanded : undefined}
                className="group flex w-full items-center gap-4 rounded-lg p-4 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <span className={cn("grid size-11 shrink-0 place-items-center rounded-md text-foreground", accent.soft)}>
                  {sectorIcon(sector.label, "size-5")}
                </span>
                <span className="min-w-0 flex-1 space-y-0.5">
                  <span className="block font-medium text-foreground">{sector.label}</span>
                  {sector.description && <span className="block text-xs text-muted-foreground">{sector.description}</span>}
                </span>
                {hasChildren ? (
                  <ChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform rtl:rotate-180", expanded && "rotate-90 rtl:rotate-90")} />
                ) : (
                  active && <CircleCheck className="size-5 shrink-0 text-success" />
                )}
              </button>
              {expanded && (
                <div className="space-y-3 border-t px-4 pt-3 pb-4">
                  <p className="text-sm font-medium text-foreground">Qual é o assunto em {sector.label}?</p>
                  <div className="flex flex-wrap gap-2">
                    {subOptions.map((option) => (
                      <OptionChip key={option.groupId} selected={selectedId === option.groupId} onClick={() => onSelect(option.groupId, true)}>
                        {option.label}
                      </OptionChip>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <FieldError message={error} />
    </div>
  );
}

type AnswerRow = { label: string; value: string; stepIndex: number; answered: boolean };

// Respostas das perguntas do setor, na ordem das etapas: campo obrigatório ou respondido (o Pedido mostra só os
// respondidos; a Revisão mostra também o obrigatório, que nunca chega vazio até lá).
function answerRows(steps: StepDef[], answers: Answers): AnswerRow[] {
  return steps.flatMap((def, stepIndex) =>
    def.kind !== "fields"
      ? []
      : def.step.fields
          .filter((field) => field.required || !isEmptyAnswer(answers[field.name]))
          .map((field) => ({
            label: field.label,
            value: displayAnswer(field, answers[field.name]),
            stepIndex,
            answered: !isEmptyAnswer(answers[field.name]),
          })),
  );
}

// Título + descrição + anexos numa tela só: é o "pedido" em si. Hierarquia: o que a pessoa já respondeu (contexto,
// peso mínimo) → título → descrição (o campo maior) → anexos (opcional, o mais leve).
function DetailsStep({
  hint,
  guidance,
  previous,
  onEditPrevious,
  title,
  onTitle,
  description,
  onDescription,
  files,
  onFiles,
  limits,
  errors,
  requester,
  equipment,
}: {
  requester: React.ReactNode;
  /** Bloco "Equipamento" (plugin Patrimônio), ou null. */
  equipment: React.ReactNode;
  hint: string | null;
  guidance: BodyGuidance;
  /** Respostas das etapas anteriores; vazio = não houve perguntas (ou nenhuma foi respondida). */
  previous: AnswerRow[];
  onEditPrevious: () => void;
  title: string;
  onTitle: (value: string) => void;
  description: string;
  onDescription: (value: string) => void;
  files: File[];
  onFiles: (files: File[]) => void;
  limits: WizardData["limits"];
  errors: Record<string, string>;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  // A ajuda configurada no admin vale por cima da ajuda do setor.
  const hints = hint ? hint.split("\n").filter((line) => line.trim().length > 0) : guidance.lines;
  const remaining = Math.max(0, DESCRIPTION_MIN - description.trim().length);
  // Contador só perto do limite (regra de UI: limite aparece quando importa).
  const nearTitleLimit = title.length >= TITLE_MAX - 20;
  const filesFull = files.length >= limits.maxFiles;
  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
  const addFiles = (added: File[]) => {
    if (added.length > 0) onFiles([...files, ...added]);
  };

  return (
    <div className="space-y-8">
      {requester}

      {previous.length > 0 && (
        <section aria-labelledby="previous-answers" className="space-y-2 border-b pb-6">
          <div className="flex items-center justify-between gap-3">
            <h3 id="previous-answers" className="text-sm font-semibold text-foreground">
              Suas respostas
            </h3>
            <Button type="button" variant="ghost" size="sm" onClick={onEditPrevious} className="shrink-0 text-muted-foreground">
              <Pencil className="size-3.5" />
              Alterar
            </Button>
          </div>
          <dl className="grid gap-x-6 text-sm sm:grid-cols-[minmax(0,max-content)_1fr] sm:gap-y-1">
            {previous.map((row) => (
              <Fragment key={`${row.stepIndex}-${row.label}`}>
                <dt className="mt-2 text-muted-foreground first:mt-0 sm:mt-0">{row.label}</dt>
                <dd className="font-medium break-words text-foreground">{row.value}</dd>
              </Fragment>
            ))}
          </dl>
        </section>
      )}

      <div className="space-y-2">
        <label htmlFor="ticket-title" className="block text-base font-semibold text-foreground">
          Título do chamado
        </label>
        <p id="ticket-title-help" className="text-sm text-muted-foreground">
          Em poucas palavras: <strong className="font-semibold text-foreground">o quê</strong> e <strong className="font-semibold text-foreground">onde</strong>.
        </p>
        <Input
          id="ticket-title"
          value={title}
          maxLength={TITLE_MAX}
          onChange={(event) => onTitle(event.target.value)}
          placeholder={`Ex.: ${guidance.example}`}
          aria-describedby="ticket-title-help"
          aria-invalid={Boolean(errors.title)}
          autoComplete="off"
          className="h-12 text-base"
        />
        {nearTitleLimit && (
          <p className="text-end text-xs text-muted-foreground">
            {title.length}/{TITLE_MAX}
          </p>
        )}
        <FieldError message={errors.title} />
      </div>

      <div className="space-y-2">
        <label htmlFor="ticket-description" className="block text-base font-semibold text-foreground">
          Descrição
        </label>
        <p id="ticket-description-help" className="text-sm text-muted-foreground">
          Explique com suas palavras o que aconteceu ou o que você precisa.
        </p>
        {/* Roteiro recolhido: com respostas anteriores a pessoa já deu boa parte do contexto; sem elas, vem aberto. */}
        <details open={previous.length === 0} className="group text-sm">
          <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-sm font-medium text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">
            <Lightbulb className="size-4 text-muted-foreground" />O que ajuda a equipe
            <ChevronRight className="size-4 text-muted-foreground transition-transform group-open:rotate-90 rtl:rotate-180 rtl:group-open:rotate-90" />
          </summary>
          <ul className="mt-2 mb-1 list-disc space-y-1 ps-10 text-muted-foreground">
            {hints.map((line) => (
              <li key={line}>{line.replace(/^[-•*]\s*/, "")}</li>
            ))}
          </ul>
        </details>
        <Textarea
          id="ticket-description"
          rows={8}
          value={description}
          onChange={(event) => onDescription(event.target.value)}
          placeholder="Escreva aqui…"
          aria-describedby="ticket-description-help"
          aria-invalid={Boolean(errors.description)}
          className="min-h-44 text-base"
        />
        {remaining > 0 && description.length > 0 && <p className="text-xs text-muted-foreground">Mais {remaining} caracteres, pelo menos.</p>}
        <FieldError message={errors.description} />
      </div>

      <div className="space-y-2">
        <p id="ticket-attachments" className="text-base font-semibold text-foreground">
          Anexos
          <span className="ms-1.5 text-xs font-normal text-muted-foreground">(opcional)</span>
        </p>
        <p className="text-sm text-muted-foreground">Prints, fotos e documentos ajudam muito.</p>
        <input
          ref={inputRef}
          type="file"
          multiple
          tabIndex={-1}
          aria-hidden
          className="sr-only"
          onChange={(event) => {
            addFiles(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
        />
        <button
          type="button"
          aria-describedby="ticket-attachments"
          onClick={() => inputRef.current?.click()}
          disabled={filesFull}
          onDragOver={(event) => {
            event.preventDefault();
            if (!filesFull) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            if (!filesFull) addFiles(Array.from(event.dataTransfer.files));
          }}
          className={cn(
            "flex w-full items-center gap-3 rounded-lg border border-dashed p-4 *:pointer-events-none text-start transition-colors hover:border-foreground/30 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60",
            dragging && "border-primary bg-muted/60",
          )}
        >
          <Paperclip className="size-5 shrink-0 text-muted-foreground" />
          <span className="min-w-0 space-y-0.5">
            <span className="block text-sm font-medium text-foreground">
              {filesFull ? "Limite de arquivos atingido" : "Anexar foto ou arquivo"}
              {!filesFull && <span className="hidden font-normal text-muted-foreground sm:inline"> ou arraste até aqui</span>}
            </span>
            <span className="block text-xs text-muted-foreground">
              {files.length > 0
                ? `${files.length} de ${limits.maxFiles} arquivos · ${formatBytes(totalBytes)} de ${formatBytes(limits.maxTotalBytes)}`
                : `Até ${limits.maxFiles} arquivos, ${formatBytes(limits.maxTotalBytes)} no total`}
            </span>
          </span>
        </button>
        {files.length > 0 && (
          <ul className="space-y-1">
            {files.map((file, position) => (
              <li key={`${file.name}-${position}`} className="flex items-center justify-between gap-3 rounded-md bg-muted/40 px-3 py-2 text-sm">
                <span className="flex min-w-0 items-center gap-2 text-foreground">
                  <Paperclip className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">{file.name}</span>
                </span>
                <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                  {formatBytes(file.size)}
                  <button
                    type="button"
                    aria-label={`Remover ${file.name}`}
                    className="rounded p-1 hover:bg-muted"
                    onClick={() => onFiles(files.filter((_, other) => other !== position))}
                  >
                    <X className="size-3.5" />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
        <FieldError message={errors.attachments} />
      </div>

      {equipment}
    </div>
  );
}

function ReviewStep({
  sector,
  sectorPath,
  accent,
  answers,
  description,
  title,
  files,
  steps,
  onEdit,
  onBehalf,
  equipment,
}: {
  equipment: TicketEquipment[];
  sector: SectorForm;
  sectorPath: string;
  accent: Accent;
  answers: Answers;
  description: string;
  title: string;
  files: File[];
  steps: StepDef[];
  onEdit: (index: number) => void;
  onBehalf: RequesterOption | null;
}) {
  const indexOf = (predicate: (step: StepDef) => boolean) => steps.findIndex(predicate);
  const detailsIndex = indexOf((step) => step.kind === "details");
  const rows: { label: string; value: string; stepIndex: number }[] = [
    ...(onBehalf ? [{ label: "Solicitante", value: onBehalf.email ? `${onBehalf.name} (${onBehalf.email})` : onBehalf.name, stepIndex: detailsIndex }] : []),
    { label: "Setor", value: sectorPath || sector.label, stepIndex: 0 },
    ...answerRows(steps, answers),
    ...equipment.map((item, position) => ({ label: equipment.length === 1 ? "Equipamento" : `Equipamento ${position + 1}`, value: `${item.assetNumber} · ${item.name} · ${item.locationName}`, stepIndex: detailsIndex })),
  ];

  return (
    <div className="space-y-6">
      <div className={cn("space-y-2 rounded-lg border p-4", accent.soft, accent.border)}>
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Seu pedido</p>
        <div className="flex items-start justify-between gap-3">
          <p className="text-lg font-semibold text-foreground">{title.trim()}</p>
          <EditButton onClick={() => onEdit(detailsIndex)} />
        </div>
        <p className="line-clamp-6 text-sm whitespace-pre-line text-foreground/90">{description.trim()}</p>
        {files.length > 0 && (
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <Paperclip className="size-3" />
            {files.map((file) => file.name).join(", ")}
          </p>
        )}
      </div>

      <dl className="divide-y rounded-lg border">
        {rows.map((row) => (
          <div key={row.label} className="flex items-start justify-between gap-4 p-3">
            <div className="min-w-0 space-y-0.5">
              <dt className="text-xs text-muted-foreground">{row.label}</dt>
              <dd className="text-sm break-words text-foreground">{row.value}</dd>
            </div>
            <EditButton onClick={() => onEdit(row.stepIndex)} />
          </div>
        ))}
      </dl>

      <div className="rounded-lg border border-success-border bg-success-soft p-4">
        <p className="mb-3 text-sm font-medium text-foreground">O que acontece depois de enviar</p>
        <ol className="space-y-2.5 text-sm text-foreground/90">
          <li className="flex items-start gap-3">
            <Inbox className="mt-0.5 size-4 shrink-0 text-success" />A equipe de {sector.label} recebe o chamado na hora.
          </li>
          <li className="flex items-start gap-3">
            <MessagesSquare className="mt-0.5 size-4 shrink-0 text-success" />
            {onBehalf
              ? `${onBehalf.name} fica como solicitante: acompanha, conversa com a equipe e decide quando o chamado for concluído.`
              : "Você acompanha e conversa com a equipe aqui mesmo, em “Meus chamados”."}
          </li>
          <li className="flex items-start gap-3">
            <BellRing className="mt-0.5 size-4 shrink-0 text-success" />
            {onBehalf ? `Cada resposta chega no e-mail de ${onBehalf.name}.` : "Cada resposta também chega no seu e-mail."}
          </li>
        </ol>
      </div>
    </div>
  );
}

function EditButton({ onClick }: { onClick: () => void }) {
  return (
    <Button type="button" variant="ghost" size="sm" onClick={onClick} className="shrink-0">
      <Pencil className="size-3.5" />
      Alterar
    </Button>
  );
}

// Dica respondida com Sim: explica o que "Registrar e encerrar" faz e como voltar atrás.
function ResolvedTipNotice() {
  return (
    <div role="status" className="flex gap-3 rounded-md border border-success-border bg-success-soft p-4">
      <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" />
      <div className="space-y-1">
        <p className="text-sm font-medium text-foreground">Que bom que resolveu!</p>
        <p className="text-sm text-foreground/80">
          Ao registrar, a equipe fica sabendo e o chamado é encerrado na hora, sem você precisar escrever mais nada. Se ainda precisar de ajuda, mude a resposta para
          “Não”.
        </p>
      </div>
    </div>
  );
}

function CreatedScreen({ ticket, onRestart, detailHref }: { ticket: CreatedTicket; onRestart: () => void; detailHref: string }) {
  return (
    <div className="space-y-6 rounded-lg border border-t-4 border-success-border border-t-success bg-success-soft p-8 text-center sm:p-12">
      <span className="mx-auto grid size-16 place-items-center rounded-full bg-success text-success-foreground">
        <Check className="size-8" strokeWidth={2.5} />
      </span>
      {ticket.selfResolved ? (
        <div className="space-y-2">
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">Tudo certo, registramos!</h2>
          <p className="mx-auto max-w-md text-sm text-foreground/80">
            O chamado #{ticket.number} ficou registrado como resolvido por você. Obrigado: isso ajuda a equipe a melhorar as orientações.
          </p>
        </div>
      ) : ticket.onBehalfOf ? (
        <div className="space-y-2">
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">Chamado #{ticket.number} aberto em nome de {ticket.onBehalfOf}!</h2>
          <p className="mx-auto max-w-md text-sm text-foreground/80">
            {ticket.onBehalfOf} fica como solicitante e recebe os avisos por e-mail.{" "}
            {ticket.canFollow
              ? "Você acompanha o chamado como equipe do setor."
              : "O chamado está na fila do setor: você passa a vê-lo quando ele for atribuído a você."}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">Chamado #{ticket.number} enviado!</h2>
          <p className="mx-auto max-w-md text-sm text-foreground/80">O setor já recebeu o seu pedido. Quando a equipe responder, avisamos por e-mail e você conversa por aqui.</p>
        </div>
      )}
      <div className="flex flex-wrap justify-center gap-3">
        {ticket.canFollow && (
          <Button size="lg" asChild>
            <Link href={detailHref}>
              <MessagesSquare className="size-4" />
              {ticket.selfResolved ? "Ver o registro" : "Acompanhar este chamado"}
            </Link>
          </Button>
        )}
        <Button size="lg" variant={ticket.canFollow ? "outline" : "default"} onClick={onRestart}>
          Abrir outro chamado
        </Button>
      </div>
    </div>
  );
}
