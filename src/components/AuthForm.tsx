"use client";

import { useState, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import { translations, type Language } from "@/lib/i18n";
import type { User } from "@/types";

interface Props {
  lang: Language;
  registrationEnabled: boolean;
  onSuccess: (user: User) => void;
}

const inputClass =
  "mt-1.5 block min-h-11 w-full rounded-xl border border-white/[0.1] bg-[#141414] px-3.5 py-2 text-base text-white placeholder:text-zinc-500 sm:text-sm";

export function AuthForm({ lang, registrationEnabled, onSuccess }: Props) {
  const t = translations[lang];
  const isArabic = lang === "ar";
  const [isLogin, setIsLogin] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [otp, setOtp] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<"credentials" | "locked" | "request" | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setError(null);

    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch(`/api/v1/auth/${isLogin ? "login" : "register"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(form)),
      });
      if (!response.ok) {
        if ((await response.json().catch(() => null))?.otpRequired) setOtp(true);
        setError(response.status === 429 ? "locked" : response.status === 401 ? "credentials" : "request");
        return;
      }
      const result = await response.json();
      onSuccess(result.user);
    } catch {
      setError("request");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-white">{isLogin ? t.signIn : t.signUp}</h1>
        <p className="mt-1 text-xs leading-relaxed text-slate-400">
          {isArabic
            ? "أدر قواعد بيانات PostgreSQL وواجهات API وتحليلات ClickHouse من لوحة واحدة."
            : "Manage isolated PostgreSQL schemas, REST APIs, and ClickHouse analytics from one studio."}
        </p>
      </div>
      {registrationEnabled && (
        <div className="mb-5 flex gap-1 rounded-lg bg-cyber-card p-1">
          {[true, false].map((signIn) => (
            <button
              key={String(signIn)}
              type="button"
              disabled={loading}
              aria-pressed={isLogin === signIn}
              onClick={() => {
                setIsLogin(signIn);
                setError(null);
              }}
              className={`min-h-11 flex-1 rounded-md px-2 text-sm font-semibold transition-colors ${isLogin === signIn ? "bg-emerald-600 text-white" : "text-slate-300 hover:text-white"}`}
            >
              {signIn ? t.signIn : t.signUp}
            </button>
          ))}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" aria-busy={loading}>
        {!isLogin && (
          <label className="block text-sm font-medium text-slate-200">
            {t.name}
            <input type="text" name="name" autoComplete="name" required maxLength={160} className={inputClass} />
          </label>
        )}
        <label className="block text-sm font-medium text-slate-200">
          {t.email}
          <input
            type="email"
            name="email"
            autoComplete={isLogin ? "username" : "email"}
            spellCheck={false}
            dir="ltr"
            required
            maxLength={254}
            placeholder="name@company.com"
            className={inputClass}
          />
        </label>
        <label className="block text-sm font-medium text-slate-200">
          {t.password}
          <div className="relative mt-1.5">
            <input
              key={String(isLogin)}
              type={showPassword ? "text" : "password"}
              name="password"
              autoComplete={isLogin ? "current-password" : "new-password"}
              dir="ltr"
              required
              minLength={isLogin ? undefined : 12}
              maxLength={256}
              className="block min-h-11 w-full rounded-xl border border-white/[0.1] bg-[#141414] py-2 pe-11 ps-3.5 text-base text-white sm:text-sm"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? (isArabic ? "إخفاء كلمة المرور" : "Hide password") : isArabic ? "إظهار كلمة المرور" : "Show password"}
              className="absolute inset-y-0 end-0 grid w-10 place-items-center text-zinc-400 hover:text-white"
            >
              {showPassword ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
            </button>
          </div>
          {!isLogin && (
            <span className="mt-1 block text-xs font-normal text-slate-400">
              {isArabic
                ? "12 حرفاً على الأقل مع حرف كبير وصغير ورقم ورمز."
                : "At least 12 characters with uppercase, lowercase, number, and symbol."}
            </span>
          )}
        </label>
        {otp && isLogin && (
          <label className="block text-sm">
            {isArabic ? "رمز المصادقة" : "Authenticator code"}
            <input
              name="otp"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              required
              dir="ltr"
              className={inputClass}
            />
          </label>
        )}
        {error && (
          <p role="alert" className="rounded-lg border border-rose-400/30 bg-rose-500/10 p-3 text-sm text-rose-200">
            {error === "locked"
              ? isArabic
                ? "تم تعليق المحاولات مؤقتاً للحماية. انتظر دقيقة وحاول مجدداً."
                : "Too many login attempts. Wait a minute and try again."
              : error === "credentials"
                ? isArabic
                  ? "تحقق من البريد الإلكتروني وكلمة المرور."
                  : "Check your email and password."
                : isArabic
                  ? "تعذّر إكمال الطلب. تحقق من البيانات وحاول مرة أخرى."
                  : "Could not complete the request. Check the details and try again."}
          </p>
        )}
        <button
          type="submit"
          disabled={loading}
          className="min-h-11 w-full rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-60"
        >
          {loading ? (isArabic ? "جاري المعالجة…" : "Submitting…") : isLogin ? t.signIn : t.signUp}
        </button>
      </form>
    </>
  );
}
