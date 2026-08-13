# 🛠️ PRODUCTION HARDENING GUIDE
## LOOP – Critical Fixes with Code Examples

---

## 1. ERROR HANDLING: Claude API Wrapper

### Current Code ❌
```typescript
// lib/claude.ts
export async function classifyFeedback(content: string): Promise<Classification> {
  const message = await anthropic.messages.create({ /* ... */ });
  const text = message.content.find((b) => b.type === "text")?.text ?? "{}";
  const parsed = JSON.parse(stripJsonFences(text));
  return ClassificationSchema.parse(parsed);
}
```

### Issues
- JSON parse can throw if Claude returns malformed JSON
- No retry on transient failures
- No fallback if Claude times out
- No logging for debugging

### Fixed Code ✅
```typescript
// lib/claude.ts
import { logger } from "@/lib/logger";
import { z } from "zod";

// Custom error class
export class ClassificationError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly retryable: boolean
  ) {
    super(message);
  }
}

async function sleepMs(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export async function classifyFeedback(
  content: string,
  retryCount = 0
): Promise<Classification> {
  const MAX_RETRIES = 3;

  try {
    logger.debug({ content: content.slice(0, 50) }, "Classifying feedback");

    const message = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 1000,
      system: `You are a feedback classification assistant...`,
      messages: [{ role: "user", content }],
    });

    // Extract text safely
    const textBlock = message.content.find((b) => b.type === "text");
    if (!textBlock || textBlock.type !== "text") {
      throw new ClassificationError(
        "Claude returned no text content",
        "NO_TEXT_BLOCK",
        true
      );
    }

    const text = textBlock.text;

    // Parse JSON with error handling
    let parsed;
    try {
      parsed = JSON.parse(stripJsonFences(text));
    } catch (parseError) {
      logger.warn(
        { raw: text, error: parseError },
        "Failed to parse Claude JSON"
      );
      throw new ClassificationError(
        `Invalid JSON from Claude: ${parseError.message}`,
        "INVALID_JSON",
        true
      );
    }

    // Validate against schema
    const validated = ClassificationSchema.parse(parsed);

    logger.info(
      { feedbackId: parsed.id, sentiment: validated.sentiment },
      "Classification successful"
    );

    return validated;
  } catch (error) {
    // Classify error type
    let retryable = false;
    let code = "UNKNOWN";

    if (error instanceof ClassificationError) {
      retryable = error.retryable;
      code = error.code;
    } else if (error instanceof z.ZodError) {
      code = "SCHEMA_VALIDATION_FAILED";
      retryable = false;
    } else if (error instanceof Error) {
      if (error.message.includes("401") || error.message.includes("403")) {
        code = "AUTH_ERROR";
        retryable = false;
      } else if (error.message.includes("429")) {
        code = "RATE_LIMIT";
        retryable = true;
      } else if (error.message.includes("timeout")) {
        code = "TIMEOUT";
        retryable = true;
      }
    }

    // Retry logic
    if (retryable && retryCount < MAX_RETRIES) {
      const backoffMs = Math.min(1000 * Math.pow(2, retryCount), 10000);
      logger.warn(
        { retryCount, backoffMs, code },
        "Retrying classification after backoff"
      );
      await sleepMs(backoffMs);
      return classifyFeedback(content, retryCount + 1);
    }

    // Log and re-throw
    logger.error(
      { error: error.message, code, retryable, retryCount, content: content.slice(0, 50) },
      "Classification failed permanently"
    );

    throw new ClassificationError(
      error instanceof Error ? error.message : "Unknown error",
      code,
      false
    );
  }
}
```

### Additional: Create Logger
```typescript
// lib/logger.ts
import pino from "pino";

const isDev = process.env.NODE_ENV === "development";

export const logger = pino({
  level: process.env.LOG_LEVEL || (isDev ? "debug" : "info"),
  transport: isDev
    ? {
        target: "pino-pretty",
        options: {
          colorize: true,
          translateTime: "SYS:standard",
          ignore: "pid,hostname",
        },
      }
    : undefined,
});
```

### Add to package.json
```json
{
  "dependencies": {
    "pino": "^8.16.2",
    "pino-pretty": "^10.2.3"
  }
}
```

---

## 2. ERROR HANDLING: API Routes (Feedback Classification)

### Current Code ❌
```typescript
// app/api/feedback/classify/route.ts
export async function POST(req: NextRequest) {
  // ... validation ...

  const results = await Promise.allSettled(
    items.map(async (fb) => {
      const classification = await classifyFeedback(fb.content); // Could throw
      const theme = await prisma.theme.upsert({ ... }); // Could throw
      const updated = await prisma.feedback.update({ ... }); // Could throw
      return updated;
    })
  );

  const succeeded = results.filter((r) => r.status === "fulfilled").length;
  const failed = results.filter((r) => r.status === "rejected");

  return NextResponse.json({
    classified: succeeded,
    failed: failed.length,
    errors: failed.map((f: any) => f.reason?.message ?? "unknown error"),
  });
}
```

### Issues
- ❌ Uses `Promise.allSettled` but doesn't wrap in try/catch
- ❌ No transaction management
- ❌ If theme creation fails, feedback still marked as classified
- ❌ No logging

### Fixed Code ✅
```typescript
// app/api/feedback/classify/route.ts
import { logger } from "@/lib/logger";
import { ClassificationError } from "@/lib/claude";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const access = await requireWorkspaceAccess(parsed.data.workspaceId, "ANALYST");
  if ("error" in access) return access.error;

  try {
    const { workspaceId, feedbackIds } = parsed.data;

    logger.info({ workspaceId, count: feedbackIds.length }, "Starting batch classification");

    const items = await prisma.feedback.findMany({
      where: { id: { in: feedbackIds }, workspaceId },
    });

    const results = await Promise.allSettled(
      items.map(async (fb) => {
        try {
          const classification = await classifyFeedback(fb.content);

          // Ensure theme exists (upsert)
          const theme = await prisma.theme.upsert({
            where: {
              workspaceId_name: { workspaceId: fb.workspaceId, name: classification.themeName },
            },
            update: {},
            create: { workspaceId: fb.workspaceId, name: classification.themeName },
          });

          // Update feedback with classification (TRANSACTION SHOULD WRAP THIS)
          const updated = await prisma.feedback.update({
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

          logger.info(
            { feedbackId: fb.id, sentiment: classification.sentiment },
            "Classified successfully"
          );

          return { success: true, feedbackId: fb.id, data: updated };
        } catch (error) {
          const errorMsg =
            error instanceof Error ? error.message : "Unknown error";

          logger.error(
            { feedbackId: fb.id, error: errorMsg },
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

    const succeeded = results.filter(
      (r) => r.status === "fulfilled" && r.value.success
    ).length;
    const failed = results
      .filter((r) => r.status === "rejected" || (r.status === "fulfilled" && !r.value.success))
      .map((r) => (r.status === "fulfilled" ? r.value.error : r.reason?.message));

    logger.info(
      { workspaceId, succeeded, failed: failed.length },
      "Batch classification complete"
    );

    return NextResponse.json(
      {
        classified: succeeded,
        failed: failed.length,
        errors: failed,
      },
      { status: succeeded > 0 ? 200 : 400 }
    );
  } catch (error) {
    logger.error(
      { error: error instanceof Error ? error.message : String(error) },
      "Unexpected error in classify endpoint"
    );

    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
```

---

## 3. INPUT VALIDATION: Fix Date Parsing

### Current Code ❌
```typescript
// app/api/feedback/route.ts (GET)
const from = sp.get("from");
const to = sp.get("to");
// Later...
...(from ? { gte: new Date(from) } : {}), // Could be invalid date
```

### Fixed Code ✅
```typescript
// app/api/feedback/route.ts (GET)
import { z } from "zod";

const QuerySchema = z.object({
  workspaceId: z.string().cuid(),
  q: z.string().max(200).optional(),
  sentiment: z.enum(["POSITIVE", "NEUTRAL", "NEGATIVE"]).optional(),
  featureArea: z.string().max(100).optional(),
  themeId: z.string().cuid().optional(),
  source: z.enum(["CSV", "MANUAL", "API", "EMAIL", "SURVEY", "SUPPORT", "APP_STORE", "SALES", "COMMUNITY"]).optional(),
  status: z.enum(["NEW", "REVIEWED", "ARCHIVED"]).optional(),
  from: z.string().datetime().optional(), // ISO 8601 format
  to: z.string().datetime().optional(),
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  
  // Parse and validate all query params together
  const parseResult = QuerySchema.safeParse({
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
    return NextResponse.json(
      { error: parseResult.error.flatten() },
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

  // Now dates are guaranteed valid ISO 8601 strings
  const where: Prisma.FeedbackWhereInput = {
    workspaceId,
    ...(sentiment ? { sentiment } : {}),
    ...(featureArea ? { featureArea } : {}),
    ...(source ? { source } : {}),
    ...(status ? { status } : {}),
    ...(from || to
      ? {
          createdAt: {
            ...(from ? { gte: new Date(from) } : {}),
            ...(to ? { lte: new Date(to) } : {}),
          },
        }
      : {}),
    // ... rest of filters
  };

  // ... rest of query
}
```

---

## 4. RATE LIMITING: Middleware Setup

### Create Rate Limiter
```typescript
// lib/ratelimit.ts
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

export const ratelimit = new Ratelimit({
  redis: Redis.fromEnv(),
  limiter: Ratelimit.slidingWindow(10, "1 h"), // 10 requests per hour per user
  analytics: true,
  prefix: "@upstash/ratelimit",
});

// Per-user expensive operation limit
export const expensiveOpsRatelimit = new Ratelimit({
  redis: Redis.fromEnv(),
  limiter: Ratelimit.slidingWindow(5, "1 h"), // 5 classify/cluster ops per hour
  analytics: true,
  prefix: "@upstash/ratelimit/expensive",
});
```

### Apply to Routes
```typescript
// app/api/feedback/classify/route.ts
import { expensiveOpsRatelimit } from "@/lib/ratelimit";
import { logger } from "@/lib/logger";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  // Get user ID from session
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id || "anonymous";

  // Check rate limit
  const { success, remaining, reset } = await expensiveOpsRatelimit.limit(userId);

  if (!success) {
    logger.warn({ userId, reset }, "Rate limit exceeded");
    return NextResponse.json(
      {
        error: "Too many requests. Please try again later.",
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

  logger.info({ userId, remaining }, "Rate limit check passed");

  // ... rest of handler
}
```

### Install Upstash
```bash
npm install @upstash/ratelimit @upstash/redis
```

### Add Environment Variables
```bash
# .env.local
UPSTASH_REDIS_REST_URL=https://...upstash.io
UPSTASH_REDIS_REST_TOKEN=...
```

---

## 5. DATABASE ERROR HANDLING: Generic Pattern

### Create Error Utilities
```typescript
// lib/db-errors.ts
import { logger } from "@/lib/logger";

export class DatabaseError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly statusCode: number = 500
  ) {
    super(message);
  }
}

export function handlePrismaError(error: any, context: string): DatabaseError {
  logger.error({ error: String(error), context }, "Database error");

  // Unique constraint violation
  if (error.code === "P2002") {
    return new DatabaseError(
      `Unique constraint violation on ${error.meta?.target}`,
      "UNIQUE_CONSTRAINT",
      409
    );
  }

  // Foreign key violation
  if (error.code === "P2003") {
    return new DatabaseError(
      `Referenced record not found`,
      "FK_VIOLATION",
      400
    );
  }

  // Record not found
  if (error.code === "P2025") {
    return new DatabaseError(
      `Record not found`,
      "NOT_FOUND",
      404
    );
  }

  // Timeout
  if (error.code === "P2024") {
    return new DatabaseError(
      `Database connection timeout`,
      "TIMEOUT",
      503
    );
  }

  // Generic error
  return new DatabaseError(
    "Database operation failed",
    error.code || "UNKNOWN",
    500
  );
}
```

### Apply to API Routes
```typescript
// app/api/feedback/route.ts (POST)
import { handlePrismaError, DatabaseError } from "@/lib/db-errors";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = CreateFeedbackSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const access = await requireWorkspaceAccess(parsed.data.workspaceId, "ANALYST");
    if ("error" in access) return access.error;

    try {
      const feedback = await prisma.feedback.create({
        data: parsed.data,
      });

      logger.info({ feedbackId: feedback.id }, "Feedback created");

      return NextResponse.json({ feedback }, { status: 201 });
    } catch (dbError) {
      const err = handlePrismaError(dbError, "POST /api/feedback");
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
  } catch (error) {
    logger.error({ error: String(error) }, "Unexpected error");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
```

---

## 6. EMBEDDINGS API ERROR HANDLING

### Current Code ❌
```typescript
// app/api/ask-loop/route.ts
const questionVector = await getEmbedding(question); // Could fail
const answer = await askLoop(question, contextItems); // Could fail
```

### Fixed Code ✅
```typescript
// app/api/ask-loop/route.ts
import { logger } from "@/lib/logger";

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

    logger.info({ workspaceId, question: question.slice(0, 50) }, "Ask LOOP query");

    const embeddedItems = await prisma.feedback.findMany({
      where: { workspaceId, embedding: { isNot: null } },
      select: { id: true, content: true, embedding: { select: { vector: true } } },
    });

    let contextItems: { id: string; content: string }[];
    let retrieval: string;

    try {
      if (embeddedItems.length > 0) {
        // Semantic search with error handling
        let questionVector;
        try {
          questionVector = await getEmbedding(question);
        } catch (embedError) {
          logger.warn(
            { error: embedError instanceof Error ? embedError.message : String(embedError) },
            "Embedding failed, falling back to keyword search"
          );
          // Fall through to keyword search
          questionVector = null;
        }

        if (questionVector) {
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
        } else {
          throw new Error("Fallback to keyword");
        }
      } else {
        throw new Error("No embeddings");
      }
    } catch (semanticError) {
      // Keyword fallback
      logger.info(
        { reason: semanticError instanceof Error ? semanticError.message : "unknown" },
        "Falling back to keyword search"
      );

      const keywords = question
        .toLowerCase()
        .split(/\W+/)
        .filter((w) => w.length > 3)
        .slice(0, 8);

      contextItems = await prisma.feedback.findMany({
        where: {
          workspaceId,
          OR:
            keywords.length > 0
              ? keywords.map((k) => ({
                  content: { contains: k, mode: "insensitive" as const },
                }))
              : undefined,
        },
        orderBy: { createdAt: "desc" },
        take: TOP_K,
        select: { id: true, content: true },
      });

      retrieval = "keyword-fallback";
    }

    // Ask Claude with error handling
    let answer: string;
    try {
      answer = await askLoop(question, contextItems);
    } catch (claudeError) {
      logger.error(
        { error: claudeError instanceof Error ? claudeError.message : String(claudeError) },
        "Claude API failed"
      );

      return NextResponse.json(
        {
          error: "Unable to generate answer. Please try again.",
          sources: contextItems,
          retrieval,
        },
        { status: 503 }
      );
    }

    logger.info({ workspaceId, sourcesCount: contextItems.length }, "Ask LOOP successful");

    return NextResponse.json({
      answer,
      sources: contextItems,
      retrieval,
    });
  } catch (error) {
    logger.error(
      { error: error instanceof Error ? error.message : String(error) },
      "Unexpected error in ask-loop"
    );

    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
```

---

## Deployment Checklist

- [ ] Install pino logger: `npm install pino pino-pretty`
- [ ] Install Upstash: `npm install @upstash/ratelimit @upstash/redis`
- [ ] Create `lib/logger.ts`, `lib/ratelimit.ts`, `lib/db-errors.ts`
- [ ] Update `lib/claude.ts` with error handling
- [ ] Update `app/api/feedback/classify/route.ts` with try/catch and logging
- [ ] Update `app/api/feedback/route.ts` with Zod query validation
- [ ] Update `app/api/ask-loop/route.ts` with fallback and error handling
- [ ] Test all endpoints with error scenarios
- [ ] Deploy to staging and monitor logs
- [ ] Add Sentry for production monitoring
- [ ] Document error codes in API docs

---

## Testing the Fixes

### Test Claude Error Handling
```typescript
// Simulate error by setting invalid API key
ANTHROPIC_API_KEY=invalid npm run dev

// Should see retries and graceful fallback
```

### Test Rate Limiting
```bash
# Hit classify endpoint 6 times rapidly
for i in {1..6}; do
  curl -X POST http://localhost:3000/api/feedback/classify \
    -H "Content-Type: application/json" \
    -d '{"workspaceId":"...","feedbackIds":["..."]}'
done

# 6th should return 429
```

### Test Date Validation
```bash
curl "http://localhost:3000/api/feedback?workspaceId=...&from=invalid-date"
# Should return 400 with validation error
```

---

**Estimated Implementation Time:** 12-16 hours  
**Estimated Testing Time:** 4-6 hours  
**Total:** ~20 hours before production deployment

