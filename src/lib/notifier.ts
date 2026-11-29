import { prisma } from "./db";

const DISCORD_ALLOWED_HOSTS = new Set([
  "discord.com",
  "discordapp.com",
  "ptb.discord.com",
  "canary.discord.com",
]);

/**
 * Validates outbound Discord webhook URLs to prevent SSRF attacks against private IPs or arbitrary hosts.
 */
export function validateDiscordWebhookUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("Invalid Discord webhook URL format");
  }

  if (parsed.protocol !== "https:") {
    throw new Error("Discord webhook URL must use HTTPS");
  }

  if (parsed.username || parsed.password) {
    throw new Error("Webhook URL must not contain embedded credentials");
  }

  const host = parsed.hostname.toLowerCase();
  if (!DISCORD_ALLOWED_HOSTS.has(host)) {
    throw new Error("Webhook host must be an official discord.com / discordapp.com endpoint");
  }

  if (!parsed.pathname.startsWith("/api/webhooks/")) {
    throw new Error("Webhook path must point to /api/webhooks/");
  }

  return parsed.toString();
}

export function validateTelegramToken(token: string): string {
  const cleaned = token.trim();
  if (!/^\d+:[A-Za-z0-9_-]{20,}$/.test(cleaned)) {
    throw new Error("Invalid Telegram bot token format");
  }
  return cleaned;
}

export function validateTelegramChatId(chatId: string): string {
  const cleaned = chatId.trim();
  if (!/^-?\d+$|^@[A-Za-z0-9_]{5,}$/.test(cleaned)) {
    throw new Error("Invalid Telegram chat ID format");
  }
  return cleaned;
}

export async function sendTelegramAlert(
  message: string,
  overrideConfig?: { botToken?: string | null; chatId?: string | null }
): Promise<boolean> {
  try {
    const config = await prisma.alertConfig.findUnique({
      where: { id: "default" },
    });

    const rawToken = overrideConfig?.botToken || config?.telegramBotToken;
    const rawChatId = overrideConfig?.chatId || config?.telegramChatId;
    const enabled = overrideConfig?.botToken ? true : Boolean(config?.isTelegramEnabled);

    if (!rawToken || !rawChatId || !enabled) {
      return false;
    }

    const safeToken = validateTelegramToken(rawToken);
    const safeChatId = validateTelegramChatId(rawChatId);

    const url = `https://api.telegram.org/bot${safeToken}/sendMessage`;
    const res = await fetch(url, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: safeChatId,
        text: `[ProjectOS 360° Alert]\n\n${message}`,
      }),
    });

    return res.ok;
  } catch (err) {
    console.error("Failed to dispatch Telegram alert:", err);
    return false;
  }
}

export async function sendDiscordAlert(
  title: string,
  description: string,
  level: "info" | "warn" | "error" = "info",
  overrideConfig?: { webhookUrl?: string | null }
): Promise<boolean> {
  try {
    const config = await prisma.alertConfig.findUnique({
      where: { id: "default" },
    });

    const rawWebhook = overrideConfig?.webhookUrl || config?.discordWebhook;
    const enabled = overrideConfig?.webhookUrl ? true : Boolean(config?.isDiscordEnabled);

    if (!rawWebhook || !enabled) {
      return false;
    }

    const safeWebhook = validateDiscordWebhookUrl(rawWebhook);

    const colors = {
      info: 3447003,
      warn: 16776960,
      error: 15158332,
    };

    const res = await fetch(safeWebhook, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        embeds: [
          {
            title: `🛡️ ${title}`,
            description,
            color: colors[level],
            timestamp: new Date().toISOString(),
            footer: { text: "ProjectOS Observability Engine" },
          },
        ],
      }),
    });

    return res.ok;
  } catch (err) {
    console.error("Failed to dispatch Discord alert:", err);
    return false;
  }
}
