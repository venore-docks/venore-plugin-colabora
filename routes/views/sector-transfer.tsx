"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRightLeft, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Textarea } from "@venore/plugin-sdk/ui";
import type { AnswerValue, FieldPresentation, FormRules } from "../../contracts/types";
import { validateFields, type Answers } from "../../shared/answers";
import { resolveForm } from "../../shared/form";
import { APP_SURFACE, PORTAL_SURFACE, type SurfaceKey } from "../../shared/routes";
import { TRANSFER_REASON_MAX, validateTransferReason } from "../../shared/sector-transfer";
import { getChildFormAction, transferSectorAction } from "../public/actions";
import { FieldInput } from "../public/field-input";

type Props = {
  ticketId: number;
  currentGroup: string;
  groups: { id: number; label: string }[];
  surfaceKey: SurfaceKey;
};

type FormState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; groupId: number; rules: FormRules; presentation: FieldPresentation };

// "Transferir para outro setor" (shared/sector-transfer.ts): o chamado vai para a fila do setor escolhido, em Novo,
// sem responsável. Os campos do destino são os do "pedir a outro setor" (get-child-form), já preenchidos com o que o
// chamado tem; o servidor remonta e revalida tudo. Recolhido num botão discreto (ação secundária da tela).
export function SectorTransfer({ ticketId, currentGroup, groups, surfaceKey }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [groupId, setGroupId] = useState("");
  const [reason, setReason] = useState("");
  const [form, setForm] = useState<FormState>({ status: "idle" });
  const [answers, setAnswers] = useState<Answers>({});
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const [busy, startTransition] = useTransition();
  const requestRef = useRef(0);
  const paths = surfaceKey === "app" ? APP_SURFACE : PORTAL_SURFACE;

  // Respostas atrasadas de um setor escolhido antes são descartadas pelo contador.
  function loadForm(nextGroupId: string) {
    const request = (requestRef.current += 1);
    setAnswers({});
    setTouched((current) => new Set([...current].filter((key) => !key.startsWith("field:"))));
    if (!nextGroupId) {
      setForm({ status: "idle" });
      return;
    }
    setForm({ status: "loading" });
    getChildFormAction({ parentId: ticketId, mode: "sector", groupId: Number(nextGroupId) })
      .then((result) => {
        if (request !== requestRef.current) return;
        if (!result.ok) {
          setForm({ status: "error", message: result.error });
          return;
        }
        setForm({ status: "ready", groupId: result.data.groupId, rules: result.data.rules, presentation: result.data.presentation });
        setAnswers(result.data.defaults);
      })
      .catch(() => {
        if (request === requestRef.current) setForm({ status: "error", message: "Não foi possível carregar os campos do setor." });
      });
  }

  const fields = useMemo(() => (form.status === "ready" ? resolveForm(form.rules, form.groupId, form.presentation, answers).fields : []), [form, answers]);
  const errors = useMemo(() => {
    const next: Record<string, string> = {};
    if (!groupId) next.group = "Escolha o setor que vai receber.";
    const reasonError = validateTransferReason(reason);
    if (reasonError) next.reason = reasonError;
    for (const [name, message] of Object.entries(validateFields(fields, answers))) next[`field:${name}`] = message;
    return next;
  }, [groupId, reason, fields, answers]);
  const invalid = Object.keys(errors).length > 0;
  const shown = (key: string) => (touched.has(key) ? errors[key] : undefined);
  const touch = (key: string) => setTouched((current) => (current.has(key) ? current : new Set(current).add(key)));

  function reset() {
    requestRef.current += 1;
    setGroupId("");
    setReason("");
    setForm({ status: "idle" });
    setAnswers({});
    setTouched(new Set());
  }

  function setAnswer(name: string, value: AnswerValue | null) {
    setAnswers((current) => {
      const next = { ...current, [name]: value };
      return form.status === "ready" ? resolveForm(form.rules, form.groupId, form.presentation, next).answers : next;
    });
    touch(`field:${name}`);
  }

  function submit() {
    if (form.status !== "ready" || invalid) return;
    startTransition(async () => {
      const payloadAnswers: Record<string, AnswerValue | null> = {};
      for (const field of fields) payloadAnswers[field.name] = answers[field.name] ?? null;
      const result = await transferSectorAction({ ticketId, groupId: Number(groupId), reason, answers: payloadAnswers });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setOpen(false);
      reset();
      if (result.data.canFollow) {
        toast.success(`Chamado transferido para ${result.data.groupLabel}.`);
        startTransition(() => router.refresh());
      } else {
        // Quem transferiu não atende o setor de destino: a tela do chamado daria "não encontrado".
        toast.success(`Chamado transferido para ${result.data.groupLabel}. Ele sai da sua lista.`);
        startTransition(() => router.push(paths.home));
      }
    });
  }

  const blocked = busy || form.status !== "ready" || invalid;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        setOpen(next);
        if (!next) reset();
      }}
    >
      <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(true)} className="-ms-2 text-muted-foreground">
        <ArrowRightLeft className="size-4" />
        Transferir para outro setor
      </Button>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Transferir para outro setor</DialogTitle>
          <DialogDescription>
            Sai de {currentGroup} e entra em Novo na fila do gestor do setor escolhido, sem responsável. O solicitante continua o mesmo.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <label className="block space-y-1.5 text-sm">
            <span className="text-muted-foreground">Setor que vai receber</span>
            <select
              value={groupId}
              disabled={busy}
              onChange={(event) => {
                setGroupId(event.target.value);
                touch("group");
                loadForm(event.target.value);
              }}
              aria-invalid={Boolean(shown("group"))}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
            >
              <option value="" disabled>
                Escolher setor
              </option>
              {groups.map((group) => (
                <option key={group.id} value={String(group.id)}>
                  {group.label}
                </option>
              ))}
            </select>
            {shown("group") && <span className="block text-xs font-medium text-destructive">{shown("group")}</span>}
          </label>

          <label className="block space-y-1.5 text-sm">
            <span className="text-muted-foreground">Por que vai para lá</span>
            <Textarea
              rows={3}
              value={reason}
              maxLength={TRANSFER_REASON_MAX}
              onChange={(event) => setReason(event.target.value)}
              onBlur={() => touch("reason")}
              aria-invalid={Boolean(shown("reason"))}
              placeholder="Ex.: passar cabo pela eletrocalha é com a manutenção."
            />
            <span className="block text-xs text-muted-foreground">Fica como nota interna no chamado, para a equipe.</span>
            {shown("reason") && <span className="block text-xs font-medium text-destructive">{shown("reason")}</span>}
          </label>

          {form.status === "loading" && (
            <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Carregando os campos do setor…
            </p>
          )}

          {form.status === "error" && (
            <div role="alert" className="space-y-2 rounded-md border border-destructive/40 p-3 text-sm">
              <p className="font-medium text-destructive">{form.message}</p>
              <Button type="button" variant="outline" size="sm" onClick={() => loadForm(groupId)}>
                Tentar de novo
              </Button>
            </div>
          )}

          {form.status === "ready" && fields.length > 0 && (
            <fieldset className="space-y-4 border-t pt-4 text-sm">
              <legend className="sr-only">Informações do setor</legend>
              <p className="text-muted-foreground">O que o setor precisa saber. Os campos que este chamado já tinha vêm preenchidos.</p>
              {fields.map((field) => (
                <FieldInput
                  key={field.name}
                  field={field}
                  showLabel
                  value={answers[field.name]}
                  error={shown(`field:${field.name}`)}
                  onChange={(value) => setAnswer(field.name, value)}
                />
              ))}
            </fieldset>
          )}
        </div>

        <DialogFooter className="gap-2">
          {form.status === "ready" && invalid && !busy && (
            <button
              type="button"
              onClick={() => setTouched(new Set(Object.keys(errors)))}
              className="me-auto self-center rounded-sm text-xs text-muted-foreground underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              Ver o que falta preencher
            </button>
          )}
          <Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>
            Cancelar
          </Button>
          <Button disabled={blocked} onClick={submit}>
            {busy ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Transferindo…
              </>
            ) : (
              "Transferir"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
