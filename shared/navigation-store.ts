// Contador de navegações em andamento no Colabora (v1.18.2). Puro e sem dependências (roda no navegador; testado em
// navigation-store.test.ts). Quem usa: routes/public/link-pending.tsx (conta) e navigation-progress.tsx (mostra e trava).

let pending = 0;
let lockedSince = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

// Começa uma navegação; devolve quem a encerra (chamar duas vezes não desconta de novo).
export function beginNavigation(now = Date.now()): () => void {
  if (pending === 0) lockedSince = now;
  pending += 1;
  emit();
  let done = false;
  return () => {
    if (done) return;
    done = true;
    pending = Math.max(0, pending - 1);
    emit();
  };
}

export function isNavigating(): boolean {
  return pending > 0;
}

// Desde quando há navegação em andamento (para a trava soltar sozinha depois de um tempo).
export function navigatingSince(): number {
  return lockedSince;
}

export function subscribeNavigation(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
