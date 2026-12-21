"use client";

import { Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/Modal";
import { ShimmerBlock, ShimmerStatus } from "@/components/Shimmer";
import { Language, translations } from "@/lib/i18n";

interface Props {
  lang: Language;
  isOpen: boolean;
  onClose: () => void;
}

interface AlertConfig {
  telegramChatId: string | null;
  telegramBotTokenConfigured: boolean;
  discordWebhookConfigured: boolean;
  isTelegramEnabled: boolean;
  isDiscordEnabled: boolean;
  cpuThreshold: number;
}

function draftFrom(config: AlertConfig) {
  return {
    telegramBotToken: "",
    telegramChatId: config.telegramChatId ?? "",
    discordWebhook: "",
    isTelegramEnabled: config.isTelegramEnabled,
    isDiscordEnabled: config.isDiscordEnabled,
    removeToken: false,
    removeWebhook: false,
  };
}

const copy = {
  ar: {
    close: "إغلاق إعدادات التنبيهات",
    description: "اضبط قنوات تيليجرام وديسكورد واختبر وصول رسائلها.",
    loading: "جارٍ تحميل إعدادات التنبيهات…",
    loadError: "تعذّر تحميل إعدادات التنبيهات.",
    retry: "إعادة المحاولة",
    enableTelegram: "تفعيل تيليجرام",
    enableDiscord: "تفعيل ديسكورد",
    keepCredential: "بيانات الاعتماد محفوظة. اترك الحقل فارغًا للاحتفاظ بها.",
    removeToken: "إزالة رمز البوت المحفوظ عند الحفظ",
    removeWebhook: "إزالة رابط Webhook المحفوظ عند الحفظ",
    sending: "جارٍ إرسال التنبيه…",
    saving: "جارٍ حفظ الإعدادات…",
    saved: "تم حفظ إعدادات التنبيهات.",
    saveError: "تعذّر حفظ الإعدادات. راجع بيانات القنوات وأعد المحاولة.",
    noChannels: "فعّل قناة واحدة على الأقل لإرسال تنبيه تجريبي.",
    sent: "تم الإرسال",
    failed: "تعذّر الإرسال",
  },
  en: {
    close: "Close alert settings",
    description: "Configure Telegram and Discord channels and test delivery.",
    loading: "Loading alert settings…",
    loadError: "Could not load alert settings.",
    retry: "Retry",
    enableTelegram: "Enable Telegram",
    enableDiscord: "Enable Discord",
    keepCredential: "A credential is saved. Leave this field blank to keep it.",
    removeToken: "Remove the saved bot token on save",
    removeWebhook: "Remove the saved webhook on save",
    sending: "Sending test alert…",
    saving: "Saving settings…",
    saved: "Alert settings were saved.",
    saveError: "Could not save settings. Check the channel details and retry.",
    noChannels: "Enable at least one channel to send a test alert.",
    sent: "Sent",
    failed: "Delivery failed",
  },
};

const inputClass = "min-h-11 w-full rounded-lg border border-cyber-border bg-cyber-dark px-3 text-base text-white hover:border-slate-500 disabled:opacity-60";
const outlineButton = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-cyber-border px-3 text-sm font-medium text-slate-200 hover:border-cyber-glow hover:text-white disabled:opacity-60";

export function AlertSettingsModal({ lang, isOpen, onClose }: Props) {
  if (!isOpen) return null;

  return (
    <Modal
      title={translations[lang].settings}
      description={copy[lang].description}
      onClose={onClose}
      closeLabel={copy[lang].close}
    >
      <AlertSettingsForm lang={lang} />
    </Modal>
  );
}

function AlertSettingsForm({ lang }: { lang: Language }) {
  const t = translations[lang];
  const labels = copy[lang];
  const formRef = useRef<HTMLFormElement>(null);
  const [config, setConfig] = useState<AlertConfig | null>(null);
  const [draft, setDraft] = useState<ReturnType<typeof draftFrom> | null>(null);
  const [loadError, setLoadError] = useState<number | null>(null);
  const [retry, setRetry] = useState(0);
  const [pending, setPending] = useState<"save" | "test" | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; tone: "success" | "warning" | "error" } | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function loadSettings() {
      try {
        const response = await fetch("/api/v1/monitoring/alerts", { signal: controller.signal, cache: "no-store" });
        if (controller.signal.aborted) return;
        if (!response.ok) {
          setLoadError(response.status);
          return;
        }

        const result: { success?: boolean; config?: AlertConfig } = await response.json();
        if (controller.signal.aborted) return;
        if (!result.success || !result.config) {
          setLoadError(response.status);
          return;
        }

        setConfig(result.config);
        setDraft(draftFrom(result.config));
      } catch {
        if (!controller.signal.aborted) setLoadError(0);
      }
    }

    void loadSettings();
    return () => controller.abort();
  }, [retry]);

  function errorMessage(status: number, fallback: string) {
    if (status === 401) return t.loginRequired;
    if (status === 403) return t.permissionDenied;
    return fallback;
  }

  if (loadError !== null) {
    return (
      <div className="space-y-3">
        <p role="alert" className="text-sm text-rose-300">{errorMessage(loadError, labels.loadError)}</p>
        <button
          type="button"
          onClick={() => {
            setLoadError(null);
            setRetry((attempt) => attempt + 1);
          }}
          className={outlineButton}
        >
          {labels.retry}
        </button>
      </div>
    );
  }

  if (!config || !draft)
    return (
      <ShimmerStatus label={labels.loading} className="space-y-4 py-2">
        <ShimmerBlock className="h-11 w-full rounded-lg" />
        <ShimmerBlock className="h-11 w-full rounded-lg" />
        <ShimmerBlock className="h-11 w-full rounded-lg" />
        <div className="flex gap-2">
          <ShimmerBlock className="h-10 w-28 rounded-lg" />
          <ShimmerBlock className="h-10 w-28 rounded-lg" />
        </div>
      </ShimmerStatus>
    );

  const settings = config;
  const values = draft;

  async function submit(action: "save" | "test") {
    if (pending) return;
    if (action === "test") {
      if (!values.isTelegramEnabled && !values.isDiscordEnabled) {
        setFeedback({ tone: "error", text: labels.noChannels });
        return;
      }
      if (!formRef.current?.reportValidity()) return;
    }

    setPending(action);
    setFeedback(null);
    const failureMessage = action === "save" ? labels.saveError : t.alertSentFailed;

    try {
      const response = await fetch("/api/v1/monitoring/alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: action === "test" ? "TEST_ALERT" : undefined,
          telegramBotToken: values.removeToken ? null : values.telegramBotToken.trim() || undefined,
          telegramChatId: values.telegramChatId.trim(),
          discordWebhook: values.removeWebhook ? null : values.discordWebhook.trim() || undefined,
          isTelegramEnabled: values.isTelegramEnabled,
          isDiscordEnabled: values.isDiscordEnabled,
          cpuThreshold: settings.cpuThreshold,
        }),
      });

      if (!response.ok) {
        setFeedback({ tone: "error", text: errorMessage(response.status, failureMessage) });
        return;
      }

      const result: { success?: boolean; config?: AlertConfig; telegram?: boolean; discord?: boolean } = await response.json();
      if (!result.success) {
        setFeedback({ tone: "error", text: failureMessage });
        return;
      }

      if (action === "save") {
        if (!result.config) {
          setFeedback({ tone: "error", text: failureMessage });
          return;
        }
        setConfig(result.config);
        setDraft(draftFrom(result.config));
        setFeedback({ tone: "success", text: labels.saved });
      } else {
        const channels = [
          ...(values.isTelegramEnabled ? [{ name: "Telegram", sent: result.telegram === true }] : []),
          ...(values.isDiscordEnabled ? [{ name: "Discord", sent: result.discord === true }] : []),
        ];
        const sent = channels.filter((channel) => channel.sent).length;
        setFeedback({
          tone: sent === channels.length ? "success" : sent > 0 ? "warning" : "error",
          text: channels.map((channel) => channel.name + " · " + (channel.sent ? labels.sent : labels.failed)).join(" / "),
        });
      }
    } catch {
      setFeedback({ tone: "error", text: failureMessage });
    } finally {
      setPending(null);
    }
  }

  return (
    <form
      ref={formRef}
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit("save");
      }}
    >
      <fieldset disabled={pending !== null} className="min-w-0 space-y-2 rounded-xl border border-cyber-border bg-cyber-card/60 p-3 sm:p-4">
        <legend className="px-1 text-sm font-semibold text-white">{t.telegramAlerts}</legend>
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-slate-200">
          <input
            name="telegram-enabled"
            type="checkbox"
            checked={draft.isTelegramEnabled}
            onChange={(event) => setDraft({ ...draft, isTelegramEnabled: event.target.checked, removeToken: false })}
            className="h-4 w-4 accent-cyber-glow"
          />
          {labels.enableTelegram}
        </label>
        <label className="block space-y-1.5 text-sm font-medium text-slate-200">
          <span>{t.botToken}</span>
          <input
            name="telegram-bot-token"
            type="password"
            autoComplete="off"
            spellCheck={false}
            dir="ltr"
            value={draft.telegramBotToken}
            onChange={(event) => setDraft({ ...draft, telegramBotToken: event.target.value })}
            required={draft.isTelegramEnabled && !config.telegramBotTokenConfigured}
            disabled={draft.removeToken}
            aria-describedby={config.telegramBotTokenConfigured && !draft.removeToken ? "telegram-token-hint" : undefined}
            className={inputClass}
          />
        </label>
        {config.telegramBotTokenConfigured && !draft.removeToken && (
          <p id="telegram-token-hint" className="text-xs text-slate-400">{labels.keepCredential}</p>
        )}
        {config.telegramBotTokenConfigured && !draft.isTelegramEnabled && (
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-slate-300">
            <input
              name="remove-telegram-token"
              type="checkbox"
              checked={draft.removeToken}
              onChange={(event) => setDraft({ ...draft, removeToken: event.target.checked, telegramBotToken: "" })}
              className="h-4 w-4 shrink-0 accent-cyber-glow"
            />
            {labels.removeToken}
          </label>
        )}
        <label className="block space-y-1.5 text-sm font-medium text-slate-200">
          <span>{t.chatId}</span>
          <input
            name="telegram-chat-id"
            autoComplete="off"
            spellCheck={false}
            dir="ltr"
            value={draft.telegramChatId}
            onChange={(event) => setDraft({ ...draft, telegramChatId: event.target.value })}
            required={draft.isTelegramEnabled}
            className={inputClass}
          />
        </label>
      </fieldset>

      <fieldset disabled={pending !== null} className="min-w-0 space-y-2 rounded-xl border border-cyber-border bg-cyber-card/60 p-3 sm:p-4">
        <legend className="px-1 text-sm font-semibold text-white">{t.discordAlerts}</legend>
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-slate-200">
          <input
            name="discord-enabled"
            type="checkbox"
            checked={draft.isDiscordEnabled}
            onChange={(event) => setDraft({ ...draft, isDiscordEnabled: event.target.checked, removeWebhook: false })}
            className="h-4 w-4 accent-cyber-glow"
          />
          {labels.enableDiscord}
        </label>
        <label className="block space-y-1.5 text-sm font-medium text-slate-200">
          <span>{t.webhookURL}</span>
          <input
            name="discord-webhook"
            type="password"
            autoComplete="off"
            spellCheck={false}
            dir="ltr"
            value={draft.discordWebhook}
            onChange={(event) => setDraft({ ...draft, discordWebhook: event.target.value })}
            required={draft.isDiscordEnabled && !config.discordWebhookConfigured}
            disabled={draft.removeWebhook}
            aria-describedby={config.discordWebhookConfigured && !draft.removeWebhook ? "discord-webhook-hint" : undefined}
            className={inputClass}
          />
        </label>
        {config.discordWebhookConfigured && !draft.removeWebhook && (
          <p id="discord-webhook-hint" className="text-xs text-slate-400">{labels.keepCredential}</p>
        )}
        {config.discordWebhookConfigured && !draft.isDiscordEnabled && (
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-slate-300">
            <input
              name="remove-discord-webhook"
              type="checkbox"
              checked={draft.removeWebhook}
              onChange={(event) => setDraft({ ...draft, removeWebhook: event.target.checked, discordWebhook: "" })}
              className="h-4 w-4 shrink-0 accent-cyber-glow"
            />
            {labels.removeWebhook}
          </label>
        )}
      </fieldset>

      {feedback && (
        <p
          role={feedback.tone === "error" ? "alert" : "status"}
          className={"rounded-lg border p-3 text-sm " + (feedback.tone === "success"
            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
            : feedback.tone === "warning"
              ? "border-amber-500/30 bg-amber-500/10 text-amber-100"
              : "border-rose-500/30 bg-rose-500/10 text-rose-200")}
        >
          {feedback.text}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={() => void submit("test")} disabled={pending !== null} className={outlineButton}>
          <Send className="h-4 w-4 shrink-0" aria-hidden="true" />
          {pending === "test" ? labels.sending : t.testAlert}
        </button>
        <button
          type="submit"
          disabled={pending !== null}
          className="min-h-11 rounded-lg bg-sky-700 px-4 text-sm font-semibold text-white hover:bg-sky-600 disabled:opacity-60"
        >
          {pending === "save" ? labels.saving : t.saveSettings}
        </button>
      </div>
    </form>
  );
}
