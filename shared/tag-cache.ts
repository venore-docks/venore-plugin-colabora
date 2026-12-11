// Tags por chamado, em memória. Puro (o relógio é injetável): testado em tag-cache.test.ts.
//
// A leitura de tags custa UMA chamada ao Zammad por chamado, e a lista as relê a cada tela. O que torna seguro guardar
// por bastante tempo: o Zammad muda o `updated_at` do chamado quando uma tag entra ou sai (conferido na FEM em
// 2026-12-11, `tags/add` e `tags/remove`). Então a tag guardada vale enquanto o `updated_at` for o mesmo; mudou, lê de
// novo. O prazo (`ttlMs`) só cobre o que não mexe no chamado, como renomear uma tag na administração do Zammad.
//
//   - uma entrada por chamado (a nova substitui a antiga: o cache não cresce com cada alteração);
//   - chamado sem `updated_at` não tem como saber se mudou: vale só o prazo curto;
//   - leitura que falhou é guardada vazia pelo prazo curto (não martela o Zammad, e não esconde as tags por horas).
export type TagCacheOptions = { ttlMs: number; shortTtlMs: number; maxEntries?: number; now?: () => number };

type Entry = { stamp: string; expiresAt: number; tags: string[] };
type Stamped = { id: number; updated_at?: string | null };

export class TagCache {
  private readonly store = new Map<number, Entry>();

  constructor(private readonly options: TagCacheOptions) {}

  private clock(): number {
    return (this.options.now ?? Date.now)();
  }

  get(ticket: Stamped): string[] | null {
    const entry = this.store.get(ticket.id);
    if (!entry || entry.stamp !== (ticket.updated_at ?? "") || this.clock() >= entry.expiresAt) return null;
    return entry.tags;
  }

  set(ticket: Stamped, tags: string[] | null): void {
    const stamp = ticket.updated_at ?? "";
    const ttl = tags && stamp ? this.options.ttlMs : this.options.shortTtlMs;
    this.store.delete(ticket.id);
    // Cheio: sai o mais antigo (o Map guarda a ordem de entrada).
    if (this.store.size >= (this.options.maxEntries ?? 5000)) {
      const oldest = this.store.keys().next();
      if (!oldest.done) this.store.delete(oldest.value);
    }
    this.store.set(ticket.id, { stamp, expiresAt: this.clock() + ttl, tags: tags ?? [] });
  }

  clear(): void {
    this.store.clear();
  }
}
