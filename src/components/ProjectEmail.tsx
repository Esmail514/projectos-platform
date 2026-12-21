"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ShimmerBlock, ShimmerStatus } from "@/components/Shimmer";
import type { Language } from "@/lib/i18n";
import type { Project } from "@/types";

const inputClass = "mt-2 block min-h-11 w-full rounded-lg border border-cyber-border bg-cyber-dark px-3 py-2 text-white";

export function ProjectEmail({ project, lang }: { project: Project; lang: Language }) {
  const ar = lang === "ar";
  const [config, setConfig] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [status, setStatus] = useState<"pending" | "sent" | "error" | null>(null);
  const endpoint = "/api/v1/projects/" + encodeURIComponent(project.id) + "/email-send";

  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error("Could not load SMTP settings");
      const result = await response.json();
      if (!controller.signal.aborted) setConfig(result.configured ? "ready" : "missing");
    }).catch(() => { if (!controller.signal.aborted) setConfig("error"); });
    return () => controller.abort();
  }, [endpoint]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (config !== "ready" || status === "pending") return;
    const form = event.currentTarget;
    setStatus("pending");
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(new FormData(form))) });
      if (!response.ok) throw new Error("Could not send email");
      form.reset();
      setStatus("sent");
    } catch {
      setStatus("error");
    }
  }

  return (
    <section className="mx-auto max-w-3xl space-y-5">
      <header>
        <p className="mb-2 text-sm text-cyber-glow"><bdi>{project.name}</bdi></p>
        <h1 className="text-2xl font-semibold text-white">{ar ? "البريد الإلكتروني" : "Email"}</h1>
      </header>
      {config === "loading" && (
        <ShimmerStatus label={ar ? "جارٍ التحقق من إعدادات الإرسال…" : "Checking email configuration…"} className="py-1">
          <ShimmerBlock className="h-5 w-52" />
        </ShimmerStatus>
      )}
      {config === "error" && <p role="alert" className="text-rose-200">{ar ? "تعذّر التحقق من إعدادات البريد." : "Could not check email configuration."}</p>}
      {config === "missing" && <p className="rounded-xl border border-amber-400/35 bg-amber-400/10 p-4 text-sm text-amber-100">{ar ? "يلزم ضبط PROJECTOS_SMTP_URL وPROJECTOS_SMTP_FROM على الخادم لتفعيل الإرسال." : "Set PROJECTOS_SMTP_URL and PROJECTOS_SMTP_FROM on the server to enable email delivery."}</p>}
      <form onSubmit={send} aria-busy={status === "pending"} className="rounded-xl border border-cyber-border bg-cyber-card p-4 sm:p-6">
        <fieldset disabled={config !== "ready" || status === "pending"} className="space-y-4">
          <label className="block text-sm text-slate-200">{ar ? "المستلم" : "Recipient"}<input name="to" type="email" dir="ltr" required maxLength={254} className={inputClass} /></label>
          <label className="block text-sm text-slate-200">{ar ? "الموضوع" : "Subject"}<input name="subject" required maxLength={160} className={inputClass} /></label>
          <label className="block text-sm text-slate-200">{ar ? "الرسالة" : "Message"}<textarea name="text" required maxLength={8000} rows={7} className={inputClass} /></label>
          <button type="submit" className="min-h-11 rounded-lg bg-violet-700 px-4 text-sm font-semibold text-white disabled:opacity-60">{status === "pending" ? (ar ? "جارٍ الإرسال…" : "Sending…") : (ar ? "إرسال البريد" : "Send email")}</button>
        </fieldset>
        {status === "sent" && <p role="status" className="mt-3 text-sm text-emerald-200">{ar ? "قبل خادم البريد الرسالة للإرسال." : "The SMTP server accepted the message."}</p>}
        {status === "error" && <p role="alert" className="mt-3 text-sm text-rose-200">{ar ? "تعذّر إرسال الرسالة. تحقّق من العنوان وإعدادات الخادم." : "Could not send the message. Check the address and server configuration."}</p>}
      </form>
    </section>
  );
}
