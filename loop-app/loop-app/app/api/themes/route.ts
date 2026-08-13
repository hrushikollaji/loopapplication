import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceAccess } from "@/lib/rbac";

// GET /api/themes?workspaceId=... - list themes with counts + a few sample quotes each
export async function GET(req: NextRequest) {
  const workspaceId = req.nextUrl.searchParams.get("workspaceId");
  if (!workspaceId) return NextResponse.json({ error: "workspaceId is required" }, { status: 400 });

  const access = await requireWorkspaceAccess(workspaceId, "VIEWER");
  if ("error" in access) return access.error;

  const themes = await prisma.theme.findMany({
    where: { workspaceId },
    include: {
      _count: { select: { feedbackLinks: true } },
      feedbackLinks: {
        orderBy: { relevance: "desc" },
        take: 3,
        include: { feedback: { select: { id: true, content: true, sentiment: true } } },
      },
    },
    orderBy: { feedbackLinks: { _count: "desc" } },
  });

  return NextResponse.json({
    themes: themes.map((t) => ({
      id: t.id,
      name: t.name,
      description: t.description,
      color: t.color,
      count: t._count.feedbackLinks,
      sampleQuotes: t.feedbackLinks.map((l) => ({
        id: l.feedback.id,
        content: l.feedback.content,
        sentiment: l.feedback.sentiment,
      })),
    })),
  });
}
