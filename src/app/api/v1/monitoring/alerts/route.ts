import { seal, savedSecret } from "@/lib/vault";
import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { isDiscordWebhook, isTelegramToken, sendDiscordAlert, sendTelegramAlert } from "@/lib/notifier";

const defaultSettings = {
  id: "default",
  telegramBotToken: null,
  telegramChatId: null,
  discordWebhook: null,
  isTelegramEnabled: false,
  isDiscordEnabled: false,
  cpuThreshold: 85,
  updatedAt: null,
};

async function getSettings() {
  const config = (await prisma.alertConfig.findUnique({ where: { id: defaultSettings.id } })) ?? defaultSettings;
  return {
    ...config,
    telegramBotToken: savedSecret(config.telegramBotToken, "telegram"),
    discordWebhook: savedSecret(config.discordWebhook, "discord"),
  };
}

function redactSettings(settings: Awaited<ReturnType<typeof getSettings>>) {
  const { telegramBotToken, discordWebhook, ...safeSettings } = settings;
  return {
    ...safeSettings,
    telegramBotTokenConfigured: Boolean(telegramBotToken),
    discordWebhookConfigured: Boolean(discordWebhook),
  };
}

export async function GET(req: NextRequest) {
  try {
    const auth = await requireUser(req, "manage_alerts");
    if (auth.error) return auth.error;
    return NextResponse.json({ success: true, config: redactSettings(await getSettings()) });
  } catch {
    return NextResponse.json({ success: false, error: "Could not load alert settings" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireUser(req, "manage_alerts");
    if (auth.error) return auth.error;

    const input = await req.json();
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return NextResponse.json({ success: false, error: "Alert settings must be a JSON object" }, { status: 400 });
    }

    const {
      action,
      telegramBotToken,
      telegramChatId,
      discordWebhook,
      isTelegramEnabled,
      isDiscordEnabled,
      cpuThreshold,
    } = input;
    const changes = {
      telegramBotToken: telegramBotToken === "" ? undefined : telegramBotToken,
      telegramChatId: telegramChatId === "" ? null : telegramChatId,
      discordWebhook: discordWebhook === "" ? undefined : discordWebhook,
      isTelegramEnabled,
      isDiscordEnabled,
      cpuThreshold,
    };

    if (
      changes.telegramBotToken != null &&
      (typeof changes.telegramBotToken !== "string" || !isTelegramToken(changes.telegramBotToken))
    ) {
      return NextResponse.json({ success: false, error: "Invalid Telegram bot token" }, { status: 400 });
    }
    if (
      changes.telegramChatId != null &&
      (typeof changes.telegramChatId !== "string" || changes.telegramChatId.length > 100)
    ) {
      return NextResponse.json({ success: false, error: "Invalid Telegram chat ID" }, { status: 400 });
    }
    if (
      changes.discordWebhook != null &&
      (typeof changes.discordWebhook !== "string" ||
        changes.discordWebhook.length > 512 ||
        !isDiscordWebhook(changes.discordWebhook))
    ) {
      return NextResponse.json({ success: false, error: "Use a Discord HTTPS webhook URL" }, { status: 400 });
    }
    if (
      (isTelegramEnabled !== undefined && typeof isTelegramEnabled !== "boolean") ||
      (isDiscordEnabled !== undefined && typeof isDiscordEnabled !== "boolean")
    ) {
      return NextResponse.json({ success: false, error: "Alert channel switches must be booleans" }, { status: 400 });
    }
    if (cpuThreshold !== undefined && (!Number.isInteger(cpuThreshold) || cpuThreshold < 1 || cpuThreshold > 100)) {
      return NextResponse.json(
        { success: false, error: "CPU threshold must be an integer from 1 to 100" },
        { status: 400 },
      );
    }

    if (action === "TEST_ALERT") {
      const saved = await getSettings();
      const token = changes.telegramBotToken === undefined ? saved.telegramBotToken : changes.telegramBotToken;
      const chatId = changes.telegramChatId === undefined ? saved.telegramChatId : changes.telegramChatId;
      const webhook = changes.discordWebhook === undefined ? saved.discordWebhook : changes.discordWebhook;
      const [telegram, discord] = await Promise.all([
        (isTelegramEnabled ?? saved.isTelegramEnabled) && token && chatId
          ? sendTelegramAlert(token, chatId, "ProjectOS test alert")
          : false,
        (isDiscordEnabled ?? saved.isDiscordEnabled) && webhook
          ? sendDiscordAlert(webhook, "ProjectOS", "Test alert")
          : false,
      ]);

      return NextResponse.json({ success: true, telegram, discord });
    }

    if (changes.telegramBotToken) changes.telegramBotToken = seal(changes.telegramBotToken, "telegram");
    if (changes.discordWebhook) changes.discordWebhook = seal(changes.discordWebhook, "discord");
    const settings = await prisma.alertConfig.upsert({
      where: { id: defaultSettings.id },
      update: changes,
      create: { id: defaultSettings.id, ...changes },
    });
    return NextResponse.json({ success: true, config: redactSettings(settings) });
  } catch (error) {
    if (error instanceof SyntaxError) {
      return NextResponse.json({ success: false, error: "Invalid JSON" }, { status: 400 });
    }
    return NextResponse.json({ success: false, error: "Could not update alert settings" }, { status: 500 });
  }
}
