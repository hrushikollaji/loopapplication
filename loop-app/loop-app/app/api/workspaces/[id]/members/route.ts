import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceAccess } from "@/lib/rbac";

const InviteSchema = z.object({
  email: z.string().email(),
  role: z.enum(["ADMIN", "ANALYST", "VIEWER"]).default("VIEWER"),
});

const ChangeRoleSchema = z.object({
  userId: z.string().cuid(),
  role: z.enum(["ADMIN", "ANALYST", "VIEWER"]),
});

const RemoveMemberSchema = z.object({
  userId: z.string().cuid(),
});

// GET /api/workspaces/[id]/members - list members (any member can view)
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const access = await requireWorkspaceAccess(params.id, "VIEWER");
  if ("error" in access) return access.error;

  const members = await prisma.membership.findMany({
    where: { workspaceId: params.id },
    include: { user: { select: { id: true, name: true, email: true, image: true } } },
    orderBy: { createdAt: "asc" },
  });

  return NextResponse.json({ members });
}

// POST /api/workspaces/[id]/members - invite a user by email (ADMIN only)
// If the user doesn't exist yet, we create a placeholder account (no password) they can
// claim on first sign-in / password-set flow — wire that flow up on Day 6/7 alongside real auth.
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const access = await requireWorkspaceAccess(params.id, "ADMIN");
  if ("error" in access) return access.error;

  const body = await req.json();
  const parsed = InviteSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const user = await prisma.user.upsert({
    where: { email: parsed.data.email },
    update: {},
    create: { email: parsed.data.email },
  });

  const membership = await prisma.membership.upsert({
    where: { workspaceId_userId: { workspaceId: params.id, userId: user.id } },
    update: { role: parsed.data.role },
    create: { workspaceId: params.id, userId: user.id, role: parsed.data.role },
  });

  return NextResponse.json({ membership }, { status: 201 });
}

// PATCH /api/workspaces/[id]/members - change a member's role (ADMIN only)
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const access = await requireWorkspaceAccess(params.id, "ADMIN");
  if ("error" in access) return access.error;

  const body = await req.json();
  const parsed = ChangeRoleSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  // Guard: an admin can't demote themselves if they're the workspace's last admin
  if (parsed.data.userId === access.session.user.id && parsed.data.role !== "ADMIN") {
    const adminCount = await prisma.membership.count({ where: { workspaceId: params.id, role: "ADMIN" } });
    if (adminCount <= 1) {
      return NextResponse.json({ error: "Cannot demote the last remaining admin" }, { status: 400 });
    }
  }

  const membership = await prisma.membership.update({
    where: { workspaceId_userId: { workspaceId: params.id, userId: parsed.data.userId } },
    data: { role: parsed.data.role },
  });

  return NextResponse.json({ membership });
}

// DELETE /api/workspaces/[id]/members - remove a member (ADMIN only)
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const access = await requireWorkspaceAccess(params.id, "ADMIN");
  if ("error" in access) return access.error;

  const body = await req.json();
  const parsed = RemoveMemberSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  if (parsed.data.userId === access.session.user.id) {
    const adminCount = await prisma.membership.count({ where: { workspaceId: params.id, role: "ADMIN" } });
    if (adminCount <= 1) {
      return NextResponse.json({ error: "Cannot remove the last remaining admin" }, { status: 400 });
    }
  }

  await prisma.membership.delete({
    where: { workspaceId_userId: { workspaceId: params.id, userId: parsed.data.userId } },
  });

  return NextResponse.json({ ok: true });
}
