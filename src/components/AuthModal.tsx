"use client";

import React, { useState, useEffect } from "react";
import { Language, translations } from "@/lib/i18n";
import { saveAuthToken } from "@/lib/client-auth";
import { User } from "@/types";
import {
  X,
  Lock,
  Mail,
  User as UserIcon,
  Shield,
  ArrowRight,
  ArrowLeft,
  Eye,
  EyeOff,
  AlertTriangle,
  Loader2,
} from "lucide-react";

interface Props {
  lang: Language;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (user: User) => void;
}

export function AuthModal({ lang, isOpen, onClose, onSuccess }: Props) {
  const t = translations[lang];
  const isRtl = lang === "ar";
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !loading) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, loading, onClose]);

  if (!isOpen) return null;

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
            (isRtl ? "فشلت المصادقة. يرجى التحقق من البيانات." : "Authentication failed")
        );
        return;
      }

      saveAuthToken(data.token);
      onSuccess(data.user);
      onClose();
    } catch (err: any) {
      setError(err?.message || (isRtl ? "خطأ في الشبكة" : "Network error"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      dir={isRtl ? "rtl" : "ltr"}
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={() => !loading && onClose()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-lg p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl glass-modal border-gradient p-6 sm:p-8 relative overflow-hidden"
      >
        {/* Top Hairline Indigo-Cyan Shimmer */}
        <div
          className="absolute top-0 inset-x-0 h-px"
          style={{
            background:
              "linear-gradient(90deg, transparent 0%, rgba(129,140,248,0.9) 35%, rgba(34,211,238,0.85) 65%, transparent 100%)",
          }}
        />

        <div className="flex items-center justify-between pb-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500/25 to-cyan-500/20 border border-white/[0.2] text-white shadow-[0_0_18px_-4px_rgba(99,102,241,0.45)]">
              <Shield className="h-[18px] w-[18px]" />
            </div>
            <h2 id="auth-modal-title" className="text-lg font-bold tracking-tight text-white">
              {isLogin ? t.signIn : t.signUp}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-300 hover:text-white hover:bg-white/[0.1] transition-colors"
            aria-label={t.cancel}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Frosted Segmented Tab Switcher */}
        <div className="grid grid-cols-2 rounded-xl glass-well p-1 text-xs font-medium mb-6">
          <button
            type="button"
            onClick={() => {
              setIsLogin(true);
              setError(null);
            }}
            className={`rounded-lg py-2 transition-all ${
              isLogin
                ? "bg-white/[0.14] text-white font-semibold border border-indigo-300/40 shadow-[0_2px_10px_rgba(0,0,0,0.4),inset_0_1px_0_0_rgba(255,255,255,0.18)]"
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
            className={`rounded-lg py-2 transition-all ${
              !isLogin
                ? "bg-white/[0.14] text-white font-semibold border border-indigo-300/40 shadow-[0_2px_10px_rgba(0,0,0,0.4),inset_0_1px_0_0_rgba(255,255,255,0.18)]"
                : "text-slate-300 hover:text-white border border-transparent"
            }`}
          >
            {t.signUp}
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {!isLogin && (
            <div>
              <label htmlFor="modal-auth-name" className="block text-xs font-medium text-slate-200 mb-1.5">
                {t.name}
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 start-0 flex items-center ps-3 pointer-events-none text-slate-400">
                  <UserIcon className="h-4 w-4" />
                </div>
                <input
                  id="modal-auth-name"
                  type="text"
                  required
                  autoComplete="name"
                  placeholder={isRtl ? "مثال: أحمد المنصور" : "e.g. Alex Morgan"}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl glass-well ps-9 pe-3 py-2.5 text-sm text-white placeholder-slate-400 focus:border-cyan-400/70 focus:ring-2 focus:ring-cyan-400/25 focus:outline-none transition-all"
                />
              </div>
            </div>
          )}

          <div>
            <label htmlFor="modal-auth-email" className="block text-xs font-medium text-slate-200 mb-1.5">
              {t.email}
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 start-0 flex items-center ps-3 pointer-events-none text-slate-400">
                <Mail className="h-4 w-4" />
              </div>
              <input
                id="modal-auth-email"
                type="email"
                required
                autoComplete="email"
                placeholder="name@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl glass-well ps-9 pe-3 py-2.5 text-sm text-white placeholder-slate-400 focus:border-cyan-400/70 focus:ring-2 focus:ring-cyan-400/25 focus:outline-none transition-all"
              />
            </div>
          </div>

          <div>
            <label htmlFor="modal-auth-password" className="block text-xs font-medium text-slate-200 mb-1.5">
              {t.password}
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 start-0 flex items-center ps-3 pointer-events-none text-slate-400">
                <Lock className="h-4 w-4" />
              </div>
              <input
                id="modal-auth-password"
                type={showPassword ? "text" : "password"}
                required
                autoComplete={isLogin ? "current-password" : "new-password"}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl glass-well ps-9 pe-9 py-2.5 text-sm text-white placeholder-slate-400 focus:border-cyan-400/70 focus:ring-2 focus:ring-cyan-400/25 focus:outline-none transition-all"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute inset-y-0 end-0 flex items-center pe-3 text-slate-400 hover:text-cyan-300 transition-colors"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div role="alert" className="flex items-center gap-2 rounded-xl bg-rose-500/15 backdrop-blur-md border border-rose-400/35 p-3 text-xs text-rose-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-300" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-400 hover:to-violet-500 border border-white/25 py-2.5 px-4 text-sm font-semibold text-white shadow-[0_8px_24px_-6px_rgba(99,102,241,0.55),inset_0_1px_0_0_rgba(255,255,255,0.25)] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin text-white" />
            ) : (
              <>
                <span>{isLogin ? t.signIn : t.signUp}</span>
                {isRtl ? <ArrowLeft className="h-4 w-4" /> : <ArrowRight className="h-4 w-4" />}
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
