"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button, Card, CardContent, CardHeader, CardTitle, Input } from "@venore/plugin-sdk/ui";
import type { TvGroupOption, TvScreenView, TvScreensOverview } from "../../../features/manage-tv-screens/types";
import { elapsedSince } from "../../../shared/format";
import { formatPin } from "../../../shared/tv-pin";
import { createTvScreenAction, deleteTvScreenAction, disconnectTvDevicesAction, renewTvPinAction, updateTvScreenAction } from "../actions";

const TV_PATH = "/ext/colabora/app/tv";

function TvLink() {
  const url = typeof window === "undefined" ? TV_PATH : `${window.location.origin}${TV_PATH}`;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{url}</code>
      <Button type="button" variant="outline" size="sm" onClick={() => void navigator.clipboard.writeText(url).then(() => toast.success("Link copiado."))}>
        Copiar link
      </Button>
    </span>
  );
}

type ShownPin = { screenId: string; name: string; pin: string };

function SectorChecklist({ options, value, onChange, extra }: { options: TvGroupOption[]; value: number[]; onChange: (next: number[]) => void; extra?: number[] }) {
  const known = new Set(options.map((option) => option.id));
  const hidden = (extra ?? value).filter((id) => !known.has(id));
  return (
    <fieldset className="space-y-1 text-sm">
      <legend className="font-medium text-foreground">Setores mostrados</legend>
      <ul className="grid max-h-60 gap-1 overflow-y-auto rounded-md border p-2 sm:grid-cols-2">
        {options.map((option) => (
          <li key={option.id}>
            <label className="flex min-h-11 items-center gap-2 rounded px-2 hover:bg-muted">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={value.includes(option.id)}
                onChange={(event) => onChange(event.target.checked ? [...new Set([...value, option.id])] : value.filter((id) => id !== option.id))}
              />
              <span className="min-w-0 truncate">{option.name}</span>
            </label>
          </li>
        ))}
      </ul>
      {hidden.length > 0 && <p className="text-xs text-muted-foreground">Também mostra (fora da sua lista): setor #{hidden.join(", #")}.</p>}
    </fieldset>
  );
}

function PinNotice({ shown, onDone }: { shown: ShownPin; onDone: () => void }) {
  return (
    <Card role="status" className="border-primary/40">
      <CardContent className="space-y-3 pt-6">
        <p className="text-sm text-muted-foreground">
          PIN da tela <strong className="text-foreground">{shown.name}</strong>. Anote agora: ele não aparece de novo (só dá para renovar).
        </p>
        <p className="text-4xl font-semibold tracking-widest text-foreground tabular-nums">{formatPin(shown.pin)}</p>
        <p className="text-xs text-muted-foreground">Repasse o link e o PIN a quem vai usar a tela (o administrador do setor):</p>
        <TvLink />
        <Button type="button" variant="outline" onClick={onDone}>
          Já anotei
        </Button>
      </CardContent>
    </Card>
  );
}

function ScreenRow({ screen, options, onPin }: { screen: TvScreenView; options: TvGroupOption[]; onPin: (shown: ShownPin) => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(screen.name);
  const [groupIds, setGroupIds] = useState(screen.groupIds);
  const names = new Map(options.map((option) => [option.id, option.name]));

  function run(action: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        toast.error(result.error ?? "Não foi possível concluir.");
        return;
      }
      toast.success(done);
      startTransition(() => router.refresh());
    });
  }

  function save() {
    run(async () => {
      const result = await updateTvScreenAction(screen.id, name, groupIds);
      if (result.ok) setEditing(false);
      return result.ok ? { ok: true } : { ok: false, error: result.error };
    }, "Tela salva.");
  }

  function renew() {
    if (!window.confirm(`Renovar o PIN de “${screen.name}”? Os aparelhos conectados saem e precisam do PIN novo.`)) return;
    startTransition(async () => {
      const result = await renewTvPinAction(screen.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      onPin({ screenId: screen.id, name: screen.name, pin: result.data.pin });
      startTransition(() => router.refresh());
    });
  }

  return (
    <li className="space-y-3 rounded-lg bg-muted/40 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="font-medium text-foreground">{screen.name}</p>
          <p className="text-sm text-muted-foreground">{screen.groupIds.map((id) => names.get(id) ?? `Setor #${id}`).join(" · ")}</p>
          {screen.uncovered.length > 0 && (
            <p className="text-xs text-warning">
              Sem gestor ativo no Zammad, a TV não mostra os chamados de: {screen.uncovered.map((id) => names.get(id) ?? `setor #${id}`).join(", ")}.
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            {screen.devices === 0 ? "Nenhum aparelho conectado" : `${screen.devices} ${screen.devices === 1 ? "aparelho conectado" : "aparelhos conectados"}`}
            {screen.lastSeenAt ? ` · visto ${elapsedSince(screen.lastSeenAt)}` : ""} · criada por {screen.ownerEmail || "administrador"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={() => setEditing((value) => !value)}>
            {editing ? "Cancelar" : "Editar"}
          </Button>
          <Button type="button" variant="outline" disabled={pending} onClick={renew}>
            Renovar PIN
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={pending || screen.devices === 0}
            onClick={() => run(() => disconnectTvDevicesAction(screen.id), "Aparelhos desconectados.")}
          >
            Desconectar aparelhos
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="text-destructive"
            disabled={pending}
            onClick={() => window.confirm(`Apagar a tela “${screen.name}”? As TVs conectadas saem na próxima atualização.`) && run(() => deleteTvScreenAction(screen.id), "Tela apagada.")}
          >
            Apagar
          </Button>
        </div>
      </div>
      {editing && (
        <div className="space-y-3">
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium text-foreground">Nome</span>
            <Input value={name} maxLength={80} onChange={(event) => setName(event.target.value)} className="sm:max-w-sm" />
          </label>
          <SectorChecklist options={options} value={groupIds} onChange={setGroupIds} extra={screen.groupIds} />
          <Button type="button" disabled={pending} onClick={save}>
            Salvar
          </Button>
        </div>
      )}
    </li>
  );
}

export function TvScreensManager({ overview }: { overview: TvScreensOverview }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [groupIds, setGroupIds] = useState<number[]>([]);
  const [shown, setShown] = useState<ShownPin | null>(null);

  function create(event: React.FormEvent) {
    event.preventDefault();
    startTransition(async () => {
      const result = await createTvScreenAction(name, groupIds);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setShown({ screenId: result.data.id, name: name.trim(), pin: result.data.pin });
      setName("");
      setGroupIds([]);
      startTransition(() => router.refresh());
    });
  }

  return (
    <div className="space-y-4">
      {shown && <PinNotice shown={shown} onDone={() => setShown(null)} />}

      {overview.screens.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma tela criada ainda.</p>
      ) : (
        <ul className="space-y-3">
          {overview.screens.map((screen) => (
            <ScreenRow key={screen.id} screen={screen} options={overview.groupOptions} onPin={setShown} />
          ))}
        </ul>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Nova tela</CardTitle>
        </CardHeader>
        <CardContent>
          {overview.blocked ? (
            <p className="text-sm text-muted-foreground">{overview.blocked}</p>
          ) : (
            <form onSubmit={create} className="space-y-4">
              <label className="block space-y-1.5 text-sm">
                <span className="font-medium text-foreground">Nome</span>
                <Input value={name} maxLength={80} placeholder="Sala dos professores" onChange={(event) => setName(event.target.value)} className="sm:max-w-sm" />
              </label>
              <SectorChecklist options={overview.groupOptions} value={groupIds} onChange={setGroupIds} />
              <p className="text-xs text-muted-foreground">A TV lê os chamados em nome de gestores dos setores escolhidos, no Zammad. Depois de criar, repasse o link e o PIN ao administrador do setor.</p>
              <Button type="submit" disabled={pending || !name.trim() || groupIds.length === 0}>
                Criar tela e gerar PIN
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
