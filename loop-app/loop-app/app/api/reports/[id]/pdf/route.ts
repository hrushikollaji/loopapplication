import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceAccess } from "@/lib/rbac";
import { renderVocPdf, VocReportContent } from "@/lib/pdf";

export const runtime = "nodejs"; // pdfkit needs Node APIs, not the edge runtime

/**
 * GET /api/reports/[id]/pdf
 * Renders the stored Report.contentJson into a PDF on demand and streams it back.
 * We regenerate on every request rather than persisting a blob — no file storage
 * (S3/Vercel Blob) is wired up in this scaffold. Content is deterministic from
 * contentJson so this is cheap; if reports get large/frequent, cache the render
 * behind Vercel Blob and set Report.pdfUrl instead of regenerating every time.
 */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const report = await prisma.report.findUnique({ where: { id: params.id } });
  if (!report) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const access = await requireWorkspaceAccess(report.workspaceId, "VIEWER");
  if ("error" in access) return access.error;

  if (report.status !== "READY" || !report.contentJson) {
    return NextResponse.json({ error: "Report is not ready yet" }, { status: 409 });
  }

  const pdfBuffer = await renderVocPdf(report.contentJson as unknown as VocReportContent);

  // NextResponse's BodyInit type doesn't accept Node's Buffer directly — Uint8Array does.
  return new NextResponse(new Uint8Array(pdfBuffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${report.title.replace(/[^a-z0-9]+/gi, "-")}.pdf"`,
    },
  });
}
