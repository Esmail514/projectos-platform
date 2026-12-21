"use client";
import { useState } from "react";
import { Block, Field, usePanel, values, date } from "./controls";
type Account = {
  enabled: boolean;
  sessions: { id: string; device?: string | null; current: boolean; createdAt: string; expiresAt?: string }[];
  invitations: { id: string; role: string; project: { name: string }; expiresAt: string }[];
};
export function AccountView({ ar, refresh }: { ar: boolean; refresh: () => void }) {
  const { data, status, perform, post, busy } = usePanel<Account>("/api/v1/account", ar);
  const [secret, setSecret] = useState("");
  return (
    <section className="max-w-4xl mx-auto space-y-8">
      <a href="#projects" className="text-emerald-300 text-sm">
        {ar ? "العودة إلى المشاريع" : "Back to projects"}
      </a>
      <h1 className="text-2xl font-bold">{ar ? "الحساب والدعوات" : "Account & invitations"}</h1>
      {status}
      <Block title={ar ? "دعوات المشاريع" : "Project invitations"}>
        {data && !data.invitations.length && (
          <p className="text-zinc-400 text-sm">{ar ? "لا توجد دعوات معلقة" : "No pending invitations"}</p>
        )}
        {data?.invitations.map((i) => (
          <div key={i.id} className="studio-row">
            <b>
              {i.project.name} · {i.role}
            </b>
            <span>{date(i.expiresAt)}</span>
            {["accept", "decline"].map((action) => (
              <button
                key={action}
                className="studio-button"
                disabled={busy}
                onClick={() =>
                  perform(async () => {
                    await post({ action, id: i.id });
                    refresh();
                  })
                }
              >
                {ar ? (action === "accept" ? "قبول" : "رفض") : action}
              </button>
            ))}
          </div>
        ))}
      </Block>
      <Block
        title={ar ? "المصادقة الثنائية" : "Two-factor authentication"}
        description={
          ar
            ? "استخدم تطبيق مصادقة يدعم الرموز المؤقتة. عند تغيير الإعداد تُغلق الجلسات الأخرى."
            : "Use a TOTP authenticator. Changing this setting signs out other sessions."
        }
      >
        {secret && (
          <p className="break-all text-amber-200">
            {ar
              ? "أضف هذا المفتاح في تطبيق المصادقة ثم أدخل الرمز"
              : "Enter this key in your authenticator, then supply the code"}{" "}
            <code dir="ltr">{secret}</code>
          </p>
        )}
        {data && (
          <form
            className="studio-form"
            onSubmit={(e) => {
              const form = e.currentTarget,
                fields = values(e);
              void perform(async () => {
                const result = await post<{ secret?: string }>({
                  ...fields,
                  action: data.enabled ? "disable" : secret ? "enable" : "setup",
                });
                setSecret(result.secret ?? "");
                if (!result.secret) form.reset();
              });
            }}
          >
            <Field
              label={ar ? "كلمة المرور" : "Password"}
              name="password"
              autoComplete="current-password"
              type="password"
              required
            />
            {(secret || data.enabled) && (
              <Field
                label={ar ? "رمز المصادقة" : "Verification code"}
                name="otp"
                pattern="[0-9]{6}"
                autoComplete="one-time-code"
                required
              />
            )}
            <button className="studio-button" disabled={busy}>
              {data.enabled
                ? ar
                  ? "تعطيل"
                  : "Disable"
                : secret
                  ? ar
                    ? "تأكيد"
                    : "Verify"
                  : ar
                    ? "بدء التفعيل"
                    : "Set up"}
            </button>
          </form>
        )}
      </Block>
      <Block title={ar ? "الجلسات النشطة" : "Active sessions"}>
        {data && !data.sessions.length && (
          <p className="text-zinc-400 text-sm">{ar ? "لا توجد جلسات نشطة" : "No active sessions"}</p>
        )}
        {data && data.sessions.length > 1 && (
          <div className="flex justify-end">
            <button
              type="button"
              className="studio-button"
              disabled={busy}
              onClick={() => perform(() => post({ action: "revoke_all" }))}
            >
              {ar ? "إنهاء الجلسات الأخرى" : "Sign out other sessions"}
            </button>
          </div>
        )}
        {data?.sessions.map((s) => (
          <div key={s.id} className="studio-row">
            <div className="flex-1 min-w-48">
              <p dir="ltr">{s.device || "ProjectOS"}</p>
              <small className="block text-zinc-400">
                {ar ? "بدأت: " : "Started: "}
                {date(s.createdAt)}
                {s.expiresAt ? (
                  <>
                    {" · "}
                    {ar ? "تنتهي: " : "Expires: "}
                    {date(s.expiresAt)}
                  </>
                ) : null}
              </small>
            </div>
            {s.current ? (
              <span className="text-emerald-300">{ar ? "الجلسة الحالية" : "Current"}</span>
            ) : (
              <button
                type="button"
                className="studio-button"
                disabled={busy}
                onClick={() => perform(() => post({ action: "revoke", id: s.id }))}
              >
                {ar ? "إنهاء الجلسة" : "Revoke"}
              </button>
            )}
          </div>
        ))}
      </Block>
    </section>
  );
}
