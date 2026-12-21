"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Check, Copy, Eye, EyeOff, KeyRound, Plus, RotateCw, Trash2 } from "lucide-react";
import { ShimmerBlock, ShimmerStatus } from "@/components/Shimmer";
import { type Language } from "@/lib/i18n";
import type { Project, ProjectApiKeyItem } from "@/types";

interface Props {
  lang: Language;
  project: Project;
  canManage: boolean;
}

const copy = {
  ar: {
    title: "مفاتيح واجهة البرمجة (API Keys)",
    subtitle: "استخدم المفتاح العام للقراءة من العميل، والمفتاح السري للعمليات الكاملة من الخادم فقط.",
    loading: "جارٍ تحميل مفاتيح المشروع…",
    loadError: "تعذّر تحميل مفاتيح المشروع.",
    retry: "إعادة المحاولة",
    generatePair: "توليد API Key و Secret API Key",
    generating: "جارٍ التوليد…",
    noKeys: "لم يتم توليد مفاتيح API لهذا المشروع بعد.",
    publishableTitle: "المفتاح العام (API Key / Publishable)",
    publishableDesc: "يقرأ الجداول التي أتحتها صراحةً للمفتاح العام. راجع الأعمدة قبل الإتاحة.",
    secretTitle: "المفتاح السري (Secret API Key)",
    secretDesc: "صلاحية كاملة على هذا المشروع (إضافة وحذف السجلات، إنشاء الجداول، وتنفيذ SQL). لا تشاركه في المتصفح.",
    copy: "نسخ",
    copied: "تم النسخ",
    reveal: "إظهار",
    hide: "إخفاء",
    rotate: "تدوير المفتاح",
    confirmRotate: "سيتم إبطال المفتاح الحالي فوراً وتوليد مفتاح جديد. هل تريد المتابعة؟",
    confirmRevoke: "هل تريد إلغاء هذا المفتاح وحذفه نهائياً؟",
    createTitle: "إنشاء مفتاح إضافي",
    keyName: "اسم المفتاح",
    keyNamePlaceholder: "مثال: تطبيق الموبايل أو خادم الإنتاج",
    keyType: "نوع المفتاح",
    publishableOption: "مفتاح عام (Publishable · قراءة)",
    secretOption: "مفتاح سري (Secret · صلاحية كاملة)",
    createBtn: "إضافة مفتاح",
    allKeys: "جميع المفاتيح النشطة",
    revoke: "إلغاء",
    lastUsed: "آخر استخدام",
    neverUsed: "لم يُستخدم بعد",
    usageTitle: "أمثلة الاستخدام",
    actionError: "تعذّر تنفيذ العملية على المفتاح.",
  },
  en: {
    title: "Project API Keys",
    subtitle:
      "Use the Publishable API Key for client read access and the Secret API Key for full server-side project operations.",
    loading: "Loading project API keys…",
    loadError: "Could not load project API keys.",
    retry: "Retry",
    generatePair: "Generate API Key & Secret API Key",
    generating: "Generating…",
    noKeys: "No API keys have been generated for this project yet.",
    publishableTitle: "Publishable API Key",
    publishableDesc: "Reads only the tables explicitly enabled for public access. Review columns before publishing.",
    secretTitle: "Secret API Key",
    secretDesc: "Full project access (insert/delete records, manage schemas, execute SQL). Keep strictly server-side.",
    copy: "Copy",
    copied: "Copied",
    reveal: "Show",
    hide: "Hide",
    rotate: "Rotate",
    confirmRotate: "Rotating immediately invalidates the current key. Continue?",
    confirmRevoke: "Revoke and permanently delete this API key?",
    createTitle: "Create additional key",
    keyName: "Key name",
    keyNamePlaceholder: "e.g. Mobile Client or Backend Worker",
    keyType: "Key type",
    publishableOption: "Publishable (Read-only)",
    secretOption: "Secret (Full project access)",
    createBtn: "Create key",
    allKeys: "All active keys",
    revoke: "Revoke",
    lastUsed: "Last used",
    neverUsed: "Never used",
    usageTitle: "Quick usage",
    actionError: "Could not update the API key.",
  },
};

export function ProjectApiKeysPanel({ lang, project, canManage }: Props) {
  const labels = copy[lang];
  const ar = lang === "ar";
  const [keys, setKeys] = useState<ProjectApiKeyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revealedKeys, setRevealedKeys] = useState<Record<string, string>>({});
  const [hiddenKeys, setHiddenKeys] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [newKeyName, setNewKeyName] = useState("");
  const [newKeyType, setNewKeyType] = useState<"publishable" | "secret">("publishable");
  const endpoint = `/api/v1/projects/${encodeURIComponent(project.id)}/api-keys`;
  const button =
    "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-cyber-border px-3 text-xs font-medium text-slate-200 hover:bg-cyber-card disabled:opacity-50";

  const loadKeys = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setLoadError(false);
      try {
        const response = await fetch(endpoint, { signal, cache: "no-store" });
        if (!response.ok) throw new Error("Failed");
        const data = await response.json();
        if (!signal?.aborted) setKeys(data.keys ?? []);
      } catch {
        if (!signal?.aborted) setLoadError(true);
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [endpoint],
  );

  useEffect(() => {
    setRevealedKeys({});
    setHiddenKeys({});
    const controller = new AbortController();
    void loadKeys(controller.signal);
    return () => controller.abort();
  }, [loadKeys]);

  const copyValue = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId((current) => (current === id ? null : current)), 2000);
    } catch {
      setError(ar ? "تعذّر النسخ. حدد المفتاح وانسخه يدوياً." : "Could not copy. Select the key and copy it manually.");
    }
  };

  const revealKey = async (key: ProjectApiKeyItem) => {
    if (!canManage || busy) return;
    if (revealedKeys[key.id]) {
      setRevealedKeys((previous) => {
        const next = { ...previous };
        delete next[key.id];
        return next;
      });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reveal", keyId: key.id }),
        cache: "no-store",
      });
      const data = await response.json();
      if (response.status === 409) {
        setError(
          ar
            ? "هذا المفتاح قديم وحُفظت بصمته فقط. دوّره لتفعيل إظهاره لاحقًا، ثم حدّث التطبيقات التي تستخدمه."
            : "This legacy key has only a stored hash. Rotate it to enable future reveals, then update its applications.",
        );
        return;
      }
      if (!response.ok) throw new Error("Failed");
      setRevealedKeys((previous) => ({ ...previous, [key.id]: data.rawKey }));
    } catch {
      setError(labels.actionError);
    } finally {
      setBusy(false);
    }
  };

  const mutate = async (body: Record<string, unknown>, revokeId?: string) => {
    if (!canManage || busy) return false;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(revokeId ? `${endpoint}?id=${encodeURIComponent(revokeId)}` : endpoint, {
        method: revokeId ? "DELETE" : "POST",
        headers: { "Content-Type": "application/json" },
        ...(revokeId ? {} : { body: JSON.stringify(body) }),
      });
      if (!response.ok) throw new Error("Failed");
      const data = await response.json();
      const nextKeys: ProjectApiKeyItem[] = data.keys ?? [];
      setKeys(nextKeys);
      // Keep newly issued values attached to their own key, including after rotation.
      setRevealedKeys((previous) => {
        const next: Record<string, string> = {};
        for (const key of nextKeys) {
          if (key.id !== body.keyId && previous[key.id]) next[key.id] = previous[key.id];
        }
        if (data.issuedKey) {
          const id = data.issuedKey.id ?? body.keyId;
          if (typeof id === "string") next[id] = data.issuedKey.rawKey;
        }
        if (data.issuedKeys?.secret) {
          const raw: string = data.issuedKeys.secret;
          const preview = `${raw.slice(0, 12)}••••${raw.slice(-4)}`;
          const key = nextKeys.find((item) => item.keyType === "secret" && item.keyPreview === preview);
          if (key) next[key.id] = raw;
        }
        return next;
      });
      return true;
    } catch {
      setError(labels.actionError);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const createNamedKey = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!newKeyName.trim()) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const expires = String(fields.get("expires") || "");
    const tables = fields.getAll("tables");
    if (
      await mutate({
        action: "create",
        name: newKeyName.trim(),
        keyType: newKeyType,
        expiresAt: expires ? new Date(expires).toISOString() : undefined,
        allowedTables: tables.length ? tables : undefined,
      })
    ) {
      setNewKeyName("");
      form.reset();
    }
  };

  const hasPair = keys.some((key) => key.keyType === "publishable") && keys.some((key) => key.keyType === "secret");
  const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
  const samples = [
    {
      id: "curl-pk",
      label: ar ? "قراءة بالمفتاح العام" : "Public read",
      code: `curl -H "x-api-key: pos_pk_YOUR_KEY" "${origin}/api/v1/projects/${project.id}/tables"`,
    },
    {
      id: "curl-sk",
      label: ar ? "تنفيذ SQL من الخادم" : "Server SQL",
      code: `curl -X POST -H "x-api-key: pos_sk_YOUR_SECRET_KEY" -H "Content-Type: application/json" -d '{"sql":"SELECT 1;"}' "${origin}/api/v1/projects/${project.id}/native-sql"`,
    },
  ];

  return (
    <section aria-labelledby="project-api-keys-title" className="min-w-0 space-y-5">
      <header>
        <h2 id="project-api-keys-title" className="flex items-center gap-2 text-lg font-semibold text-white">
          <KeyRound className="size-5 shrink-0 text-emerald-400" aria-hidden="true" />
          {labels.title}
        </h2>
        <p className="mt-1 text-sm text-slate-400">{labels.subtitle}</p>
      </header>
      {error && (
        <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200">
          {error}
        </p>
      )}
      {loading ? (
        <ShimmerStatus label={labels.loading} className="space-y-3">
          {Array.from({ length: 2 }, (_, idx) => (
            <div key={idx} className="space-y-3 rounded-xl border border-cyber-border bg-cyber-dark p-4">
              <div className="flex items-center justify-between gap-2">
                <ShimmerBlock className="h-4 w-40" />
                <ShimmerBlock className="h-5 w-14 rounded-full" />
              </div>
              <ShimmerBlock className="h-10 w-full rounded-lg" />
              <div className="flex gap-2">
                <ShimmerBlock className="h-8 w-24 rounded-lg" />
                <ShimmerBlock className="h-8 w-24 rounded-lg" />
              </div>
            </div>
          ))}
        </ShimmerStatus>
      ) : loadError ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-rose-500/30 p-4 text-sm text-rose-200">
          <p role="alert">{labels.loadError}</p>
          <button type="button" onClick={() => void loadKeys()} className={button}>
            {labels.retry}
          </button>
        </div>
      ) : (
        <>
          {!hasPair && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyber-border bg-cyber-dark p-4">
              <p className="text-sm text-slate-300">
                {keys.length === 0
                  ? labels.noKeys
                  : ar
                    ? "لم يكتمل زوج المفاتيح العام والسري."
                    : "The publishable and secret key pair is incomplete."}
              </p>
              {canManage && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void mutate({ action: "ensure-pair" })}
                  className={button}
                >
                  <Plus className="size-4" aria-hidden="true" />
                  {busy ? labels.generating : labels.generatePair}
                </button>
              )}
            </div>
          )}
          {keys.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-medium text-slate-300">
                {labels.allKeys} ({keys.length})
              </h3>
              <ul className="space-y-3">
                {keys.map((key) => {
                  const secret = key.keyType === "secret";
                  const value = secret ? revealedKeys[key.id] : hiddenKeys[key.id] ? undefined : key.publicKey;
                  return (
                    <li
                      key={key.id}
                      className="min-w-0 space-y-3 rounded-xl border border-cyber-border bg-cyber-dark p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h4 className="break-words font-medium text-white">
                            <bdi>{key.name}</bdi>
                          </h4>
                          <p className="mt-1 text-xs leading-relaxed text-slate-400">
                            {secret ? labels.secretDesc : labels.publishableDesc}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-1 text-xs ${secret ? "bg-rose-500/10 text-rose-300" : "bg-sky-500/10 text-sky-300"}`}
                        >
                          {secret ? (ar ? "سري" : "Secret") : ar ? "عام" : "Publishable"}
                        </span>
                      </div>
                      <div className="flex min-w-0 items-center gap-2 rounded-lg border border-cyber-border bg-cyber-darker p-2">
                        <input
                          aria-label={`${secret ? labels.secretTitle : labels.publishableTitle} ${key.name}`}
                          readOnly
                          dir="ltr"
                          value={value || key.keyPreview}
                          onFocus={(event) => event.currentTarget.select()}
                          className="min-w-0 flex-1 bg-transparent px-1 font-mono text-xs text-slate-200 outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                        />
                        {(!secret || canManage) && (
                          <button
                            type="button"
                            disabled={busy}
                            aria-label={`${value ? labels.hide : labels.reveal} ${key.name}`}
                            aria-pressed={Boolean(value)}
                            onClick={() =>
                              secret
                                ? void revealKey(key)
                                : setHiddenKeys((previous) => ({
                                    ...previous,
                                    [key.id]: !previous[key.id],
                                  }))
                            }
                            className={button}
                          >
                            {value ? (
                              <EyeOff className="size-4" aria-hidden="true" />
                            ) : (
                              <Eye className="size-4" aria-hidden="true" />
                            )}
                          </button>
                        )}
                        {value && (
                          <button
                            type="button"
                            aria-label={`${labels.copy} ${key.name}`}
                            onClick={() => void copyValue(key.id, value)}
                            className={button}
                          >
                            {copiedId === key.id ? (
                              <Check className="size-4 text-emerald-400" aria-hidden="true" />
                            ) : (
                              <Copy className="size-4" aria-hidden="true" />
                            )}
                            <span className="hidden sm:inline">
                              {copiedId === key.id ? labels.copied : labels.copy}
                            </span>
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0 space-y-1 break-words text-xs text-slate-400">
                          <p>
                            {labels.lastUsed}:{" "}
                            {key.lastUsedAt
                              ? new Intl.DateTimeFormat(lang, {
                                  dateStyle: "short",
                                  timeStyle: "short",
                                }).format(new Date(key.lastUsedAt))
                              : labels.neverUsed}
                          </p>
                          {key.expiresAt && (
                            <p>
                              {ar ? "ينتهي في" : "Expires"}: {new Date(key.expiresAt).toLocaleString(lang)}
                            </p>
                          )}
                          {key.allowedTables && (
                            <p>
                              {ar ? "الجداول المسموحة" : "Allowed tables"}: <bdi>{key.allowedTables}</bdi>
                            </p>
                          )}
                        </div>
                        {canManage && (
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              aria-label={`${labels.rotate} ${key.name}`}
                              onClick={() => {
                                if (window.confirm(labels.confirmRotate))
                                  void mutate({
                                    action: "rotate",
                                    keyType: key.keyType,
                                    keyId: key.id,
                                  });
                              }}
                              className={button}
                            >
                              <RotateCw className="size-3.5" aria-hidden="true" />
                              {labels.rotate}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              aria-label={`${labels.revoke} ${key.name}`}
                              onClick={() => {
                                if (window.confirm(labels.confirmRevoke)) void mutate({}, key.id);
                              }}
                              className={`${button} text-rose-300`}
                            >
                              <Trash2 className="size-3.5" aria-hidden="true" />
                              {labels.revoke}
                            </button>
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {canManage && (
            <details className="rounded-xl border border-cyber-border bg-cyber-dark p-4">
              <summary className="cursor-pointer text-sm font-medium text-white">{labels.createTitle}</summary>
              <form onSubmit={createNamedKey} className="mt-4 grid min-w-0 gap-4 sm:grid-cols-2">
                <label className="min-w-0 text-sm text-slate-300">
                  {labels.keyName}
                  <input
                    required
                    maxLength={80}
                    value={newKeyName}
                    onChange={(event) => setNewKeyName(event.target.value)}
                    placeholder={labels.keyNamePlaceholder}
                    className="studio-input mt-1.5 w-full"
                  />
                </label>
                <label className="min-w-0 text-sm text-slate-300">
                  {labels.keyType}
                  <select
                    value={newKeyType}
                    onChange={(event) => setNewKeyType(event.target.value as "publishable" | "secret")}
                    className="studio-input mt-1.5 w-full"
                  >
                    <option value="publishable">{labels.publishableOption}</option>
                    <option value="secret">{labels.secretOption}</option>
                  </select>
                </label>
                <label className="min-w-0 text-sm text-slate-300">
                  {ar ? "تاريخ الانتهاء (اختياري)" : "Expiry (optional)"}
                  <input name="expires" type="datetime-local" className="studio-input mt-1.5 w-full min-w-0" />
                </label>
                {(project.tables?.length ?? 0) > 0 && (
                  <fieldset className="min-w-0 text-sm text-slate-300">
                    <legend>{ar ? "تقييد الجداول (فارغ للكل)" : "Restrict tables (empty for all)"}</legend>
                    <div className="mt-2 flex max-h-32 flex-wrap gap-3 overflow-y-auto">
                      {project.tables?.map((table) => (
                        <label key={table.id} className="flex items-center gap-2">
                          <input type="checkbox" name="tables" value={table.name} />
                          <bdi>{table.name}</bdi>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                )}
                <button
                  type="submit"
                  disabled={busy || !newKeyName.trim()}
                  className={`${button} justify-self-start bg-emerald-600 text-white sm:col-span-2`}
                >
                  <Plus className="size-4" aria-hidden="true" />
                  {busy ? labels.generating : labels.createBtn}
                </button>
              </form>
            </details>
          )}
          <details className="min-w-0 rounded-xl border border-cyber-border bg-cyber-dark p-4">
            <summary className="cursor-pointer text-sm font-medium text-white">{labels.usageTitle}</summary>
            <div className="mt-4 min-w-0 space-y-4">
              {samples.map((sample) => (
                <div key={sample.id} className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                    <span>{sample.label}</span>
                    <button type="button" onClick={() => void copyValue(sample.id, sample.code)} className={button}>
                      <Copy className="size-3.5" aria-hidden="true" />
                      {copiedId === sample.id ? labels.copied : labels.copy}
                    </button>
                  </div>
                  <pre
                    dir="ltr"
                    className="max-w-full overflow-x-auto rounded-lg border border-cyber-border bg-cyber-darker p-3 text-xs text-slate-300"
                  >
                    {sample.code}
                  </pre>
                </div>
              ))}
            </div>
          </details>
        </>
      )}
    </section>
  );
}
