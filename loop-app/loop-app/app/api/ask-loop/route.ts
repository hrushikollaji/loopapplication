import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceAccess } from "@/lib/rbac";
import { askLoop, ClaudeError } from "@/lib/claude";
import { getEmbedding, cosineSimilarity } from "@/lib/embeddings";
import { logger } from "@/lib/logger";
import { handlePrismaError } from "@/lib/db-errors";
import { aiQueryRatelimit } from "@/lib/ratelimit";

const BodySchema = z.object({
  workspaceId: z.string().cuid(),
  question: z.string().min(3).max(500),
});

const TOP_K = 12;

/**
 * POST /api/ask-loop
 * RAG-style Q&A strictly grounded in this workspace's stored feedback.
 *
 * Retrieval: embeds the question (Voyage AI, same model as clustering) and ranks
 * all embedded feedback in the workspace by cosine similarity, taking the top K as context.
 * This scans in application code rather than a vector index — fine up to a few thousand
 * feedback rows per workspace; migrate to pgvector + an ANN index if a workspace grows past that.
 *
 * Fallback Strategy:
 * 1. Try semantic search (embeddings) if available
 * 2. Fall back to keyword search if embeddings fail
 * 3. Return best-effort answer with retrieval method indicator
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = BodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const { workspaceId, question } = parsed.data;

    const access = await requireWorkspaceAccess(workspaceId, "VIEWER");
    if ("error" in access) return access.error;

    // Rate limiting: AI queries
    const userId = access.session?.user?.id || "anonymous";
    try {
      const { success, remaining, reset } = await aiQueryRatelimit.limit(userId);

      if (!success) {
        logger.warn(
          { userId, limit: "aiQueryRatelimit", reset },
          "Rate limit exceeded for Ask LOOP"
        );
        return NextResponse.json(
          {
            error: "Too many queries. Please try again later.",
            retryAfter: Math.ceil((reset - Date.now()) / 1000),
          },
          {
            status: 429,
            headers: {
              "Retry-After": Math.ceil((reset - Date.now()) / 1000).toString(),
            },
          }
        );
      }

      logger.debug({ userId, remaining }, "Rate limit check passed for Ask LOOP");
    } catch (rateLimitError) {
      logger.error(
        { error: rateLimitError instanceof Error ? rateLimitError.message : String(rateLimitError) },
        "Rate limit check failed - allowing request to proceed"
      );
      // Don't block on rate limit errors; just log and continue
    }

    logger.info({ workspaceId, questionLength: question.length }, "Ask LOOP query initiated");

    // Fetch all embedded feedback in workspace
    let embeddedItems;
    try {
      embeddedItems = await prisma.feedback.findMany({
        where: { workspaceId, embedding: { isNot: null } },
        select: { id: true, content: true, embedding: { select: { vector: true } } },
      });
    } catch (dbError) {
      const err = handlePrismaError(dbError, "ask-loop - findMany embedded");
      logger.error({ error: err.message }, "Failed to fetch embedded feedback");
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }

    let contextItems: { id: string; content: string }[];
    let retrieval: string;

    // Try semantic search first
    if (embeddedItems.length > 0) {
      try {
        logger.debug({ embeddedCount: embeddedItems.length }, "Attempting semantic retrieval");

        const questionVector = await getEmbedding(question);

        contextItems = embeddedItems
          .map((item) => ({
            id: item.id,
            content: item.content,
            score: cosineSimilarity(questionVector, item.embedding!.vector),
          }))
          .sort((a, b) => b.score - a.score)
          .slice(0, TOP_K)
          .map(({ id, content }) => ({ id, content }));

        retrieval = "semantic";

        logger.debug({ contextCount: contextItems.length }, "Semantic retrieval successful");
      } catch (embeddingError) {
        logger.warn(
          {
            error: embeddingError instanceof Error ? embeddingError.message : String(embeddingError),
          },
          "Embedding failed, falling back to keyword search"
        );

        // Fall through to keyword search
        retrieval = "keyword-fallback";
      }
    } else {
      retrieval = "keyword-fallback";
    }

    // Keyword fallback if semantic search failed or not available
    if (retrieval === "keyword-fallback") {
      try {
        logger.debug({}, "Using keyword search fallback");

        const keywords = question
          .toLowerCase()
          .split(/\W+/)
          .filter((w) => w.length > 3)
          .slice(0, 8);

        if (keywords.length === 0) {
          logger.warn({}, "No valid keywords extracted from question");
          contextItems = [];
        } else {
          contextItems = await prisma.feedback.findMany({
            where: {
              workspaceId,
              OR: keywords.map((k) => ({
                content: { contains: k, mode: "insensitive" as const },
              })),
            },
            orderBy: { createdAt: "desc" },
            take: TOP_K,
            select: { id: true, content: true },
          });

          logger.debug({ contextCount: contextItems.length, keywordCount: keywords.length }, "Keyword search completed");
        }
      } catch (keywordError) {
        logger.error(
          { error: keywordError instanceof Error ? keywordError.message : String(keywordError) },
          "Keyword search also failed"
        );
        contextItems = [];
      }
    }

    // Ask Claude with error handling
    let answer: string;
    try {
      logger.debug({ contextCount: contextItems.length }, "Querying Claude for answer");

      answer = await askLoop(question, contextItems);

      logger.info({ contextCount: contextItems.length, answerLength: answer.length }, "Ask LOOP answer generated");
    } catch (claudeError) {
      logger.error(
        {
          error: claudeError instanceof Error ? claudeError.message : String(claudeError),
          isClaudeError: claudeError instanceof ClaudeError,
        },
        "Claude API failed - unable to generate answer"
      );

      return NextResponse.json(
        {
          error: "Unable to generate answer at this time. Please try again.",
          sources: contextItems.slice(0, 3), // Still return what we found
          retrieval,
        },
        { status: 503 }
      );
    }

    return NextResponse.json({
      answer,
      sources: contextItems,
      retrieval,
    });
  } catch (error) {
    logger.error(
      { error: error instanceof Error ? error.message : String(error) },
      "Unexpected error in ask-loop endpoint"
    );

    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
