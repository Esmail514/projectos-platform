"use client";

import { Check, Copy, ExternalLink } from "lucide-react";
import { useEffect, useState } from "react";
import { Modal } from "@/components/Modal";
import { ShimmerBlock, ShimmerLines, ShimmerStatus } from "@/components/Shimmer";
import { Language, translations } from "@/lib/i18n";

interface OpenAPISpec {
  openapi: string;
  paths: Record<string, Partial<Record<"get" | "post" | "patch" | "delete", { summary?: string }>>>;
}

const copy = {
  ar: {
    close: "إغلاق التوثيق",
    description: "مسارات REST المتاحة للجداول في مشاريعك.",
    permissions: "تتطلب الطلبات المصادقة. تتطلب إضافة السجلات وحذفها الصلاحية المقابلة لكل إجراء.",
    raw: "فتح ملف OpenAPI بصيغة JSON",
    retry: "إعادة المحاولة",
    loading: "جارٍ تحميل التوثيق…",
    error: "تعذّر تحميل توثيق API.",
    empty: "أنشئ جدولًا في أحد المشاريع لتظهر مساراته هنا.",
    copyPath: "نسخ المسار",
    clipboardError: "تعذّر النسخ. يمكنك تحديد المسار ونسخه يدويًا.",
    get: "قراءة السجلات",
    post: "إضافة سجل",
    patch: "تعديل سجل",
    delete: "حذف سجل بمعرّفه",
  },
  en: {
    close: "Close documentation",
    description: "Available REST endpoints for your project tables.",
    permissions: "Authenticate each request. Creating and deleting records require their respective permissions.",
    raw: "Open OpenAPI JSON",
    retry: "Retry",
    loading: "Loading API documentation…",
    error: "Could not load API documentation.",
    empty: "Create a table in a project to see its endpoints here.",
    copyPath: "Copy path",
    clipboardError: "Could not copy the path. Select the path to copy it manually.",
    get: "List records",
    post: "Create a record",
    patch: "Update a record",
    delete: "Delete a record by ID",
  },
};

const methods = [
  { key: "get", color: "bg-sky-500/15 text-sky-300" },
  { key: "post", color: "bg-emerald-500/15 text-emerald-300" },
  { key: "patch", color: "bg-amber-500/15 text-amber-200" },
  { key: "delete", color: "bg-rose-500/15 text-rose-300" },
] as const;

interface Props {
  lang: Language;
  isOpen: boolean;
  onClose: () => void;
  projectId?: string;
}

export function APIDocumentationModal({ lang, isOpen, onClose, projectId }: Props) {
  if (!isOpen) return null;

  return (
    <Modal
      title={translations[lang].apiDocs}
      description={copy[lang].description}
      onClose={onClose}
      closeLabel={copy[lang].close}
      className="max-w-3xl"
    >
      <DocumentationContent key={projectId} lang={lang} projectId={projectId} />
    </Modal>
  );
}

export function DocumentationContent({ lang, projectId }: { lang: Language; projectId?: string }) {
  const t = translations[lang];
  const labels = copy[lang];
  const url = projectId ? `/api/v1/docs?projectId=${encodeURIComponent(projectId)}` : "/api/v1/docs";
  const [spec, setSpec] = useState<OpenAPISpec | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [retry, setRetry] = useState(0);
  const [clipboard, setClipboard] = useState<{ path: string; ok: boolean } | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function loadDocumentation() {
      try {
        const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
        if (controller.signal.aborted) return;
        if (!response.ok) {
          setErrorStatus(response.status);
          return;
        }

        const result: OpenAPISpec = await response.json();
        if (controller.signal.aborted) return;
        if (!result.openapi || !result.paths) {
          setErrorStatus(response.status);
          return;
        }

        setSpec(result);
      } catch {
        if (!controller.signal.aborted) setErrorStatus(0);
      }
    }

    void loadDocumentation();
    return () => controller.abort();
  }, [retry, url]);

  async function copyPath(path: string) {
    try {
      await navigator.clipboard.writeText(path);
      setClipboard({ path, ok: true });
    } catch {
      setClipboard({ path, ok: false });
    }
  }

  if (errorStatus !== null) {
    return (
      <div className="space-y-3">
        <p role="alert" className="text-sm text-rose-300">
          {errorStatus === 401 ? t.loginRequired : errorStatus === 403 ? t.permissionDenied : labels.error}
        </p>
        <button
          type="button"
          onClick={() => {
            setErrorStatus(null);
            setRetry((attempt) => attempt + 1);
          }}
          className="min-h-11 rounded-lg border border-cyber-border px-3 text-sm font-medium text-slate-200 hover:border-cyber-glow hover:text-white"
        >
          {labels.retry}
        </button>
      </div>
    );
  }

  if (!spec)
    return (
      <ShimmerStatus label={labels.loading} className="space-y-4 py-2">
        <ShimmerBlock className="h-10 w-full rounded-lg" />
        <ShimmerLines count={4} label={labels.loading} />
        <ShimmerBlock className="h-24 w-full rounded-lg" />
      </ShimmerStatus>
    );

  const paths = Object.entries(spec.paths);
  return (
    <div className="space-y-4">
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-cyber-border px-3 text-sm font-medium text-cyber-glow hover:border-cyber-glow"
      >
        {labels.raw}
        <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
      </a>
      <p className="text-sm text-slate-400">{labels.permissions}</p>

      {paths.length === 0 ? (
        <p className="rounded-xl border border-cyber-border bg-cyber-card/60 p-4 text-sm text-slate-300">
          {labels.empty}
        </p>
      ) : (
        <ul className="space-y-3">
          {paths.map(([path, operations]) => {
            const copied = clipboard?.path === path && clipboard.ok;
            return (
              <li key={path} className="space-y-3 rounded-xl border border-cyber-border bg-cyber-card/60 p-3 sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <code
                    dir="ltr"
                    translate="no"
                    className="min-w-0 text-xs font-semibold text-white [overflow-wrap:anywhere] sm:text-sm"
                  >
                    {path}
                  </code>
                  <button
                    type="button"
                    onClick={() => void copyPath(path)}
                    className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-cyber-border px-3 text-sm text-slate-200 hover:border-cyber-glow hover:text-white"
                  >
                    {copied ? (
                      <Check className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                    ) : (
                      <Copy className="h-4 w-4" aria-hidden="true" />
                    )}
                    {copied ? t.copied : labels.copyPath}
                  </button>
                </div>
                <ul className="flex flex-wrap gap-2">
                  {methods
                    .filter(({ key }) => operations[key])
                    .map(({ key, color }) => (
                      <li
                        key={key}
                        className="flex flex-wrap items-center gap-2 rounded-lg bg-cyber-dark px-2.5 py-2 text-xs text-slate-300"
                      >
                        <code
                          dir="ltr"
                          translate="no"
                          className={"rounded px-1.5 py-0.5 font-semibold uppercase " + color}
                        >
                          {key}
                        </code>
                        {labels[key]}
                      </li>
                    ))}
                </ul>
                {clipboard?.path === path && !clipboard.ok && (
                  <p role="alert" className="text-sm text-rose-300">
                    {labels.clipboardError}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <span role="status" className="sr-only">
        {clipboard?.ok ? t.copied : ""}
      </span>
    </div>
  );
}
