"use client";

import React, { useState, useEffect } from "react";
import { Language, translations } from "@/lib/i18n";
import { AlertSettings } from "@/types";
import { authHeaders } from "@/lib/client-auth";
import { X, Send, CheckCircle2, AlertTriangle, ShieldCheck } from "lucide-react";

interface Props {
  lang: Language;
  isOpen: boolean;
  onClose: () => void;
}

export function AlertSettingsModal({ lang, isOpen, onClose }: Props) {
  const t = translations[lang];
  const isRtl = lang === "ar";
  const [settings, setSettings] = useState<AlertSettings>({
    telegramBotToken: "",
    telegramChatId: "",
    discordWebhook: "",
    isTelegramEnabled: false,
    isDiscordEnabled: false,
    cpuThreshold: 85,
  });
  const [testing, setTesting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ text: string; ok: boolean } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    fetch("/api/v1/monitoring/alerts", {
      headers: authHeaders(),
    })
      .then((r) => r.json())
      .then((data) => {
        if (data.config) {
          setSettings({
            telegramBotToken: data.config.telegramBotToken || "",
            telegramChatId: data.config.telegramChatId || "",
            discordWebhook: data.config.discordWebhook || "",
            isTelegramEnabled: data.config.isTelegramEnabled || false,
            isDiscordEnabled: data.config.isDiscordEnabled || false,
            cpuThreshold: data.config.cpuThreshold || 85,
          });
        }
      })
      .catch(() => {});

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !testing) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, testing, onClose]);

  if (!isOpen) return null;

  const handleSave = async () => {
    try {
      const res = await fetch("/api/v1/monitoring/alerts", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(settings),
      });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        setStatusMsg({ text: t.saveSettings + " - OK!", ok: true });
        setTimeout(() => setStatusMsg(null), 3000);
      } else {
        setStatusMsg({
          text: data?.error || (isRtl ? "تعذر حفظ الإعدادات" : "Error saving settings"),
          ok: false,
        });
      }
    } catch {
      setStatusMsg({
        text: isRtl ? "تعذر حفظ الإعدادات" : "Error saving settings",
        ok: false,
      });
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/v1/monitoring/alerts", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ ...settings, action: "TEST_ALERT" }),
      });
      const data = await res.json();
      if (res.ok && (data.telegram || data.discord)) {
        setStatusMsg({ text: t.alertSentSuccess, ok: true });
      } else {
        setStatusMsg({ text: data?.error || t.alertSentFailed, ok: false });
      }
    } catch {
      setStatusMsg({ text: t.alertSentFailed, ok: false });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div
      dir={isRtl ? "rtl" : "ltr"}
      role="dialog"
      aria-modal="true"
      aria-labelledby="alert-settings-title"
      onClick={() => !testing && onClose()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-lg p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-3xl glass-modal border-gradient p-6 space-y-5 relative overflow-hidden"
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-300/70 to-transparent" />

        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-white/[0.12] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500/25 to-cyan-500/20 border border-white/[0.2] text-cyan-200">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <h3 id="alert-settings-title" className="text-lg font-bold text-white tracking-tight">{t.settings}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.cancel || "Close"}
            className="rounded-lg p-1.5 text-slate-300 hover:text-white hover:bg-white/[0.1] transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Telegram Glass Card */}
        <div className="space-y-3 rounded-2xl glass-card p-4">
          <div className="flex items-center justify-between">
            <label htmlFor="toggle-telegram" className="text-sm font-semibold text-white cursor-pointer">
              {t.telegramAlerts}
            </label>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                id="toggle-telegram"
                type="checkbox"
                checked={settings.isTelegramEnabled}
                onChange={(e) => setSettings({ ...settings, isTelegramEnabled: e.target.checked })}
                className="sr-only peer"
              />
              <span
                aria-hidden="true"
                className={`inline-flex h-5 w-9 shrink-0 items-center rounded-full border p-0.5 transition-all duration-200 peer-focus-visible:ring-2 peer-focus-visible:ring-cyan-400/70 ${
                  settings.isTelegramEnabled
                    ? "bg-gradient-to-r from-cyan-500 to-indigo-500 border-cyan-300/60 shadow-[0_0_12px_-2px_rgba(34,211,238,0.55)]"
                    : "bg-white/[0.1] border-white/[0.18]"
                }`}
              >
                <span
                  className={`h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-all duration-200 ${
                    settings.isTelegramEnabled ? "ms-4" : "ms-0"
                  }`}
                />
              </span>
            </label>
          </div>
          <input
            type="text"
            dir="ltr"
            aria-label={t.botToken}
            placeholder={t.botToken}
            value={settings.telegramBotToken}
            onChange={(e) => setSettings({ ...settings, telegramBotToken: e.target.value })}
            className="w-full rounded-xl glass-well px-3.5 py-2 text-sm font-mono text-white placeholder-slate-400 focus:border-cyan-400/70 focus:ring-2 focus:ring-cyan-400/25 focus:outline-none transition-all"
          />
          <input
            type="text"
            dir="ltr"
            aria-label={t.chatId}
            placeholder={t.chatId}
            value={settings.telegramChatId}
            onChange={(e) => setSettings({ ...settings, telegramChatId: e.target.value })}
            className="w-full rounded-xl glass-well px-3.5 py-2 text-sm font-mono text-white placeholder-slate-400 focus:border-cyan-400/70 focus:ring-2 focus:ring-cyan-400/25 focus:outline-none transition-all"
          />
        </div>

        {/* Discord Glass Card */}
        <div className="space-y-3 rounded-2xl glass-card p-4">
          <div className="flex items-center justify-between">
            <label htmlFor="toggle-discord" className="text-sm font-semibold text-white cursor-pointer">
              {t.discordAlerts}
            </label>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                id="toggle-discord"
                type="checkbox"
                checked={settings.isDiscordEnabled}
                onChange={(e) => setSettings({ ...settings, isDiscordEnabled: e.target.checked })}
                className="sr-only peer"
              />
              <span
                aria-hidden="true"
                className={`inline-flex h-5 w-9 shrink-0 items-center rounded-full border p-0.5 transition-all duration-200 peer-focus-visible:ring-2 peer-focus-visible:ring-cyan-400/70 ${
                  settings.isDiscordEnabled
                    ? "bg-gradient-to-r from-cyan-500 to-indigo-500 border-cyan-300/60 shadow-[0_0_12px_-2px_rgba(34,211,238,0.55)]"
                    : "bg-white/[0.1] border-white/[0.18]"
                }`}
              >
                <span
                  className={`h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-all duration-200 ${
                    settings.isDiscordEnabled ? "ms-4" : "ms-0"
                  }`}
                />
              </span>
            </label>
          </div>
          <input
            type="text"
            dir="ltr"
            aria-label={t.webhookURL}
            placeholder={t.webhookURL}
            value={settings.discordWebhook}
            onChange={(e) => setSettings({ ...settings, discordWebhook: e.target.value })}
            className="w-full rounded-xl glass-well px-3.5 py-2 text-sm font-mono text-white placeholder-slate-400 focus:border-cyan-400/70 focus:ring-2 focus:ring-cyan-400/25 focus:outline-none transition-all"
          />
        </div>

        {/* CPU Alert Threshold */}
        <div className="space-y-2.5 rounded-2xl glass-card p-4">
          <div className="flex items-center justify-between">
            <label htmlFor="cpu-threshold-range" className="text-sm font-semibold text-white">
              {t.cpuAlertThreshold}
            </label>
            <span className="rounded-md border border-cyan-400/35 bg-cyan-500/15 px-2 py-0.5 font-mono text-xs font-bold tabular-nums text-cyan-200">
              {settings.cpuThreshold}%
            </span>
          </div>
          <div className="flex items-center gap-3">
            <input
              id="cpu-threshold-range"
              type="range"
              min={10}
              max={100}
              value={settings.cpuThreshold}
              onChange={(e) => setSettings({ ...settings, cpuThreshold: Number(e.target.value) })}
              className="flex-1 accent-cyan-400 cursor-pointer"
            />
            <input
              type="number"
              aria-label={t.cpuAlertThreshold}
              min={10}
              max={100}
              value={settings.cpuThreshold}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                const clamped = Number.isNaN(parsed) ? 85 : Math.min(100, Math.max(10, parsed));
                setSettings({ ...settings, cpuThreshold: clamped });
              }}
              className="w-20 rounded-xl glass-well px-2.5 py-1.5 text-center font-mono text-xs font-semibold tabular-nums text-white focus:border-cyan-400/70 focus:ring-2 focus:ring-cyan-400/25 focus:outline-none transition-all"
            />
          </div>
        </div>

        {/* Status Message */}
        {statusMsg && (
          <div
            role="status"
            className={`flex items-center gap-2 rounded-xl p-3 text-xs font-medium backdrop-blur-md ${
              statusMsg.ok
                ? "bg-emerald-500/15 text-emerald-200 border border-emerald-400/35"
                : "bg-rose-500/15 text-rose-200 border border-rose-400/35"
            }`}
          >
            {statusMsg.ok ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-300 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-rose-300 shrink-0" />
            )}
            <span>{statusMsg.text}</span>
          </div>
        )}

        {/* Actions */}
        <div className="flex items-center justify-end gap-3 pt-2 border-t border-white/[0.12]">
          <button
            type="button"
            onClick={handleTest}
            disabled={testing}
            className="flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 backdrop-blur-md px-4 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 transition-all disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{testing ? (isRtl ? "جاري الإرسال..." : "Sending...") : t.testAlert}</span>
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-400 hover:to-violet-500 px-5 py-2 text-xs font-bold text-white border border-white/25 shadow-[0_6px_22px_-4px_rgba(99,102,241,0.55)] transition-all"
          >
            {t.saveSettings}
          </button>
        </div>
      </div>
    </div>
  );
}
