"use client";

import React, { useState } from "react";
import { Language, translations } from "@/lib/i18n";
import { saveAuthToken } from "@/lib/client-auth";
import { User } from "@/types";
import {
  Shield,
  Mail,
  Lock,
  User as UserIcon,
  Globe,
  ArrowRight,
  ArrowLeft,
  Eye,
  EyeOff,
  AlertTriangle,
  Loader2,
  Zap,
} from "lucide-react";

interface LoginPageProps {
  lang: Language;
  onLanguageChange: (lang: Language) => void;
  onLoginSuccess: (user: User) => void;
}

export function LoginPage({ lang, onLanguageChange, onLoginSuccess }: LoginPageProps) {
  const t = translations[lang];
  const isRtl = lang === "ar";

  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const trimmedEmail = email.trim();
    const endpoint = isLogin ? "/api/v1/auth/login" : "/api/v1/auth/register";
    const payload = isLogin
      ? { email: trimmedEmail, password }
      : { email: trimmedEmail, name: name.trim(), password };

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        setError(
          data.error ||
            (isRtl
              ? "فشلت المصادقة. يرجى التحقق من صحة البيانات."
              : "Authentication failed. Please verify credentials.")
        );
        return;
      }

      saveAuthToken(data.token);
      onLoginSuccess(data.user);
    } catch (err: any) {
      setError(
        err?.message ||
          (isRtl ? "حدث خطأ في الشبكة. يرجى المحاولة مرة أخرى." : "Network error. Please try again.")
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      dir={isRtl ? "rtl" : "ltr"}
      className="min-h-screen bg-transparent text-slate-100 flex flex-col justify-between relative selection:bg-cyan-500/30 selection:text-white font-sans overflow-x-hidden"
    >
      {/* Dynamic Atmospheric Chromatic Orbs for Frosted Glass Refraction */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="absolute -top-32 start-1/4 h-[28rem] w-[28rem] rounded-full bg-indigo-500/25 blur-[110px]" />
        <div className="absolute top-1/3 end-1/5 h-[22rem] w-[22rem] rounded-full bg-cyan-400/20 blur-[100px]" />
        <div className="absolute -bottom-32 start-1/3 h-[26rem] w-[26rem] rounded-full bg-violet-600/20 blur-[115px]" />
        <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:4rem_4rem] [mask-image:radial-gradient(ellipse_75%_65%_at_50%_30%,#000_55%,transparent_100%)]" />
      </div>

      {/* Top Glassmorphic Architectural Header Bar */}
      <header className="w-full border-b border-white/[0.14] glass-shell relative z-20">
        <div
          className="h-[2px] w-full opacity-95"
          style={{
            background:
              "linear-gradient(90deg, rgba(99,102,241,0.2) 0%, rgba(99,102,241,0.9) 35%, rgba(34,211,238,0.9) 65%, rgba(168,85,247,0.25) 100%)",
          }}
        />
        <div className="flex items-center justify-between px-5 py-3.5 sm:px-10">
          <div className="flex items-center gap-3">
            <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500/30 via-violet-500/20 to-cyan-500/30 border border-white/[0.25] backdrop-blur-md shadow-[0_0_24px_-4px_rgba(99,102,241,0.55),inset_0_1px_0_0_rgba(255,255,255,0.25)]">
              <Shield className="h-[18px] w-[18px] text-white stroke-[1.8]" />
              <Zap className="absolute h-2.5 w-2.5 text-cyan-300 fill-cyan-300 drop-shadow-[0_0_6px_rgba(34,211,238,0.9)]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-extrabold tracking-tight text-white">ProjectOS</span>
                <span className="rounded-md bg-cyan-500/15 px-2 py-0.5 text-[10px] font-mono font-bold text-cyan-200 border border-cyan-300/35 tracking-wide">
                  {isRtl ? "واجهة زجاجية • حماية" : "GLASS • CONSOLE"}
                </span>
              </div>
              <p className="text-[11px] text-slate-300 mt-0.5">
                {isRtl
                  ? "منصة إدارة الخادم والبيانات الشاملة"
                  : "Enterprise Infrastructure & Data Platform"}
              </p>
            </div>
          </div>

          <div className="hidden md:flex items-center gap-2 rounded-full glass-pill px-3.5 py-1.5 text-[11px] font-mono text-slate-200">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_rgba(16,185,129,0.85)]" />
            <span>{isRtl ? "بوابة المصادقة الآمنة • RBAC v2" : "SECURE AUTH GATEWAY • RBAC v2"}</span>
          </div>

          {/* Language Toggle */}
          <button
            type="button"
            onClick={() => onLanguageChange(lang === "ar" ? "en" : "ar")}
            aria-label={isRtl ? "تبديل اللغة" : "Switch language"}
            className="flex items-center gap-2 rounded-xl glass-pill px-3.5 py-2 text-xs font-medium text-slate-100 hover:text-white hover:border-cyan-300/50 hover:bg-white/[0.12] transition-all"
            title={isRtl ? "تبديل اللغة" : "Switch language"}
          >
            <Globe className="h-3.5 w-3.5 text-cyan-300" />
            <span className="font-semibold">{t.switchLanguage}</span>
          </button>
        </div>
      </header>

      {/* Main Centered Luxury Frosted Glass Auth Card */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6 relative z-10">
        <div className="w-full max-w-[430px] rounded-3xl glass-modal border-gradient p-7 sm:p-8 relative overflow-hidden">
          {/* Top Specular Edge Reflection */}
          <div
            className="absolute top-0 inset-x-0 h-px"
            style={{
              background:
                "linear-gradient(90deg, transparent 0%, rgba(129,140,248,0.9) 35%, rgba(34,211,238,0.85) 65%, transparent 100%)",
            }}
          />

          {/* Card Header & Brand Emblem */}
          <div className="text-center mb-6">
            <div className="relative mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500/30 via-violet-500/20 to-cyan-500/25 border border-white/[0.25] text-white shadow-[0_10px_28px_-6px_rgba(99,102,241,0.5),inset_0_1px_0_0_rgba(255,255,255,0.25)] mb-3.5">
              <Shield className="h-5 w-5 text-white stroke-[1.8]" />
              <Zap className="absolute h-3 w-3 text-cyan-300 fill-cyan-300 drop-shadow-[0_0_6px_rgba(34,211,238,0.9)]" />
            </div>
            <h1 className="text-xl font-bold tracking-tight text-white">
              {isLogin
                ? isRtl
                  ? "مرحباً بك مجدداً"
                  : "Welcome back"
                : isRtl
                ? "إنشاء حساب جديد"
                : "Create an account"}
            </h1>
            <p className="mt-1.5 text-xs text-slate-300 leading-relaxed">
              {isLogin
                ? isRtl
                  ? "أدخل بياناتك للمتابعة إلى لوحة القيادة"
                  : "Enter your credentials to continue to your dashboard"
                : isRtl
                ? "أنشئ حساباً جديداً للوصول إلى بيئة المراقبة"
                : "Create a new account to access the monitoring suite"}
            </p>
          </div>

          {/* Frosted Segmented Control Switcher */}
          <div className="grid grid-cols-2 p-1 rounded-xl glass-well mb-6">
            <button
              type="button"
              onClick={() => {
                setIsLogin(true);
                setError(null);
              }}
              className={`rounded-lg py-1.5 text-xs transition-all ${
                isLogin
                  ? "bg-white/[0.14] text-white font-semibold shadow-[0_2px_10px_rgba(0,0,0,0.4),inset_0_1px_0_0_rgba(255,255,255,0.2)] border border-indigo-300/40"
                  : "text-slate-300 hover:text-white border border-transparent"
              }`}
            >
              {t.signIn}
            </button>
            <button
              type="button"
              onClick={() => {
                setIsLogin(false);
                setError(null);
              }}
              className={`rounded-lg py-1.5 text-xs transition-all ${
                !isLogin
                  ? "bg-white/[0.14] text-white font-semibold shadow-[0_2px_10px_rgba(0,0,0,0.4),inset_0_1px_0_0_rgba(255,255,255,0.2)] border border-indigo-300/40"
                  : "text-slate-300 hover:text-white border border-transparent"
              }`}
            >
              {t.signUp}
            </button>
          </div>

          {/* Auth Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {!isLogin && (
              <div>
                <label htmlFor="login-name" className="block text-xs font-medium text-slate-200 mb-1.5">
                  {t.name}
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 start-0 flex items-center ps-3 pointer-events-none text-slate-400">
                    <UserIcon className="h-4 w-4" />
                  </div>
                  <input
                    id="login-name"
                    type="text"
                    required
                    autoComplete="name"
                    placeholder={isRtl ? "مثال: أحمد المنصور" : "e.g. Alex Morgan"}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl glass-well ps-9 pe-3.5 py-2.5 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-cyan-400/70 focus:ring-2 focus:ring-cyan-400/25 transition-all"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="login-email" className="block text-xs font-medium text-slate-200 mb-1.5">
                {t.email}
              </label>
              <div className="relative" dir="ltr">
                <div className="absolute inset-y-0 start-0 flex items-center ps-3 pointer-events-none text-slate-400">
                  <Mail className="h-4 w-4" />
                </div>
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="name@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl glass-well ps-9 pe-3.5 py-2.5 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-cyan-400/70 focus:ring-2 focus:ring-cyan-400/25 transition-all"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="login-password" className="text-xs font-medium text-slate-200">
                  {t.password}
                </label>
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="text-[11px] text-slate-300 hover:text-cyan-300 transition-colors flex items-center gap-1"
                >
                  {showPassword ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                  <span>
                    {showPassword ? (isRtl ? "إخفاء" : "Hide") : isRtl ? "إظهار" : "Show"}
                  </span>
                </button>
              </div>
              <div className="relative" dir="ltr">
                <div className="absolute inset-y-0 start-0 flex items-center ps-3 pointer-events-none text-slate-400">
                  <Lock className="h-4 w-4" />
                </div>
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete={isLogin ? "current-password" : "new-password"}
                  placeholder="••••••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl glass-well ps-9 pe-3.5 py-2.5 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-cyan-400/70 focus:ring-2 focus:ring-cyan-400/25 transition-all"
                />
              </div>
            </div>

            {error && (
              <div role="alert" className="rounded-xl border border-rose-400/40 bg-rose-500/15 backdrop-blur-md p-3 text-xs text-rose-200 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-300" />
                <span>{error}</span>
              </div>
            )}

            {/* Chromatic Gradient Primary Button */}
            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-400 hover:to-violet-500 text-white font-semibold py-2.5 px-4 text-sm border border-white/25 transition-all duration-150 shadow-[0_10px_28px_-6px_rgba(99,102,241,0.6),inset_0_1px_0_0_rgba(255,255,255,0.28)] active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin text-white" />
                  <span>{isRtl ? "جاري المصادقة..." : "Authenticating..."}</span>
                </>
              ) : (
                <>
                  <span>{isLogin ? t.signIn : t.signUp}</span>
                  {isRtl ? <ArrowLeft className="h-4 w-4" /> : <ArrowRight className="h-4 w-4" />}
                </>
              )}
            </button>
          </form>
        </div>
      </main>

      {/* Clean Minimalist Frosted Glass Footer */}
      <footer className="w-full p-4 sm:p-6 text-center relative z-20">
        <p className="inline-flex items-center justify-center gap-2 rounded-full glass-pill px-4 py-1.5 text-xs text-slate-200">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
          <span>
            {isRtl
              ? "لوحة تحكم ProjectOS • مراقبة لينكس ومحرك الـ APIs الآلي"
              : "ProjectOS Cloud Console • Linux Telemetry & Auto-API Engine"}
          </span>
        </p>
      </footer>
    </div>
  );
}
