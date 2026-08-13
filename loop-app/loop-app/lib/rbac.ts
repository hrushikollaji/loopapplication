import { Role } from "@prisma/client";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextResponse } from "next/server";
import { hasMinimumRole } from "@/lib/roles";

export { hasMinimumRole };

/**
 * Verifies the current session has access to `workspaceId` with at least `minRole`.
 * Returns { session, membership } on success, or a NextResponse (401/403) to return early.
 */
export async function requireWorkspaceAccess(workspaceId: string, minRole: Role = "VIEWER") {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  const membership = session.user.memberships.find((m) => m.workspaceId === workspaceId);
  if (!membership) {
    // Workspace isolation: user has no membership in this workspace at all
    return { error: NextResponse.json({ error: "Forbidden: no access to this workspace" }, { status: 403 }) };
  }

  if (!hasMinimumRole(membership.role, minRole)) {
    return { error: NextResponse.json({ error: `Forbidden: requires ${minRole} role or higher` }, { status: 403 }) };
  }

  return { session, membership };
}
