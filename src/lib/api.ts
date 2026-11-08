import { useCallback, useEffect, useState } from "react";
import type { Envelope } from "../types";

export function useApi<T>(url: string | null, interval = 0) {
  const [state, setState] = useState<{
    url: string | null;
    response: Envelope<T> | null;
    loading: boolean;
    error: string | null;
  }>({ url: null, response: null, loading: Boolean(url), error: null });
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    if (!url) return;
    let current: AbortController | null = null;
    let alive = true;
    async function load() {
      current?.abort();
      current = new AbortController();
      const controller = current;
      const timeout = window.setTimeout(
        () =>
          controller.abort(
            new Error("A fonte demorou para responder. Tente novamente."),
          ),
        45000,
      );
      setState((s) => ({
        url,
        response: s.url === url ? s.response : null,
        loading: true,
        error: null,
      }));
      try {
        const res = await fetch(url!, { signal: controller.signal });
        const body = await res.json();
        if (!res.ok)
          throw new Error(
            body.error?.message || `Falha na consulta (${res.status}).`,
          );
        if (alive && !controller.signal.aborted)
          setState({ url, response: body, loading: false, error: null });
      } catch (e) {
        if (alive && !(e instanceof DOMException && e.name === "AbortError"))
          setState((s) => ({
            ...s,
            url,
            response: s.response
              ? {
                  ...s.response,
                  meta: { ...s.response.meta, stale: true, cached: true },
                }
              : null,
            loading: false,
            error: e instanceof Error ? e.message : "Fonte indisponível.",
          }));
      } finally {
        window.clearTimeout(timeout);
      }
    }
    void load();
    const timer =
      interval > 0
        ? window.setInterval(() => void load(), interval)
        : undefined;
    return () => {
      alive = false;
      current?.abort();
      window.clearInterval(timer);
    };
  }, [url, interval, version]);
  const same = state.url === url;
  return {
    data: same ? (state.response?.data ?? null) : null,
    meta: same ? (state.response?.meta ?? null) : null,
    loading: Boolean(url) && (!same || state.loading),
    error: same ? state.error : null,
    refresh,
  };
}

export function number(value: number | null | undefined, digits = 0) {
  return typeof value === "number" && Number.isFinite(value)
    ? value.toLocaleString("pt-BR", { maximumFractionDigits: digits })
    : "—";
}
export function clock(value: string | null | undefined) {
  return value && Number.isFinite(Date.parse(value))
    ? new Date(value).toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "America/Bahia",
      })
    : "—";
}
export function relativeTime(value: string) {
  const mins = Math.max(
    0,
    Math.floor((Date.now() - new Date(value).getTime()) / 60000),
  );
  if (!Number.isFinite(mins)) return "horário não informado";
  return mins < 1
    ? "agora"
    : mins < 60
      ? `há ${mins} min`
      : mins < 1440
        ? `há ${Math.floor(mins / 60)} h`
        : `há ${Math.floor(mins / 1440)} dias`;
}
export function weatherLabel(code?: number | null) {
  if (typeof code !== "number" || !Number.isFinite(code))
    return "Condição indisponível";
  if (code === 0) return "Céu limpo";
  if (code <= 3) return "Parcialmente nublado";
  if (code <= 48) return "Neblina";
  if (code <= 67) return "Chuva";
  if (code <= 77) return "Neve";
  if (code <= 82) return "Pancadas de chuva";
  if (code <= 86) return "Pancadas de neve";
  return "Tempestade";
}
export function download(
  name: string,
  content: string,
  type = "application/json",
) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
