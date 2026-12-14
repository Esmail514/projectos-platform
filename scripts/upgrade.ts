import { prisma } from "../src/lib/db";
import { digest, seal } from "../src/lib/vault";
async function upgrade() {
  await prisma.$transaction(
    async (tx) => {
      for (const user of await tx.user.findMany({
        where: { apiKey: { not: null } },
        select: { id: true, apiKey: true },
      })) {
        if (user.apiKey && !user.apiKey.startsWith("sha256:"))
          await tx.user.update({ where: { id: user.id }, data: { apiKey: digest(user.apiKey) } });
      }
      for (const s of await tx.session.findMany({ where: { NOT: { token: { startsWith: "sha256:" } } } }))
        await tx.session.update({ where: { id: s.id }, data: { token: digest(s.token) } });
      for (const a of await tx.alertConfig.findMany()) {
        await tx.alertConfig.update({
          where: { id: a.id },
          data: {
            telegramBotToken:
              a.telegramBotToken && !a.telegramBotToken.startsWith("v1.")
                ? seal(a.telegramBotToken, "telegram")
                : undefined,
            discordWebhook:
              a.discordWebhook && !a.discordWebhook.startsWith("v1.") ? seal(a.discordWebhook, "discord") : undefined,
          },
        });
      }
      const admin = await tx.user.findFirst({
        where: { role: "SUPER_ADMIN", isActive: true },
        orderBy: { createdAt: "asc" },
      });
      if (admin)
        for (const p of await tx.project.findMany({ where: { memberships: { none: {} } } }))
          await tx.membership.create({ data: { projectId: p.id, userId: admin.id, role: "OWNER" } });
    },
    { timeout: 60000 },
  );
}
upgrade().finally(() => prisma.$disconnect());
