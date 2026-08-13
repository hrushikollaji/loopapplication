import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceAccess } from "@/lib/rbac";

const BodySchema = z.object({
  workspaceId: z.string().cuid(),
  channel: z.enum(["SUPPORT", "APP_STORE", "SALES", "COMMUNITY", "SURVEY"]).default("SUPPORT"),
});

const samples: Record<z.infer<typeof BodySchema>["channel"], string[]> = {
  SUPPORT: [
    "Onboarding took too long and I could not find where to invite my team.",
    "The billing page timed out twice while downloading an invoice.",
    "Exporting reports is useful, but the CSV columns need clearer names.",
    "Login works reliably now, but password reset messaging still feels unclear.",
  ],
  APP_STORE: [
    "The dashboard is much faster after the latest release.",
    "Mobile layout is usable, but filters are hard to scan on a small screen.",
    "Great improvement to report downloads. It saved our team time.",
    "The app is helpful, but notifications about failed uploads would be useful.",
  ],
  SALES: [
    "Prospect asked for SSO before moving forward with procurement.",
    "A founder wanted clearer trend summaries during the product review call.",
    "Enterprise buyer asked whether role permissions can be audited.",
    "Customer success team needs better visibility into repeated onboarding pain.",
  ],
  COMMUNITY: [
    "Users are sharing workarounds for confusing invite flows.",
    "Several people praised the new analytics page this week.",
    "A community thread requested saved views for negative feedback.",
    "People want clearer examples in the CSV upload template.",
  ],
  SURVEY: [
    "The product does the job, but setup took longer than expected.",
    "I like the reports, especially the recommended actions section.",
    "Search results are relevant when looking for billing complaints.",
    "The interface feels professional and easy for managers to understand.",
  ],
};

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const { workspaceId, channel } = parsed.data;
  const access = await requireWorkspaceAccess(workspaceId, "ANALYST");
  if ("error" in access) return access.error;

  const created = await prisma.feedback.createMany({
    data: samples[channel].map((content, index) => ({
      workspaceId,
      content,
      customerName: `${channel.toLowerCase().replace("_", " ")} customer ${index + 1}`,
      source: channel,
      createdAt: new Date(Date.now() - index * 24 * 60 * 60 * 1000),
    })),
  });

  return NextResponse.json({ imported: created.count, channel });
}
