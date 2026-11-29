import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  sendTelegramAlert,
  sendDiscordAlert,
  validateDiscordWebhookUrl,
  validateTelegramToken,
  validateTelegramChatId,
} from "@/lib/notifier";
import { getCurrentUser, hasPermission } from "@/lib/auth";

function maskSecret(val?: string | null): string {
  if (!val) return "";
  if (val.length <= 8) return "••••••••";
  return `${val.slice(0, 4)}••••••••${val.slice(-4)}`;
}

function isMaskedPlaceholder(val?: string | null): boolean {
  return typeof val === "string" && val.includes("••••••••");
}

// GET current alert settings (requires manage_alerts permission & masks raw credentials)
export async function GET(req: NextRequest) {
  try {
    const [{ user }, usersCount] = await Promise.all([
      getCurrentUser(req),
      prisma.user.count(),
    ]);

    if (usersCount > 0) {
      if (!user) {
        return NextResponse.json(
          { success: false, error: "Authentication required" },
          { status: 401 }
        );
      }
      if (!hasPermission(user, "manage_alerts")) {
        return NextResponse.json(
          { success: false, error: "Access Denied: manage_alerts permission required" },
          { status: 403 }
        );
      }
    }

    let config = await prisma.alertConfig.findUnique({
      where: { id: "default" },
    });

    if (!config) {
      config = await prisma.alertConfig.create({
        data: { id: "default" },
      });
    }

    return NextResponse.json({
      success: true,
      config: {
        id: config.id,
        telegramBotToken: maskSecret(config.telegramBotToken),
        telegramChatId: config.telegramChatId || "",
        discordWebhook: maskSecret(config.discordWebhook),
        isTelegramEnabled: config.isTelegramEnabled,
        isDiscordEnabled: config.isDiscordEnabled,
        cpuThreshold: config.cpuThreshold,
        hasTelegramToken: Boolean(config.telegramBotToken),
        hasDiscordWebhook: Boolean(config.discordWebhook),
      },
    });
  } catch {
    return NextResponse.json({ success: false, error: "Failed to load alert settings" }, { status: 500 });
  }
}

// POST update settings or test alert (requires manage_alerts permission + SSRF protection)
export async function POST(req: NextRequest) {
  try {
    const [{ user }, usersCount] = await Promise.all([
      getCurrentUser(req),
      prisma.user.count(),
    ]);

    if (usersCount > 0) {
      if (!user) {
        return NextResponse.json(
          { success: false, error: "Authentication required to manage alerts" },
          { status: 401 }
        );
      }
      if (!hasPermission(user, "manage_alerts")) {
        return NextResponse.json(
          { success: false, error: "Access Denied: manage_alerts permission required" },
          { status: 403 }
        );
      }
    }

    const body = await req.json();
    const {
      action,
      telegramBotToken,
      telegramChatId,
      discordWebhook,
      isTelegramEnabled,
      isDiscordEnabled,
      cpuThreshold,
    } = body;

    const existingConfig = await prisma.alertConfig.findUnique({
      where: { id: "default" },
    });

    const resolvedTelegramToken = isMaskedPlaceholder(telegramBotToken)
      ? existingConfig?.telegramBotToken || ""
      : typeof telegramBotToken === "string"
      ? telegramBotToken.trim()
      : "";

    const resolvedDiscordWebhook = isMaskedPlaceholder(discordWebhook)
      ? existingConfig?.discordWebhook || ""
      : typeof discordWebhook === "string"
      ? discordWebhook.trim()
      : "";

    const resolvedChatId =
      typeof telegramChatId === "string" ? telegramChatId.trim() : "";

    // Validate outbound channels before testing or persisting
    if (resolvedTelegramToken) {
      validateTelegramToken(resolvedTelegramToken);
    }
    if (resolvedChatId) {
      validateTelegramChatId(resolvedChatId);
    }
    if (resolvedDiscordWebhook) {
      validateDiscordWebhookUrl(resolvedDiscordWebhook);
    }

    if (action === "TEST_ALERT") {
      let telegramSuccess = false;
      let discordSuccess = false;

      if (isTelegramEnabled && resolvedTelegramToken && resolvedChatId) {
        telegramSuccess = await sendTelegramAlert(
          "اختبار تنبيه تجريبي: نظام الرقابة 360° متصل وجاهز للعمل بنجاح! 🚀",
          { botToken: resolvedTelegramToken, chatId: resolvedChatId }
        );
      }

      if (isDiscordEnabled && resolvedDiscordWebhook) {
        discordSuccess = await sendDiscordAlert(
          "ProjectOS Monitoring Test",
          "Test Alert: 360° Observability engine is fully connected and operational! 🚀",
          "info",
          { webhookUrl: resolvedDiscordWebhook }
        );
      }

      return NextResponse.json({
        success: true,
        telegram: telegramSuccess,
        discord: discordSuccess,
      });
    }

    const safeCpuThreshold = Math.min(100, Math.max(10, Number(cpuThreshold) || 85));

    const updated = await prisma.alertConfig.upsert({
      where: { id: "default" },
      update: {
        telegramBotToken: resolvedTelegramToken || null,
        telegramChatId: resolvedChatId || null,
        discordWebhook: resolvedDiscordWebhook || null,
        isTelegramEnabled: !!isTelegramEnabled,
        isDiscordEnabled: !!isDiscordEnabled,
        cpuThreshold: safeCpuThreshold,
      },
      create: {
        id: "default",
        telegramBotToken: resolvedTelegramToken || null,
        telegramChatId: resolvedChatId || null,
        discordWebhook: resolvedDiscordWebhook || null,
        isTelegramEnabled: !!isTelegramEnabled,
        isDiscordEnabled: !!isDiscordEnabled,
        cpuThreshold: safeCpuThreshold,
      },
    });

    return NextResponse.json({
      success: true,
      config: {
        id: updated.id,
        telegramBotToken: maskSecret(updated.telegramBotToken),
        telegramChatId: updated.telegramChatId || "",
        discordWebhook: maskSecret(updated.discordWebhook),
        isTelegramEnabled: updated.isTelegramEnabled,
        isDiscordEnabled: updated.isDiscordEnabled,
        cpuThreshold: updated.cpuThreshold,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || "Failed to update alerts" }, { status: 400 });
  }
}
