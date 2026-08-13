import { Role } from "@prisma/client";

/**
 * Pure role-hierarchy logic, deliberately kept free of any Prisma/NextAuth
 * runtime imports (those instantiate a PrismaClient / read env vars as a
 * side effect of import) so it can be unit tested in isolation.
 *
 * Role hierarchy: ADMIN > ANALYST > VIEWER
 * ADMIN   - manage workspace, users, everything
 * ANALYST - full feedback CRUD, run AI classification/clustering, generate reports
 * VIEWER  - read-only: dashboard, search, filters, Ask LOOP
 */
const ROLE_RANK: Record<Role, number> = {
  ADMIN: 3,
  ANALYST: 2,
  VIEWER: 1,
};

export function hasMinimumRole(userRole: Role, minimum: Role): boolean {
  return ROLE_RANK[userRole] >= ROLE_RANK[minimum];
}
