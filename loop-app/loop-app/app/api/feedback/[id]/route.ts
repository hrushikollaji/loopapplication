import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceAccess } from "@/lib/rbac";

const UpdateFeedbackSchema = z.object({
  content: z.string().min(1).max(5000).optional(),
  customerName: z.string().max(120).optional(),
  rating: z.number().int().min(1).max(5).optional(),
  status: z.enum(["NEW", "REVIEWED", "ACTIONED"]).optional(),
});

async function loadAndAuthorize(id: string, minRole: "VIEWER" | "ANALYST" | "ADMIN") {
  const feedback = await prisma.feedback.findUnique({ where: { id } });
  if (!feedback) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };

  const access = await requireWorkspaceAccess(feedback.workspaceId, minRole);
  if ("error" in access) return access;

  return { feedback };
}

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const result = await loadAndAuthorize(params.id, "VIEWER");
  if ("error" in result) return result.error;

  const feedback = await prisma.feedback.findUnique({
    where: { id: params.id },
    include: { themes: { include: { theme: true } } },
  });
  return NextResponse.json({ feedback });
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const result = await loadAndAuthorize(params.id, "ANALYST");
  if ("error" in result) return result.error;

  const body = await req.json();
  const parsed = UpdateFeedbackSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const feedback = await prisma.feedback.update({ where: { id: params.id }, data: parsed.data });
  return NextResponse.json({ feedback });
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const result = await loadAndAuthorize(params.id, "ADMIN");
  if ("error" in result) return result.error;

  await prisma.feedback.delete({ where: { id: params.id } });
  return NextResponse.json({ ok: true });
}
