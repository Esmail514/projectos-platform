"use client";
import { useCallback, useEffect, useState, type ReactNode, type FormEvent, type InputHTMLAttributes } from "react";
import { ShimmerBlock, ShimmerStatus } from "@/components/Shimmer";
import type { Project } from "@/types";
export type Props = { project: Project; ar: boolean; refresh: () => void };
export type Item<T = Record<string, unknown>> = { id: string; name: string; updatedAt: string; data: T };
export const endpoint = (project: Project, service: string) =>
  "/api/v1/workspaces/" + encodeURIComponent(project.id) + "/" + service;
export function values(e: FormEvent<HTMLFormElement>) {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
}
export function date(value: string | null | undefined) {
  return value ? new Date(value).toLocaleString() : "—";
}
export async function request<T>(
  url: string,
  body?: unknown,
  signal?: AbortSignal,
  method = body === undefined ? "GET" : "POST",
): Promise<T> {
  const file = body instanceof FormData;
  const res = await fetch(url, {
    method,
    signal,
    cache: "no-store",
    headers: file ? {} : { "Content-Type": "application/json" },
    body: file ? body : JSON.stringify(body),
  });
  const out = await res.json().catch(() => null);
  if (!res.ok || !out) throw Error(out?.error ?? String(res.status));
  return out;
}
export function usePanel<T>(url: string, ar: boolean) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const next = await request<T>(url, undefined, signal);
        if (!signal?.aborted) {
          setData(next);
          setError("");
        }
      } catch (e) {
        if (!signal?.aborted) setError(String(e));
      }
    },
    [url],
  );
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);
  async function perform(task: () => Promise<unknown>, reload = true) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await task();
      if (reload) await load();
      setNotice(typeof result === "string" ? result : ar ? "تمت العملية" : "Done");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(false);
    }
  }
  const post = <R,>(body: unknown) => request<R>(url, body);
  const remove = (id: string, extra = "", target = url) => {
    if (confirm(ar ? "تأكيد الحذف؟" : "Confirm removal?"))
      void perform(() => request(target + "?id=" + encodeURIComponent(id) + extra, undefined, undefined, "DELETE"));
  };
  const status = (
    <div aria-live="polite" className="text-sm break-words">
      {error ? (
        <p role="alert" className="text-rose-300 py-2">
          {error}{" "}
          <button className="underline" onClick={() => load()}>
            {ar ? "تحديث" : "Refresh"}
          </button>
        </p>
      ) : busy || data === undefined ? (
        <ShimmerStatus label={ar ? "جارٍ التحميل…" : "Loading…"} className="flex items-center gap-2 py-2">
          <ShimmerBlock className="h-3.5 w-32" />
          <ShimmerBlock className="h-3.5 w-20" />
        </ShimmerStatus>
      ) : notice ? (
        <p className="text-emerald-300 py-2">{notice}</p>
      ) : null}
    </div>
  );
  return { data, load, busy, perform, post, remove, status };
}
export function Block({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="min-w-0 space-y-3">
      <header>
        <h2 className="text-lg font-semibold text-white">{title}</h2>
        {description && <p className="mt-1 text-sm leading-6 text-zinc-400">{description}</p>}
      </header>
      {children}
    </section>
  );
}
export function Field({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label>
      {label}
      <input className="studio-input" {...props} />
    </label>
  );
}
export function PickList({
  label,
  name,
  options,
  value,
}: {
  label: string;
  name: string;
  options: string[];
  value?: string;
}) {
  return (
    <label>
      {label}
      <select name={name} defaultValue={value} className="studio-input">
        {options.map((x) => (
          <option key={x} value={x}>
            {x || "—"}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Output({ value }: { value: unknown }) {
  return (
    <pre
      dir="auto"
      className="rounded-lg border border-zinc-800 bg-zinc-950 text-xs text-zinc-200 p-4 whitespace-pre-wrap max-h-96 overflow-auto [overflow-wrap:anywhere] leading-6"
    >
      {typeof value === "string" ? value : JSON.stringify(value, null, 2)}
    </pre>
  );
}
export function Remove({ onClick, ar }: { onClick: () => void; ar: boolean }) {
  return (
    <button type="button" className="text-rose-300 text-sm min-h-10 px-2 hover:underline" onClick={onClick}>
      {ar ? "حذف" : "Remove"}
    </button>
  );
}
