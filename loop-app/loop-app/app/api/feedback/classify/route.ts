import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceAccess } from "@/lib/rbac";
import { classifyFeedback, ClaudeError } from "@/lib/claude";
import { logger } from "@/lib/logger";
import { handlePrismaError } from "@/lib/db-errors";
import { expensiveOpsRatelimit } from "@/lib/ratelimit";

const BodySchema = z.object({
  workspaceId: z.string().cuid(),
  feedbackIds: z.array(z.string().cuid()).min(1).max(50), // batch cap to control cost/latency
});

// POST /api/feedback/classify - runs Claude classification on a batch of feedback items (ANALYST+)
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = BodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const { workspaceId, feedbackIds } = parsed.data;

    const access = await requireWorkspaceAccess(workspaceId, "ANALYST");
    if ("error" in access) return access.error;

    // Rate limiting: expensive operation
    const userId = access.session?.user?.id || "anonymous";
    try {
      const { success, remaining, reset } = await expensiveOpsRatelimit.limit(userId);

      if (!success) {
        logger.warn(
          { userId, limit: "expensiveOpsRatelimit", reset },
          "Rate limit exceeded for expensive operation"
        );
        return NextResponse.json(
          {
            error: "Too many classification requests. Please try again later.",
            retryAfter: Math.ceil((reset - Date.now()) / 1000),
          },
          {
            status: 429,
            headers: {
              "Retry-After": Math.ceil((reset - Date.now()) / 1000).toString(),
              "X-RateLimit-Remaining": remaining.toString(),
            },
          }
        );
      }

      logger.debug({ userId, remaining }, "Rate limit check passed for classification");
    } catch (rateLimitError) {
      logger.error(
        { error: rateLimitError instanceof Error ? rateLimitError.message : String(rateLimitError) },
        "Rate limit check failed - allowing request to proceed"
      );
      // Don't block on rate limit errors; just log and continue
    }

    logger.info({ workspaceId, feedbackCount: feedbackIds.length }, "Starting batch classification");

    // Fetch items with database error handling
    let items;
    try {
      items = await prisma.feedback.findMany({
        where: { id: { in: feedbackIds }, workspaceId },
        select: { id: true, content: true, workspaceId: true },
      });
    } catch (dbError) {
      const err = handlePrismaError(dbError, "POST /api/feedback/classify - findMany");
      logger.error({ error: err.message }, "Failed to fetch feedback items");
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }

    if (items.length === 0) {
      return NextResponse.json(
        { error: "No feedback items found with the provided IDs" },
        { status: 404 }
      );
    }

    logger.debug({ foundCount: items.length, requestedCount: feedbackIds.length }, "Fetched feedback items");

    // Run classification with error handling per item
    const results = await Promise.allSettled(
      items.map(async (fb) => {
        try {
          // Classify with Claude
          const classification = await classifyFeedback(fb.content);

          // Ensure theme exists in this workspace, then link it
          let theme;
          try {
            theme = await prisma.theme.upsert({
              where: { workspaceId_name: { workspaceId: fb.workspaceId, name: classification.themeName } },
              update: {},
              create: { workspaceId: fb.workspaceId, name: classification.themeName },
            });
          } catch (dbError) {
            const err = handlePrismaError(dbError, "theme.upsert");
            logger.error({ feedbackId: fb.id, themeName: classification.themeName, error: err.message }, "Failed to create/update theme");
            throw err;
          }

          // Update feedback with classification
          let updated;
          try {
            updated = await prisma.feedback.update({
              where: { id: fb.id },
              data: {
                sentiment: classification.sentiment,
                sentimentConfidence: classification.sentimentConfidence,
                featureArea: classification.featureArea,
                aiSummary: classification.summary,
                classifiedAt: new Date(),
                themes: {
                  upsert: {
                    where: { feedbackId_themeId: { feedbackId: fb.id, themeId: theme.id } },
                    update: { relevance: 1.0 },
                    create: { themeId: theme.id, relevance: 1.0 },
                  },
                },
              },
              include: { themes: { include: { theme: true } } },
            });
          } catch (dbError) {
            const err = handlePrismaError(dbError, "feedback.update");
            logger.error({ feedbackId: fb.id, error: err.message }, "Failed to update feedback with classification");
            throw err;
          }

          logger.debug(
            { feedbackId: fb.id, sentiment: classification.sentiment, themeName: classification.themeName },
            "Feedback classified successfully"
          );

          return { success: true, feedbackId: fb.id, data: updated };
        } catch (error) {
          const errorMsg = error instanceof Error ? error.message : "Unknown error";

          logger.error(
            {
              feedbackId: fb.id,
              error: errorMsg,
              isClaudeError: error instanceof ClaudeError,
            },
            "Classification failed for item"
          );

          return {
            success: false,
            feedbackId: fb.id,
            error: errorMsg,
          };
        }
      })
    );

    // Count results
    const succeeded = results.filter(
      (r) => r.status === "fulfilled" && (r.value as any).success
    ).length;

    const failed = results
      .filter((r) => r.status === "rejected" || (r.status === "fulfilled" && !(r.value as any).success))
      .map((r) => {
        if (r.status === "fulfilled") {
          return (r.value as any).error;
        } else {
          return r.reason instanceof Error ? r.reason.message : "Unknown error";
        }
      });

    logger.info(
      { workspaceId, succeeded, failedCount: failed.length },
      "Batch classification complete"
    );

    // Return 200 if at least some succeeded, 400 if all failed
    const statusCode = succeeded > 0 ? 200 : 400;

    return NextResponse.json(
      {
        classified: succeeded,
        failed: failed.length,
        total: items.length,
        errors: failed.length > 0 ? failed : undefined,
      },
      { status: statusCode }
    );
  } catch (error) {
    logger.error(
      { error: error instanceof Error ? error.message : String(error) },
      "Unexpected error in classify endpoint"
    );

    return NextResponse.json(
      { error: "Internal server error during classification" },
      { status: 500 }
    );
  }
}
