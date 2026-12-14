import type { Prisma } from "@prisma/client";
import type { User } from "@/types";
export function projectsFor(user: User): Prisma.ProjectWhereInput {
  if (user.keyType) return { id: user.projectId! };
  return user.role === "SUPER_ADMIN" ? {} : { memberships: { some: { userId: user.id } } };
}
export function readableTables(user: User): Prisma.TableSchemaWhereInput {
  return {
    ...(user.keyType === "publishable" ? { publicRead: true } : {}),
    ...(user.allowedTables ? { name: { in: user.allowedTables } } : {}),
  };
}
export function isOwner(user: User) {
  return !user.keyType && (user.role === "SUPER_ADMIN" || user.projectRole === "OWNER");
}
export function canAdmin(user: User) {
  return isOwner(user) || (!user.keyType && user.projectRole === "ADMIN");
}
