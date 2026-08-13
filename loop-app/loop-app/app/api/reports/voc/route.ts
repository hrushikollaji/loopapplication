import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceAccess } from "@/lib/rbac";
import { generateExecutiveSummary } from "@/lib/claude";
import { VocReportContent } from "@/lib/pdf";

const BodySchema = z.object({
  workspaceId: z.string().cuid(),
  title: z.string().max(120).optional(),
  periodStart: z.string().datetime().optional(),
  periodEnd: z.string().datetime().optional(),
});

/**
 * POST /api/reports/voc
 * Aggregates sentiment + theme stats for the given period straight from Postgres,
 * asks Claude for a short narrative summary grounded in those exact numbers,
 * and stores everything as Report.contentJson. The PDF itself is rendered on
 * demand by GET /api/reports/[id]/pdf from this same JSON — see that route for why.
 */
export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const { workspaceId, title, periodStart, periodEnd } = parsed.data;
  const access = await requireWorkspaceAccess(workspaceId, "ANALYST");
  if ("error" in access) return access.error;

  const dateFilter =
    periodStart || periodEnd
      ? {
          createdAt: {
            ...(periodStart ? { gte: new Date(periodStart) } : {}),
            ...(periodEnd ? { lte: new Date(periodEnd) } : {}),
          },
        }
      : {};

  const report = await prisma.report.create({
    data: {
      workspaceId,
      authorId: access.session.user.id,
      title: title || "Voice of Customer Report",
      type: "VOICE_OF_CUSTOMER",
      status: "GENERATING",
      periodStart: periodStart ? new Date(periodStart) : undefined,
      periodEnd: periodEnd ? new Date(periodEnd) : undefined,
    },
  });

  try {
    const [total, sentimentGroups, themes, samples] = await Promise.all([
      prisma.feedback.count({ where: { workspaceId, ...dateFilter } }),
      prisma.feedback.groupBy({
        by: ["sentiment"],
        where: { workspaceId, ...dateFilter },
        _count: true,
      }),
      prisma.theme.findMany({
        where: { workspaceId },
        include: {
          _count: {
            select: { feedbackLinks: { where: { feedback: { ...dateFilter } } } },
          },
        },
        orderBy: { feedbackLinks: { _count: "desc" } },
        take: 6,
      }),
      prisma.feedback.findMany({
        where: { workspaceId, ...dateFilter, sentiment: { not: null } },
        include: { themes: { include: { theme: true }, take: 1 } },
        orderBy: { createdAt: "desc" },
        take: 40,
      }),
    ]);

    const sentimentBreakdown = sentimentGroups
      .filter((s) => s.sentiment !== null)
      .map((s) => ({
        sentiment: s.sentiment as string,
        count: s._count,
        pct: total > 0 ? (s._count / total) * 100 : 0,
      }));

    const topThemes = themes
      .filter((t) => t._count.feedbackLinks > 0)
      .map((t) => ({ name: t.name, count: t._count.feedbackLinks, description: t.description }));

    // Pick a small, representative sample: a couple of the most negative and most positive
    const negative = samples.filter((s) => s.sentiment === "NEGATIVE").slice(0, 3);
    const positive = samples.filter((s) => s.sentiment === "POSITIVE").slice(0, 3);
    const representativeQuotes = [...negative, ...positive].map((f) => ({
      content: f.content.length > 220 ? f.content.slice(0, 220) + "…" : f.content,
      sentiment: f.sentiment,
      theme: f.themes[0]?.theme.name ?? null,
    }));

    const periodLabel =
      periodStart || periodEnd
        ? `${periodStart ? new Date(periodStart).toLocaleDateString() : "…"} – ${periodEnd ? new Date(periodEnd).toLocaleDateString() : "now"}`
        : "All time";

    const executiveSummary = await generateExecutiveSummary({
      periodLabel,
      totalFeedback: total,
      sentimentBreakdown: sentimentBreakdown.map(({ sentiment, count }) => ({ sentiment, count })),
      topThemes: topThemes.map(({ name, count }) => ({ name, count })),
      sampleQuotes: representativeQuotes.map((q) => q.content),
    });

    const contentJson: VocReportContent = {
      title: report.title,
      periodLabel,
      generatedAt: new Date().toISOString(),
      totalFeedback: total,
      sentimentBreakdown,
      topThemes,
      executiveSummary,
      representativeQuotes,
    };

    const updated = await prisma.report.update({
      where: { id: report.id },
      data: { status: "READY", contentJson: contentJson as any },
    });

    return NextResponse.json({ report: updated });
  } catch (err: any) {
    await prisma.report.update({ where: { id: report.id }, data: { status: "FAILED" } });
    return NextResponse.json({ error: err.message || "Report generation failed" }, { status: 500 });
  }
}

// GET /api/reports/voc?workspaceId=... - list reports for a workspace
export async function GET(req: NextRequest) {
  const workspaceId = req.nextUrl.searchParams.get("workspaceId");
  if (!workspaceId) return NextResponse.json({ error: "workspaceId is required" }, { status: 400 });

  const access = await requireWorkspaceAccess(workspaceId, "VIEWER");
  if ("error" in access) return access.error;

  const reports = await prisma.report.findMany({
    where: { workspaceId, type: "VOICE_OF_CUSTOMER" },
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true, status: true, periodStart: true, periodEnd: true, createdAt: true },
  });

  return NextResponse.json({ reports });
}
