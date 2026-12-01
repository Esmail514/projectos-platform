const { PrismaClient } = require("@prisma/client");
const { randomBytes, scrypt: deriveKey } = require("node:crypto");
const { promisify } = require("node:util");

const scrypt = promisify(deriveKey);
const prisma = new PrismaClient();

async function bootstrapAdmin() {
  const email = process.env.PROJECTOS_ADMIN_EMAIL?.trim().toLowerCase();
  const name = process.env.PROJECTOS_ADMIN_NAME?.trim() || "ProjectOS administrator";
  const password = process.env.PROJECTOS_ADMIN_PASSWORD;

  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(email) || name.length > 160) {
    throw new Error("Provide a valid PROJECTOS_ADMIN_EMAIL and, optionally, PROJECTOS_ADMIN_NAME");
  }

  const outcome = await prisma.$transaction(async (transaction) => {
    const existing = await transaction.user.findUnique({ where: { email }, select: { role: true, isActive: true } });
    if (existing && (existing.role !== "SUPER_ADMIN" || !existing.isActive)) {
      return "email-unavailable";
    }
    const activeAdmin = await transaction.user.findFirst({ where: { role: "SUPER_ADMIN", isActive: true }, select: { id: true } });
    if (activeAdmin) return "admin-exists";
    if (!password || password.length < 12 || password.length > 256) return "invalid-password";

    const salt = randomBytes(16).toString("hex");
    const hash = await scrypt(password, salt, 64);
    await transaction.user.create({
      data: { email, name, passwordHash: `${salt}:${hash.toString("hex")}`, role: "SUPER_ADMIN" },
    });
    return "created";
  });

  switch (outcome) {
    case "created":
      console.log("Initial ProjectOS administrator created.");
      break;
    case "admin-exists":
      console.log("An active ProjectOS administrator already exists.");
      break;
    case "email-unavailable":
      throw new Error("The configured email is assigned to an inactive or non-administrator account");
    case "invalid-password":
      throw new Error("PROJECTOS_ADMIN_PASSWORD must be 12–256 characters");
  }
}

bootstrapAdmin()
  .catch((error) => {
    console.error(error.code ? "Could not bootstrap the administrator. Verify the database schema and retry." : error.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
