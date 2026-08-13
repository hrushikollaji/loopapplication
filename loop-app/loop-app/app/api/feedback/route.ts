import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceAccess } from "@/lib/rbac";
import { logger } from "@/lib/logger";
import { handlePrismaError } from "@/lib/db-errors";
import { Prisma } from "@prisma/client";

const CreateFeedbackSchema = z.object({
  workspaceId: z.string().cuid(),
  content: z.string().min(1).max(5000),
  customerName: z.string().max(120).optional(),
  customerEmail: z.string().email().optional(),
  rating: z.number().int().min(1).max(5).optional(),
  source: z.enum(["CSV", "MANUAL", "API", "EMAIL", "SURVEY", "SUPPORT", "APP_STORE", "SALES", "COMMUNITY"]).default("MANUAL"),
});

// Query validation schema for GET requests
const FeedbackQuerySchema = z.object({
  workspaceId: z.string().cuid("Invalid workspaceId"),
  q: z.string().max(200).optional(),
  sentiment: z.enum(["POSITIVE", "NEUTRAL", "NEGATIVE"]).optional(),
  featureArea: z.string().max(100).optional(),
  themeId: z.string().cuid().optional(),
  source: z.enum(["CSV", "MANUAL", "API", "EMAIL", "SURVEY", "SUPPORT", "APP_STORE", "SALES", "COMMUNITY"]).optional(),
  status: z.enum(["NEW", "REVIEWED", "ARCHIVED"]).optional(),
  from: z.string().datetime({ offset: true }).optional(), // ISO 8601 format
  to: z.string().datetime({ offset: true }).optional(),
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

// GET /api/feedback?workspaceId=...&q=&sentiment=&featureArea=&themeId=&page=1&pageSize=20
export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;

    // Parse and validate query parameters with Zod
    const parseResult = FeedbackQuerySchema.safeParse({
      workspaceId: sp.get("workspaceId"),
      q: sp.get("q"),
      sentiment: sp.get("sentiment"),
      featureArea: sp.get("featureArea"),
      themeId: sp.get("themeId"),
      source: sp.get("source"),
      status: sp.get("status"),
      from: sp.get("from"),
      to: sp.get("to"),
      page: sp.get("page"),
      pageSize: sp.get("pageSize"),
    });

    if (!parseResult.success) {
      logger.warn({ errors: parseResult.error.flatten() }, "Invalid query parameters");
      return NextResponse.json(
        { error: "Invalid query parameters", details: parseResult.error.flatten() },
        { status: 400 }
      );
    }

    const {
      workspaceId,
      q,
      sentiment,
      featureArea,
      themeId,
      source,
      status,
      from,
      to,
      page,
      pageSize,
    } = parseResult.data;

    const access = await requireWorkspaceAccess(workspaceId, "VIEWER");
    if ("error" in access) return access.error;

    logger.debug(
      { workspaceId, page, pageSize, filters: { sentiment, source, status } },
      "Fetching feedback"
    );

    // Build query with validated filters
    const where: Prisma.FeedbackWhereInput = {
      workspaceId,
      ...(sentiment ? { sentiment: sentiment as any } : {}),
      ...(featureArea ? { featureArea } : {}),
      ...(source ? { source: source as any } : {}),
      ...(status ? { status: status as any } : {}),
      ...(from || to
        ? {
            createdAt: {
              ...(from ? { gte: new Date(from) } : {}),
              ...(to ? { lte: new Date(to) } : {}),
            },
          }
        : {}),
      ...(themeId ? { themes: { some: { themeId } } } : {}),
      ...(q
        ? {
            OR: [
              { content: { contains: q, mode: "insensitive" } },
              { customerName: { contains: q, mode: "insensitive" } },
              { aiSummary: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    let items, total;
    try {
      [items, total] = await Promise.all([
        prisma.feedback.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip: (page - 1) * pageSize,
          take: pageSize,
          include: { themes: { include: { theme: true } } },
        }),
        prisma.feedback.count({ where }),
      ]);
    } catch (dbError) {
      const err = handlePrismaError(dbError, "GET /api/feedback");
      logger.error({ error: err.message }, "Database error fetching feedback");
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }

    logger.debug({ itemsReturned: items.length, total }, "Feedback query successful");

    return NextResponse.json({
      items,
      pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    });
  } catch (error) {
    logger.error(
      { error: error instanceof Error ? error.message : String(error) },
      "Unexpected error in GET /api/feedback"
    );

    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// POST /api/feedback - create a single feedback item (ANALYST+)
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = CreateFeedbackSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const access = await requireWorkspaceAccess(parsed.data.workspaceId, "ANALYST");
    if ("error" in access) return access.error;

    logger.debug({ source: parsed.data.source }, "Creating feedback item");

    let feedback;
    try {
      feedback = await prisma.feedback.create({ data: parsed.data });
    } catch (dbError) {
      const err = handlePrismaError(dbError, "POST /api/feedback");
      logger.error({ error: err.message }, "Failed to create feedback");
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }

    logger.info({ feedbackId: feedback.id }, "Feedback item created");

    return NextResponse.json({ feedback }, { status: 201 });
  } catch (error) {
    logger.error(
      { error: error instanceof Error ? error.message : String(error) },
      "Unexpected error in POST /api/feedback"
    );

    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
