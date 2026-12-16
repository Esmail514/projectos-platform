import { prisma } from "../src/lib/db";
import { adoptProjectSchema, closeProjectDatabase } from "../src/lib/project-database";

async function main() {
  const projects = await prisma.project.findMany({ select: { id: true } });
  for (const project of projects) await adoptProjectSchema(project.id);
  console.log(`Adopted ${projects.length} project schema(s).`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeProjectDatabase();
    await prisma.$disconnect();
  });
