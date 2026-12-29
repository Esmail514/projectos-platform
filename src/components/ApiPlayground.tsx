"use client";

import { useState, type FormEvent } from "react";
import { Check, Clock, Copy, Play, Terminal } from "lucide-react";
import { useToast } from "@/components/ToastProvider";
import type { Project } from "@/types";

type Method = "GET" | "POST" | "PATCH" | "DELETE";

interface PlaygroundResult {
  status: number;
  ok: boolean;
  durationMs: number;
  bytes: number;
  body: string;
}

export function ApiPlayground({ project, ar }: { project: Project; ar: boolean }) {
  const { notify } = useToast();
  const tables = project.tables ?? [];
  const presets = [
    { label: "Analytics (overview)", method: "GET" as Method, path: `/api/v1/projects/${project.id}/analytics?section=overview&meta=1&mode=clean&range=all`, body: "" },
    { label: "List Tables", method: "GET" as Method, path: `/api/v1/projects/${project.id}/tables`, body: "" },
    { label: "PostgreSQL SQL", method: "POST" as Method, path: `/api/v1/projects/${project.id}/native-sql`, body: JSON.stringify({ sql: "SELECT current_schema() AS schema, now() AS server_time;" }, null, 2) },
    ...tables.slice(0, 6).map((t) => ({
      label: `Table: ${t.name}`,
      method: "GET" as Method,
      path: `/api/v1/projects/${project.id}/${t.name}?limit=10`,
      body: "",
    })),
  ];

  const [method, setMethod] = useState<Method>("GET");
  const [path, setPath] = useState(presets[0].path);
  const [apiKeyOverride, setApiKeyOverride] = useState("");
  const [body, setBody] = useState("");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<PlaygroundResult | null>(null);
  const [copied, setCopied] = useState(false);

  async function sendRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running) return;
    const cleanPath = path.trim();
    if (!cleanPath.startsWith("/api/v1/")) {
      notify(ar ? "يجب أن يبدأ المسار بـ /api/v1/" : "Path must start with /api/v1/", "error");
      return;
    }
    setRunning(true);
    const started = performance.now();
    try {
      const headers: Record<string, string> = {};
      if (apiKeyOverride.trim()) headers["x-api-key"] = apiKeyOverride.trim();
      const hasBody = method === "POST" || method === "PATCH";
      if (hasBody) headers["Content-Type"] = "application/json";

      const res = await fetch(cleanPath, {
        method,
        headers,
        cache: "no-store",
        ...(hasBody && body.trim() ? { body: body.trim() } : {}),
      });
      const text = await res.text();
      const durationMs = Math.round(performance.now() - started);
      let formatted = text;
      try {
        formatted = JSON.stringify(JSON.parse(text), null, 2);
      } catch {
        // Leave non-JSON response as-is
      }
      setResult({
        status: res.status,
        ok: res.ok,
        durationMs,
        bytes: new TextEncoder().encode(text).length,
        body: formatted.slice(0, 40_000),
      });
    } catch (e) {
      setResult({
        status: 0,
        ok: false,
        durationMs: Math.round(performance.now() - started),
        bytes: 0,
        body: e instanceof Error ? e.message : "Network error",
      });
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-4 rounded-xl border border-cyber-border bg-cyber-dark p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Terminal className="size-4 text-sky-400" aria-hidden="true" />
            {ar ? "مختبر API التفاعلي (API Playground)" : "Interactive API Playground"}
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            {ar
              ? "جرّب أي نقطة نهاية مباشرة وشاهد كود الحالة وزمن الاستجابة والـ JSON فورًا."
              : "Test any endpoint live with your session or API key and inspect status, latency, and JSON."}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {presets.slice(0, 5).map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setMethod(preset.method);
                setPath(preset.path);
                setBody(preset.body);
              }}
              className="rounded-md border border-cyber-border bg-cyber-darker px-2 py-1 font-mono text-[10px] text-slate-300 hover:border-emerald-500/40 hover:text-white"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={sendRequest} className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row" dir="ltr">
          <select
            aria-label="HTTP Method"
            value={method}
            onChange={(e) => setMethod(e.target.value as Method)}
            className="min-h-10 rounded-lg border border-cyber-border bg-cyber-darker px-3 font-mono text-xs font-bold text-emerald-300"
          >
            <option value="GET">GET</option>
            <option value="POST">POST</option>
            <option value="PATCH">PATCH</option>
            <option value="DELETE">DELETE</option>
          </select>
          <input
            type="text"
            aria-label={ar ? "مسار نقطة النهاية" : "Endpoint path"}
            value={path}
            onChange={(e) => setPath(e.target.value)}
            required
            spellCheck={false}
            placeholder="/api/v1/projects/…"
            className="min-h-10 flex-1 rounded-lg border border-cyber-border bg-cyber-darker px-3 font-mono text-xs text-white"
          />
          <button
            type="submit"
            disabled={running}
            className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
          >
            <Play className="size-3.5" aria-hidden="true" />
            {running ? (ar ? "إرسال…" : "Sending…") : ar ? "إرسال الطلب" : "Send"}
          </button>
        </div>

        <input
          type="password"
          aria-label={ar ? "مفتاح API اختياري" : "Optional x-api-key override"}
          value={apiKeyOverride}
          onChange={(e) => setApiKeyOverride(e.target.value)}
          dir={apiKeyOverride ? "ltr" : "auto"}
          autoComplete="off"
          spellCheck={false}
          placeholder={
            ar
              ? "اختياري: ضع x-api-key للتجربة به (اتركه فارغاً لاستخدام جلستك الحالية)"
              : "Optional: x-api-key override (leave empty to authenticate with your current session)"
          }
          className="min-h-9 w-full rounded-lg border border-cyber-border bg-cyber-darker px-3 font-mono text-xs text-slate-200 placeholder:font-sans placeholder:text-slate-500"
        />

        {(method === "POST" || method === "PATCH") && (
          <textarea
            aria-label={ar ? "محتوى الطلب JSON" : "JSON request body"}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={4}
            dir="ltr"
            spellCheck={false}
            placeholder='{"key": "value"}'
            className="w-full rounded-lg border border-cyber-border bg-cyber-darker p-3 font-mono text-xs text-sky-100"
          />
        )}
      </form>

      {result && (
        <div className="space-y-2 rounded-xl border border-cyber-border bg-cyber-darker p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs" dir="ltr">
            <div className="flex items-center gap-2">
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
                  result.ok
                    ? "bg-emerald-500/15 text-emerald-300"
                    : result.status >= 400 && result.status < 500
                      ? "bg-amber-500/15 text-amber-300"
                      : "bg-rose-500/15 text-rose-300"
                }`}
              >
                HTTP {result.status || "ERR"}
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-slate-400">
                <Clock className="size-3" aria-hidden="true" />
                {result.durationMs} ms
              </span>
              <span className="font-mono text-slate-400">
                {result.bytes < 1024 ? `${result.bytes} B` : `${(result.bytes / 1024).toFixed(1)} KB`}
              </span>
            </div>
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(result.body).catch(() => {});
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="inline-flex items-center gap-1 rounded border border-cyber-border bg-cyber-card px-2 py-1 text-[11px] text-slate-200 hover:text-white"
            >
              {copied ? <Check className="size-3 text-emerald-400" aria-hidden="true" /> : <Copy className="size-3" aria-hidden="true" />}
              {copied ? (ar ? "نُسخ" : "Copied") : ar ? "نسخ الرد" : "Copy"}
            </button>
          </div>
          <pre dir="ltr" className="max-h-72 overflow-auto font-mono text-[11px] leading-5 text-slate-200">
            {result.body}
          </pre>
        </div>
      )}
    </div>
  );
}
