"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Check, Copy, Eye, EyeOff, KeyRound, Plus, RotateCw, ShieldAlert, Trash2 } from "lucide-react";
import { type Language } from "@/lib/i18n";
import type { Project, ProjectApiKeyItem } from "@/types";

interface Props {
  lang: Language;
  project: Project;
  canManage: boolean;
  initialIssuedKeys?: { publishable?: string; secret?: string } | null;
  compact?: boolean;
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
    secretBanner: "احفظ هذا المفتاح السري الآن؛ يُعرض كاملاً عند التوليد أو التدوير فقط لحماية القاعدة.",
    copy: "نسخ",
    copied: "تم النسخ",
    reveal: "إظهار",
    hide: "إخفاء",
    rotate: "تدوير المفتاح",
    rotating: "جارٍ التدوير…",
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
    publishableDesc: "Safe for client apps to read (GET) records, schemas, images, and OpenAPI docs for this project.",
    secretTitle: "Secret API Key",
    secretDesc: "Full project access (insert/delete records, manage schemas, execute SQL). Keep strictly server-side.",
    secretBanner:
      "Copy your new Secret API Key now. For security, only a masked preview is shown after leaving this screen.",
    copy: "Copy",
    copied: "Copied",
    reveal: "Show",
    hide: "Hide",
    rotate: "Rotate",
    rotating: "Rotating…",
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

export function ProjectApiKeysPanel({ lang, project, canManage, initialIssuedKeys, compact = false }: Props) {
  const labels = copy[lang];
  const [keys, setKeys] = useState<ProjectApiKeyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revealedPublishable, setRevealedPublishable] = useState(true);
  const [revealedSecret, setRevealedSecret] = useState(false);
  const [issuedSecret, setIssuedSecret] = useState<string | null>(() => initialIssuedKeys?.secret ?? null);
  const [issuedPublishable, setIssuedPublishable] = useState<string | null>(
    () => initialIssuedKeys?.publishable ?? null,
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [newKeyName, setNewKeyName] = useState("");
  const [newKeyType, setNewKeyType] = useState<"publishable" | "secret">("publishable");

  const endpoint = `/api/v1/projects/${encodeURIComponent(project.id)}/api-keys`;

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
    const controller = new AbortController();
    void loadKeys(controller.signal);
    return () => controller.abort();
  }, [loadKeys]);

  const copyValue = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2000);
    } catch {
      // Clipboard optional
    }
  };

  const ensurePair = async () => {
    if (!canManage || busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ensure-pair" }),
      });
      if (!response.ok) throw new Error("Failed");
      const data = await response.json();
      setKeys(data.keys ?? []);
      if (data.issuedKeys?.publishable) setIssuedPublishable(data.issuedKeys.publishable);
      if (data.issuedKeys?.secret) setIssuedSecret(data.issuedKeys.secret);
    } catch {
      setError(labels.actionError);
    } finally {
      setBusy(false);
    }
  };

  const rotateKey = async (keyType: "publishable" | "secret", keyId?: string) => {
    if (!canManage || busy || !window.confirm(labels.confirmRotate)) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "rotate", keyType, keyId }),
      });
      if (!response.ok) throw new Error("Failed");
      const data = await response.json();
      setKeys(data.keys ?? []);
      if (data.issuedKey?.keyType === "secret") setIssuedSecret(data.issuedKey.rawKey);
      if (data.issuedKey?.keyType === "publishable") setIssuedPublishable(data.issuedKey.rawKey);
    } catch {
      setError(labels.actionError);
    } finally {
      setBusy(false);
    }
  };

  const createNamedKey = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canManage || busy || !newKeyName.trim()) return;
    const fields = new FormData(event.currentTarget);
    const expires = String(fields.get("expires") || "");
    const tables = fields.getAll("tables");
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          name: newKeyName.trim(),
          keyType: newKeyType,
          expiresAt: expires ? new Date(expires).toISOString() : undefined,
          allowedTables: tables.length ? tables : undefined,
        }),
      });
      if (!response.ok) throw new Error("Failed");
      const data = await response.json();
      setKeys(data.keys ?? []);
      setNewKeyName("");
      if (data.issuedKey?.keyType === "secret") setIssuedSecret(data.issuedKey.rawKey);
      if (data.issuedKey?.keyType === "publishable") setIssuedPublishable(data.issuedKey.rawKey);
    } catch {
      setError(labels.actionError);
    } finally {
      setBusy(false);
    }
  };

  const revokeKey = async (keyId: string) => {
    if (!canManage || busy || !window.confirm(labels.confirmRevoke)) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`${endpoint}?id=${encodeURIComponent(keyId)}`, { method: "DELETE" });
      if (!response.ok) throw new Error("Failed");
      const data = await response.json();
      setKeys(data.keys ?? []);
      setIssuedSecret(null);
      setIssuedPublishable(null);
    } catch {
      setError(labels.actionError);
    } finally {
      setBusy(false);
    }
  };

  const primaryPublishable = keys.find(
    (item) => item.keyType === "publishable" && (!item.expiresAt || Date.parse(item.expiresAt) > Date.now()),
  );
  const primarySecret = keys.find(
    (item) => item.keyType === "secret" && (!item.expiresAt || Date.parse(item.expiresAt) > Date.now()),
  );
  const publishableValue = primaryPublishable?.publicKey || issuedPublishable;
  const secretValue = issuedSecret || primarySecret?.keyPreview || null;
  const hasFullSecret = Boolean(issuedSecret);

  const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
  const curlSample = `curl -H "x-api-key: ${publishableValue || "pos_pk_YOUR_KEY"}" "${origin}/api/v1/projects/${project.id}/tables"`;
  const secretCurlSample = `curl -X POST -H "x-api-key: pos_sk_YOUR_SECRET_KEY" -H "Content-Type: application/json" -d '{"sql":"SELECT 1;"}' "${origin}/api/v1/projects/${project.id}/native-sql"`;

  return (
    <section className="space-y-5">
      {!compact && (
        <header>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
            <KeyRound className="size-5 text-emerald-400" aria-hidden="true" />
            {labels.title}
          </h2>
          <p className="mt-1 text-sm text-slate-400">{labels.subtitle}</p>
        </header>
      )}

      {error && (
        <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200">
          {error}
        </p>
      )}

      {loading ? (
        <p role="status" className="rounded-xl border border-cyber-border bg-cyber-dark p-4 text-sm text-slate-300">
          {labels.loading}
        </p>
      ) : loadError ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200">
          <p role="alert">{labels.loadError}</p>
          <button type="button" onClick={() => void loadKeys()} className="underline">
            {labels.retry}
          </button>
        </div>
      ) : (
        <>
          {(!primaryPublishable || !primarySecret) && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-4">
              <p className="text-sm text-emerald-100">{labels.noKeys}</p>
              {canManage && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void ensurePair()}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
                >
                  <KeyRound className="size-4" aria-hidden="true" />
                  {busy ? labels.generating : labels.generatePair}
                </button>
              )}
            </div>
          )}

          {/* Primary API Key + Secret API Key Cards */}
          <div className="grid gap-4 lg:grid-cols-2">
            {/* Publishable API Key */}
            <div className="flex flex-col justify-between space-y-4 rounded-xl border border-cyber-border bg-cyber-dark p-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-white">{labels.publishableTitle}</h3>
                  <span className="rounded-full border border-sky-400/30 bg-sky-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-300">
                    PUBLIC
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-slate-400">{labels.publishableDesc}</p>
              </div>

              <div className="space-y-2">
                <div className="flex items-center gap-2 rounded-lg border border-cyber-border bg-cyber-darker px-3 py-2">
                  <code dir="ltr" className="min-w-0 flex-1 truncate font-mono text-xs text-sky-300">
                    {publishableValue
                      ? revealedPublishable
                        ? publishableValue
                        : "pos_pk_••••••••••••••••••••••••"
                      : "—"}
                  </code>
                  {publishableValue && (
                    <>
                      <button
                        type="button"
                        aria-label={revealedPublishable ? labels.hide : labels.reveal}
                        onClick={() => setRevealedPublishable((v) => !v)}
                        className="grid size-8 shrink-0 place-items-center rounded text-slate-400 hover:bg-cyber-card hover:text-white"
                      >
                        {revealedPublishable ? (
                          <EyeOff className="size-3.5" aria-hidden="true" />
                        ) : (
                          <Eye className="size-3.5" aria-hidden="true" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void copyValue("pk", publishableValue)}
                        className="inline-flex h-8 shrink-0 items-center gap-1 rounded border border-cyber-border bg-cyber-card px-2.5 text-xs font-medium text-slate-200 hover:text-white"
                      >
                        {copiedId === "pk" ? (
                          <Check className="size-3.5 text-emerald-400" aria-hidden="true" />
                        ) : (
                          <Copy className="size-3.5" aria-hidden="true" />
                        )}
                        <span>{copiedId === "pk" ? labels.copied : labels.copy}</span>
                      </button>
                    </>
                  )}
                </div>
                {canManage && primaryPublishable && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void rotateKey("publishable", primaryPublishable.id)}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-cyber-border px-2.5 text-xs font-medium text-slate-300 hover:bg-cyber-card hover:text-white disabled:opacity-50"
                    >
                      <RotateCw className="size-3.5" aria-hidden="true" />
                      {busy ? labels.rotating : labels.rotate}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Secret API Key */}
            <div className="flex flex-col justify-between space-y-4 rounded-xl border border-cyber-border bg-cyber-dark p-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-white">{labels.secretTitle}</h3>
                  <span className="rounded-full border border-rose-400/35 bg-rose-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-rose-300">
                    SECRET
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-slate-400">{labels.secretDesc}</p>
              </div>

              <div className="space-y-2">
                {hasFullSecret && (
                  <p className="flex items-start gap-2 rounded-lg border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                    <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-400" aria-hidden="true" />
                    <span>{labels.secretBanner}</span>
                  </p>
                )}
                <div className="flex items-center gap-2 rounded-lg border border-cyber-border bg-cyber-darker px-3 py-2">
                  <code dir="ltr" className="min-w-0 flex-1 truncate font-mono text-xs text-amber-300">
                    {secretValue
                      ? hasFullSecret
                        ? revealedSecret
                          ? secretValue
                          : "pos_sk_••••••••••••••••••••••••"
                        : secretValue
                      : "—"}
                  </code>
                  {hasFullSecret && issuedSecret && (
                    <>
                      <button
                        type="button"
                        aria-label={revealedSecret ? labels.hide : labels.reveal}
                        onClick={() => setRevealedSecret((v) => !v)}
                        className="grid size-8 shrink-0 place-items-center rounded text-slate-400 hover:bg-cyber-card hover:text-white"
                      >
                        {revealedSecret ? (
                          <EyeOff className="size-3.5" aria-hidden="true" />
                        ) : (
                          <Eye className="size-3.5" aria-hidden="true" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void copyValue("sk", issuedSecret)}
                        className="inline-flex h-8 shrink-0 items-center gap-1 rounded border border-cyber-border bg-cyber-card px-2.5 text-xs font-medium text-slate-200 hover:text-white"
                      >
                        {copiedId === "sk" ? (
                          <Check className="size-3.5 text-emerald-400" aria-hidden="true" />
                        ) : (
                          <Copy className="size-3.5" aria-hidden="true" />
                        )}
                        <span>{copiedId === "sk" ? labels.copied : labels.copy}</span>
                      </button>
                    </>
                  )}
                </div>
                {canManage && primarySecret && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void rotateKey("secret", primarySecret.id)}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 text-xs font-medium text-rose-200 hover:bg-rose-500/20 disabled:opacity-50"
                    >
                      <RotateCw className="size-3.5" aria-hidden="true" />
                      {busy ? labels.rotating : labels.rotate}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {!compact && (
            <>
              {/* Usage Examples */}
              <div className="space-y-2 rounded-xl border border-cyber-border bg-cyber-dark p-4">
                <h3 className="text-sm font-semibold text-white">{labels.usageTitle}</h3>
                <div className="space-y-2">
                  {[
                    { id: "curl-pk", label: "Public Read (API Key)", code: curlSample },
                    { id: "curl-sk", label: "Server Mutation / SQL (Secret API Key)", code: secretCurlSample },
                  ].map((snippet) => (
                    <div key={snippet.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span>{snippet.label}</span>
                        <button
                          type="button"
                          onClick={() => void copyValue(snippet.id, snippet.code)}
                          className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300"
                        >
                          {copiedId === snippet.id ? (
                            <Check className="size-3" aria-hidden="true" />
                          ) : (
                            <Copy className="size-3" aria-hidden="true" />
                          )}
                          {copiedId === snippet.id ? labels.copied : labels.copy}
                        </button>
                      </div>
                      <pre
                        dir="ltr"
                        className="overflow-x-auto rounded-lg border border-cyber-border bg-cyber-darker p-2.5 font-mono text-xs text-slate-300"
                      >
                        {snippet.code}
                      </pre>
                    </div>
                  ))}
                </div>
              </div>

              {/* Create Named Key + Active Keys Table */}
              {canManage && (
                <form
                  onSubmit={createNamedKey}
                  className="flex flex-wrap items-end gap-3 rounded-xl border border-cyber-border bg-cyber-dark p-4"
                >
                  <label className="min-w-[12rem] flex-1 text-xs font-medium text-slate-300">
                    {labels.keyName}
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={newKeyName}
                      onChange={(e) => setNewKeyName(e.target.value)}
                      placeholder={labels.keyNamePlaceholder}
                      className="mt-1.5 block min-h-10 w-full rounded-lg border border-cyber-border bg-cyber-card px-3 text-sm text-white"
                    />
                  </label>
                  <label className="min-w-[12rem] text-xs font-medium text-slate-300">
                    {labels.keyType}
                    <select
                      value={newKeyType}
                      onChange={(e) => setNewKeyType(e.target.value as "publishable" | "secret")}
                      className="mt-1.5 block min-h-10 w-full rounded-lg border border-cyber-border bg-cyber-card px-3 text-sm text-white"
                    >
                      <option value="publishable">{labels.publishableOption}</option>
                      <option value="secret">{labels.secretOption}</option>
                    </select>
                  </label>
                  <label className="text-xs">
                    {lang === "ar" ? "تاريخ الانتهاء" : "Expires"}
                    <input name="expires" type="datetime-local" className="block rounded bg-zinc-800 p-2" />
                  </label>
                  <fieldset className="text-xs">
                    <legend>{lang === "ar" ? "تقييد الجداول (فارغ للكل)" : "Restrict tables (empty for all)"}</legend>
                    {project.tables?.map((t) => (
                      <label key={t.id} className="me-3">
                        <input type="checkbox" name="tables" value={t.name} /> {t.name}
                      </label>
                    ))}
                  </fieldset>
                  <button
                    type="submit"
                    disabled={busy || !newKeyName.trim()}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    {labels.createBtn}
                  </button>
                </form>
              )}

              {keys.length > 0 && (
                <div className="overflow-x-auto rounded-xl border border-cyber-border bg-cyber-dark">
                  <table className="w-full min-w-[34rem] text-start text-sm">
                    <thead className="border-b border-cyber-border bg-cyber-card text-xs uppercase text-slate-400">
                      <tr>
                        <th className="px-4 py-2.5 text-start">{labels.keyName}</th>
                        <th className="px-4 py-2.5 text-start">{labels.keyType}</th>
                        <th className="px-4 py-2.5 text-start">Key</th>
                        <th className="px-4 py-2.5 text-start">{labels.lastUsed}</th>
                        {canManage && <th className="px-4 py-2.5 text-end">{labels.revoke}</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-cyber-border">
                      {keys.map((key) => (
                        <tr key={key.id} className="hover:bg-cyber-card/40">
                          <td className="px-4 py-2.5 font-medium text-white">
                            <bdi>{key.name}</bdi>
                            <small className="block text-zinc-400">
                              {key.allowedTables} {key.expiresAt && new Date(key.expiresAt).toLocaleString()}
                            </small>
                          </td>
                          <td className="px-4 py-2.5">
                            <span
                              className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold ${
                                key.keyType === "secret" ? "bg-rose-500/15 text-rose-300" : "bg-sky-500/15 text-sky-300"
                              }`}
                            >
                              {key.keyType}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 font-mono text-xs text-slate-300" dir="ltr">
                            {key.keyPreview}
                          </td>
                          <td className="px-4 py-2.5 text-xs text-slate-400">
                            {key.lastUsedAt
                              ? new Intl.DateTimeFormat(lang, { dateStyle: "short", timeStyle: "short" }).format(
                                  new Date(key.lastUsedAt),
                                )
                              : labels.neverUsed}
                          </td>
                          {canManage && (
                            <td className="px-4 py-2.5 text-end">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void revokeKey(key.id)}
                                aria-label={`${labels.revoke} ${key.name}`}
                                className="inline-grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-rose-500/15 hover:text-rose-300"
                              >
                                <Trash2 className="size-4" aria-hidden="true" />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
