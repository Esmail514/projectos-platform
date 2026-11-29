// Seed ProjectOS Users with Owner and Comprehensive Roles
const { PrismaClient } = require("@prisma/client");
const crypto = require("crypto");

const prisma = new PrismaClient();

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derivedKey = crypto.scryptSync(password, salt, 64);
  return `${salt}:${derivedKey.toString("hex")}`;
}

function generateApiKey() {
  return `pos_${crypto.randomBytes(24).toString("hex")}`;
}

async function seed() {
  console.log("=== Removing all previous users and active sessions ===");
  
  // 1. Delete all existing sessions
  const deletedSessions = await prisma.session.deleteMany();
  console.log(`Deleted ${deletedSessions.count} existing sessions.`);

  // 2. Delete all existing users
  const deletedUsers = await prisma.user.deleteMany();
  console.log(`Deleted ${deletedUsers.count} existing users.`);

  // Clear or add audit log note
  await prisma.auditLog.create({
    data: {
      action: "USERS_RESET",
      target: "All Previous Users Deleted",
      details: JSON.stringify({ reason: "System users database reset by Owner request" }),
      ipAddress: "127.0.0.1",
    },
  });

  console.log("\n=== Creating New Platform Users with Password: Esmail1 ===");

  const defaultPassword = "Esmail1";
  const sharedPasswordHash = hashPassword(defaultPassword);

  const usersToCreate = [
    {
      email: "esmail@somah.com",
      name: "Esmail Somah (Owner & Super Admin)",
      role: "SUPER_ADMIN",
      passwordHash: sharedPasswordHash,
      apiKey: generateApiKey(),
      isActive: true,
      permissions: null, // Full unrestricted access
      note: "Primary System Owner & Super Administrator",
    },
    {
      email: "admin@somah.com",
      name: "Platform Operations Admin",
      role: "ADMIN",
      passwordHash: sharedPasswordHash,
      apiKey: generateApiKey(),
      isActive: true,
      permissions: null,
      note: "System Administration & Infrastructure Management",
    },
    {
      email: "devops@somah.com",
      name: "Cloud & DevOps Architect",
      role: "DEVELOPER",
      passwordHash: sharedPasswordHash,
      apiKey: generateApiKey(),
      isActive: true,
      permissions: JSON.stringify({
        manage_users: false,
        create_project: true,
        delete_project: true,
        manage_schema: true,
        write_records: true,
        delete_records: true,
        execute_sql: true,
        manage_alerts: true,
        view_monitoring: true,
      }),
      note: "Server Monitoring, Alert Dispatchers, CI/CD",
    },
    {
      email: "backend@somah.com",
      name: "Lead Backend & API Engineer",
      role: "DEVELOPER",
      passwordHash: sharedPasswordHash,
      apiKey: generateApiKey(),
      isActive: true,
      permissions: null,
      note: "REST APIs Generation, Schemas & Endpoints",
    },
    {
      email: "data@somah.com",
      name: "Database & Data Architect",
      role: "DEVELOPER",
      passwordHash: sharedPasswordHash,
      apiKey: generateApiKey(),
      isActive: true,
      permissions: JSON.stringify({
        manage_users: false,
        create_project: true,
        delete_project: false,
        manage_schema: true,
        write_records: true,
        delete_records: true,
        execute_sql: true,
        manage_alerts: false,
        view_monitoring: true,
      }),
      note: "SQL Execution Engine, Tables & Records Management",
    },
    {
      email: "security@somah.com",
      name: "Security & Compliance Auditor",
      role: "VIEWER",
      passwordHash: sharedPasswordHash,
      apiKey: generateApiKey(),
      isActive: true,
      permissions: JSON.stringify({
        manage_users: false,
        create_project: false,
        delete_project: false,
        manage_schema: false,
        write_records: false,
        delete_records: false,
        execute_sql: false,
        manage_alerts: false,
        view_monitoring: true,
      }),
      note: "360 Observability, Security Audit Trails & Logs",
    },
    {
      email: "analytics@somah.com",
      name: "Observability & Metrics Analyst",
      role: "VIEWER",
      passwordHash: sharedPasswordHash,
      apiKey: generateApiKey(),
      isActive: true,
      permissions: null,
      note: "API Telemetry, Server Vitals & Traffic Analysis",
    },
    {
      email: "viewer@somah.com",
      name: "Guest Platform Viewer",
      role: "VIEWER",
      passwordHash: sharedPasswordHash,
      apiKey: generateApiKey(),
      isActive: true,
      permissions: null,
      note: "Read-only Guest Access",
    },
  ];

  for (const userDef of usersToCreate) {
    const { note, ...userData } = userDef;
    const created = await prisma.user.create({ data: userData });
    console.log(`[CREATED] [${created.role}] ${created.email} - ${created.name}`);
    console.log(`          API Key: ${created.apiKey}`);
    console.log(`          Focus: ${note}\n`);

    // Record in audit log
    await prisma.auditLog.create({
      data: {
        action: "USER_CREATE",
        target: created.email,
        details: JSON.stringify({
          name: created.name,
          role: created.role,
          focus: note,
        }),
        ipAddress: "127.0.0.1",
      },
    });
  }

  // Create an active session for the owner so the monitoring immediately shows active session
  const owner = await prisma.user.findUnique({ where: { email: "esmail@somah.com" } });
  if (owner) {
    const sessionToken = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days
    await prisma.session.create({
      data: {
        token: sessionToken,
        userId: owner.id,
        expiresAt,
      },
    });
    console.log(`[SESSION] Created default active web session for Owner: ${owner.email}`);
  }

  console.log("\n========================================================");
  console.log("All users created successfully!");
  console.log("Default Password for ALL users: Esmail1");
  console.log("Owner Account: esmail@somah.com / Esmail1 (SUPER_ADMIN)");
  console.log("========================================================");

  await prisma.$disconnect();
}

seed().catch((err) => {
  console.error("Error during user seeding:", err);
  process.exit(1);
});
