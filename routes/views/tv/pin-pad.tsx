"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Delete } from "lucide-react";
import { cn } from "@venore/plugin-sdk/ui";
import { PIN_LENGTH } from "../../../shared/tv-pin";

// Conectar a TV: 6 dígitos no teclado da tela ou no controle remoto (números, Apagar e Enter). Ao completar, confere sozinho.
// 5 erros travam a entrada por 1 minuto (o servidor responde com o tempo que falta).
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

export function PinPad({ brand }: { brand: { name: string; logoUrl: string | null } }) {
  const [digits, setDigits] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);

  const submit = useCallback(async (pin: string) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/colabora/tv/pair", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin }), cache: "no-store" });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (response.ok) {
        window.location.reload();
        return;
      }
      setError(body?.error ?? "Não foi possível conectar agora.");
      setDigits("");
    } catch {
      setError("Sem conexão. Tente de novo.");
      setDigits("");
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }, []);

  const press = useCallback(
    (digit: string) => {
      if (sending.current) return;
      setError(null);
      setDigits((current) => {
        if (current.length >= PIN_LENGTH) return current;
        const next = current + digit;
        if (next.length === PIN_LENGTH) void submit(next);
        return next;
      });
    },
    [submit],
  );

  const erase = useCallback(() => {
    if (!sending.current) setDigits((current) => current.slice(0, -1));
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (/^\d$/.test(event.key)) press(event.key);
      else if (event.key === "Backspace") erase();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press, erase]);

  const keyClass = "grid place-items-center bg-card text-foreground outline-none transition-colors hover:bg-muted focus-visible:bg-primary/15 disabled:opacity-50";
  return (
    <div className="grid h-full" style={{ gridTemplateColumns: "1fr 1fr" }}>
      <div className="flex flex-col justify-between border-e" style={{ padding: "7cqw 6cqw" }}>
        <div className="flex items-center font-semibold text-primary" style={{ gap: "1cqw", fontSize: "1.6cqw" }}>
          {brand.logoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={brand.logoUrl} alt="" className="w-auto object-contain" style={{ height: "3cqw" }} />
          )}
          {brand.name}
        </div>
        <div>
          <h1 className="font-semibold leading-none tracking-tighter text-foreground" style={{ fontSize: "4.6cqw" }}>
            Conectar esta TV
          </h1>
          <p className="text-muted-foreground" style={{ fontSize: "1.7cqw", marginTop: "1.4cqw", maxWidth: "30cqw", lineHeight: 1.4 }}>
            Digite o PIN de 6 dígitos da tela. Quem administra o Colabora o vê em Administração, TVs.
          </p>
        </div>
        <p className="text-muted-foreground/70" style={{ fontSize: "1.3cqw" }}>
          Você também pode usar os números do controle remoto.
        </p>
      </div>
      <div className="flex flex-col items-center justify-center" style={{ gap: "2.4cqw" }}>
        <div className="flex" style={{ gap: "1.2cqw" }} aria-label={`${digits.length} de ${PIN_LENGTH} dígitos`} role="status">
          {Array.from({ length: PIN_LENGTH }, (_, index) => (
            <i
              key={index}
              className={cn("grid place-items-center bg-card font-semibold not-italic text-foreground", index === digits.length && !busy && "ring-primary ring-2")}
              style={{ width: "4.6cqw", height: "6cqw", borderRadius: "1cqw", fontSize: "3cqw" }}
            >
              {digits[index] ? "•" : ""}
            </i>
          ))}
        </div>
        <p className={cn("min-h-[1.4em] text-destructive", !error && "invisible")} style={{ fontSize: "1.4cqw" }} role="alert">
          {error ?? "."}
        </p>
        <div className="grid" style={{ gridTemplateColumns: "repeat(3, 6.4cqw)", gap: ".8cqw" }}>
          {KEYS.map((key) => (
            <button key={key} type="button" disabled={busy} onClick={() => press(key)} className={keyClass} style={{ height: "4.6cqw", borderRadius: "1cqw", fontSize: "2.2cqw" }}>
              {key}
            </button>
          ))}
          <span aria-hidden />
          <button type="button" disabled={busy} onClick={() => press("0")} className={keyClass} style={{ height: "4.6cqw", borderRadius: "1cqw", fontSize: "2.2cqw" }}>
            0
          </button>
          <button type="button" disabled={busy} onClick={erase} aria-label="Apagar" className={keyClass} style={{ height: "4.6cqw", borderRadius: "1cqw" }}>
            <Delete style={{ width: "2cqw", height: "2cqw" }} aria-hidden />
          </button>
        </div>
      </div>
    </div>
  );
}
