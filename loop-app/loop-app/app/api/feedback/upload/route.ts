import { NextRequest, NextResponse } from "next/server";
import Papa from "papaparse";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceAccess } from "@/lib/rbac";

const CsvRowSchema = z.object({
  content: z.string().min(1),
  channel: z.string().optional(),
  source: z.string().optional(),
  customerName: z.string().optional(),
  customer_label: z.string().optional(),
  customerEmail: z.string().email().optional().or(z.literal("")),
  customer_email: z.string().email().optional().or(z.literal("")),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  created_at: z.string().optional(),
});

const SourceValues = ["CSV", "MANUAL", "API", "EMAIL", "SURVEY", "SUPPORT", "APP_STORE", "SALES", "COMMUNITY"] as const;

function normalizeSource(value?: string) {
  const normalized = value?.trim().toUpperCase().replace(/[\s-]+/g, "_");
  return SourceValues.find((source) => source === normalized) ?? "CSV";
}

// POST /api/feedback/upload  (multipart/form-data: file, workspaceId)
export async function POST(req: NextRequest) {
  const form = await req.formData();
  const workspaceId = form.get("workspaceId")?.toString();
  const file = form.get("file") as File | null;

  if (!workspaceId || !file) {
    return NextResponse.json({ error: "workspaceId and file are required" }, { status: 400 });
  }

  const access = await requireWorkspaceAccess(workspaceId, "ANALYST");
  if ("error" in access) return access.error;

  const text = await file.text();
  const parsedCsv = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: true,
  });

  if (parsedCsv.errors.length > 0) {
    return NextResponse.json({ error: "CSV parse error", details: parsedCsv.errors.slice(0, 5) }, { status: 400 });
  }

  const validRows: z.infer<typeof CsvRowSchema>[] = [];
  const rejected: { row: number; issues: string[] }[] = [];

  parsedCsv.data.forEach((row, idx) => {
    const result = CsvRowSchema.safeParse(row);
    if (result.success) {
      validRows.push(result.data);
    } else {
      rejected.push({ row: idx + 2, issues: result.error.issues.map((i) => i.message) }); // +2: header + 1-index
    }
  });

  if (validRows.length === 0) {
    return NextResponse.json({ error: "No valid rows found", rejected }, { status: 400 });
  }

  const created = await prisma.feedback.createMany({
    data: validRows.map((r) => ({
      workspaceId,
      content: r.content,
      customerName: r.customerName || r.customer_label || undefined,
      customerEmail: r.customerEmail || r.customer_email || undefined,
      rating: r.rating,
      source: normalizeSource(r.channel || r.source),
      createdAt: r.created_at ? new Date(r.created_at) : undefined,
    })),
  });

  return NextResponse.json({
    imported: created.count,
    rejectedCount: rejected.length,
    rejected: rejected.slice(0, 20),
  });
}
