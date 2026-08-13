import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { logger } from "@/lib/logger";

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const MODEL = process.env.CLAUDE_MODEL || "claude-sonnet-4-6";

// --- Error handling ---
export class ClaudeError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly retryable: boolean,
    public readonly originalError?: Error
  ) {
    super(message);
    this.name = "ClaudeError";
  }
}

async function sleepMs(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// --- Structured classification schema ---
export const ClassificationSchema = z.object({
  sentiment: z.enum(["POSITIVE", "NEUTRAL", "NEGATIVE"]),
  sentimentConfidence: z.number().min(0).max(1),
  themeName: z.string().min(1).max(60),
  featureArea: z.string().min(1).max(60),
  summary: z.string().max(280),
});
export type Classification = z.infer<typeof ClassificationSchema>;

/**
 * Classifies a single piece of feedback into structured JSON with retry logic.
 * Never invents facts: only labels sentiment/theme/feature area based on the text given.
 */
export async function classifyFeedback(
  content: string,
  retryCount = 0
): Promise<Classification> {
  const MAX_RETRIES = 3;

  try {
    logger.debug({ contentLength: content.length, retryCount }, "Classifying feedback");

    const message = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 500,
      system: `You are a feedback classification engine for LOOP, a customer feedback intelligence platform.
Given a single customer feedback message, respond with ONLY a JSON object (no markdown, no preamble) matching this exact shape:
{
  "sentiment": "POSITIVE" | "NEUTRAL" | "NEGATIVE",
  "sentimentConfidence": number between 0 and 1,
  "themeName": short theme label (e.g. "Pricing", "Onboarding", "Bug Report"),
  "featureArea": short product area label (e.g. "Checkout", "Mobile App", "Support"),
  "summary": one-sentence neutral summary of the feedback, under 280 characters
}
Base every field strictly on the text provided. Do not fabricate details not present in the feedback.`,
      messages: [{ role: "user", content }],
    });

    // Extract text safely
    const textBlock = message.content.find((b) => b.type === "text");
    if (!textBlock || textBlock.type !== "text") {
      throw new ClaudeError(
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
        { raw: text.slice(0, 200), error: parseError instanceof Error ? parseError.message : String(parseError) },
        "Failed to parse Claude JSON response"
      );
      throw new ClaudeError(
        `Invalid JSON from Claude: ${parseError instanceof Error ? parseError.message : String(parseError)}`,
        "INVALID_JSON",
        true,
        parseError instanceof Error ? parseError : undefined
      );
    }

    // Validate against schema
    let validated;
    try {
      validated = ClassificationSchema.parse(parsed);
    } catch (schemaError) {
      logger.warn(
        { parsed, error: schemaError instanceof Error ? schemaError.message : String(schemaError) },
        "Schema validation failed"
      );
      throw new ClaudeError(
        `Classification schema validation failed`,
        "SCHEMA_VALIDATION_FAILED",
        false,
        schemaError instanceof Error ? schemaError : undefined
      );
    }

    logger.debug({ sentiment: validated.sentiment, themeName: validated.themeName }, "Classification successful");

    return validated;
  } catch (error) {
    // Classify error type
    let retryable = false;
    let code = "UNKNOWN";

    if (error instanceof ClaudeError) {
      retryable = error.retryable;
      code = error.code;
    } else if (error instanceof z.ZodError) {
      code = "SCHEMA_VALIDATION_FAILED";
      retryable = false;
    } else if (error instanceof Error) {
      const msg = error.message.toLowerCase();
      if (msg.includes("401") || msg.includes("403") || msg.includes("unauthorized")) {
        code = "AUTH_ERROR";
        retryable = false;
      } else if (msg.includes("429") || msg.includes("rate limit")) {
        code = "RATE_LIMIT";
        retryable = true;
      } else if (msg.includes("timeout") || msg.includes("timed out")) {
        code = "TIMEOUT";
        retryable = true;
      } else if (msg.includes("connection") || msg.includes("network")) {
        code = "NETWORK_ERROR";
        retryable = true;
      }
    }

    // Retry logic with exponential backoff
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
      {
        error: error instanceof Error ? error.message : String(error),
        code,
        retryable,
        retryCount,
        contentLength: content.length,
      },
      "Classification failed permanently"
    );

    throw new ClaudeError(
      error instanceof Error ? error.message : "Unknown error",
      code,
      false,
      error instanceof Error ? error : undefined
    );
  }
}

/**
 * Ask LOOP (RAG): answers a question strictly from the supplied feedback context.
 * Refuses to speculate when context is insufficient. Includes error handling and retry logic.
 */
export async function askLoop(
  question: string,
  contextItems: { id: string; content: string }[],
  retryCount = 0
): Promise<string> {
  const MAX_RETRIES = 2;

  try {
    const contextBlock = contextItems
      .map((c, i) => `[${i + 1}] (id:${c.id}) ${c.content}`)
      .join("\n");

    logger.debug({ questionLength: question.length, contextCount: contextItems.length }, "Running Ask LOOP query");

    const message = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 800,
      system: `You are Ask LOOP, an assistant that answers questions ONLY using the customer feedback excerpts provided below.
Rules:
- Never hallucinate or use outside knowledge.
- If the provided feedback does not contain enough information to answer, say so explicitly instead of guessing.
- Cite feedback by its bracketed number, e.g. [2], when referencing specific items.
- Be concise and factual.

FEEDBACK CONTEXT:
${contextBlock || "(no matching feedback found)"}`,
      messages: [{ role: "user", content: question }],
    });

    const answer = message.content.find((b) => b.type === "text")?.text ?? "";

    logger.debug({ answerLength: answer.length }, "Ask LOOP query successful");

    return answer;
  } catch (error) {
    // Determine if error is retryable
    let retryable = false;
    let code = "UNKNOWN";

    if (error instanceof Error) {
      const msg = error.message.toLowerCase();
      if (msg.includes("429") || msg.includes("rate limit")) {
        code = "RATE_LIMIT";
        retryable = true;
      } else if (msg.includes("timeout") || msg.includes("timed out")) {
        code = "TIMEOUT";
        retryable = true;
      } else if (msg.includes("connection") || msg.includes("network")) {
        code = "NETWORK_ERROR";
        retryable = true;
      } else if (msg.includes("401") || msg.includes("403")) {
        code = "AUTH_ERROR";
        retryable = false;
      }
    }

    // Retry with exponential backoff
    if (retryable && retryCount < MAX_RETRIES) {
      const backoffMs = Math.min(1000 * Math.pow(2, retryCount), 5000);
      logger.warn(
        { retryCount, backoffMs, code },
        "Retrying Ask LOOP after backoff"
      );
      await sleepMs(backoffMs);
      return askLoop(question, contextItems, retryCount + 1);
    }

    logger.error(
      {
        error: error instanceof Error ? error.message : String(error),
        code,
        retryable,
        retryCount,
      },
      "Ask LOOP failed permanently"
    );

    throw new ClaudeError(
      error instanceof Error ? error.message : "Ask LOOP query failed",
      code,
      false,
      error instanceof Error ? error : undefined
    );
  }
}

function stripJsonFences(text: string): string {
  return text.replace(/```json\s*|\s*```/g, "").trim();
}

// --- Voice of Customer executive summary ---
/**
 * Writes a short narrative summary for a VoC report. Grounded strictly in the
 * pre-computed stats and quotes passed in — Claude is summarizing numbers we
 * already calculated in the database, never inventing its own figures.
 */
export async function generateExecutiveSummary(
  input: {
    periodLabel: string;
    totalFeedback: number;
    sentimentBreakdown: { sentiment: string; count: number }[];
    topThemes: { name: string; count: number }[];
    sampleQuotes: string[];
  },
  retryCount = 0
): Promise<string> {
  const MAX_RETRIES = 2;

  try {
    logger.debug({ periodLabel: input.periodLabel }, "Generating executive summary");

    const message = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 400,
      system: `You write the executive summary section of a Voice of Customer report for LOOP.
You will be given exact pre-computed statistics and a handful of real customer quotes.
Rules:
- Use ONLY the numbers given to you. Never invent, round unusually, or estimate figures not provided.
- Write 3-5 sentences, plain prose, no headers or bullet points.
- Reference specific themes or sentiment patterns from the data given.
- Do not speculate about causes not evidenced in the quotes provided.`,
      messages: [
        {
          role: "user",
          content: JSON.stringify(input, null, 2),
        },
      ],
    });

    const summary = message.content.find((b) => b.type === "text")?.text ?? "";

    logger.debug({ summaryLength: summary.length }, "Executive summary generated");

    return summary;
  } catch (error) {
    let retryable = false;
    let code = "UNKNOWN";

    if (error instanceof Error) {
      const msg = error.message.toLowerCase();
      if (msg.includes("429") || msg.includes("rate limit")) {
        code = "RATE_LIMIT";
        retryable = true;
      } else if (msg.includes("timeout")) {
        code = "TIMEOUT";
        retryable = true;
      }
    }

    if (retryable && retryCount < MAX_RETRIES) {
      const backoffMs = Math.min(1000 * Math.pow(2, retryCount), 5000);
      logger.warn({ retryCount, backoffMs, code }, "Retrying executive summary");
      await sleepMs(backoffMs);
      return generateExecutiveSummary(input, retryCount + 1);
    }

    logger.error(
      { error: error instanceof Error ? error.message : String(error), code },
      "Executive summary generation failed"
    );

    throw new ClaudeError(
      error instanceof Error ? error.message : "Executive summary generation failed",
      code,
      false,
      error instanceof Error ? error : undefined
    );
  }
}

// --- Theme labeling for clustering ---
export const ThemeLabelSchema = z.object({
  name: z.string().min(1).max(60),
  description: z.string().max(200),
});
export type ThemeLabel = z.infer<typeof ThemeLabelSchema>;

/**
 * Given a handful of feedback excerpts that clustered together (by embedding similarity),
 * ask Claude for a short human-readable theme name + description.
 * Grounded strictly in the provided excerpts — no outside assumptions about the product.
 */
export async function generateThemeLabel(
  sampleQuotes: string[],
  retryCount = 0
): Promise<ThemeLabel> {
  const MAX_RETRIES = 2;

  try {
    const quotesBlock = sampleQuotes.map((q, i) => `${i + 1}. ${q}`).join("\n");

    logger.debug({ quoteCount: sampleQuotes.length }, "Generating theme label");

    const message = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 200,
      system: `You label clusters of customer feedback for LOOP. Given several feedback excerpts that were
grouped together because they discuss similar things, respond with ONLY a JSON object (no markdown):
{ "name": short theme label under 5 words, e.g. "Slow Checkout", "description": one sentence describing what this theme covers }
Base the label strictly on the excerpts given — do not invent product details not present in them.`,
      messages: [{ role: "user", content: quotesBlock }],
    });

    const text = message.content.find((b) => b.type === "text")?.text ?? "{}";

    let parsed;
    try {
      parsed = JSON.parse(stripJsonFences(text));
    } catch (parseError) {
      logger.warn({ raw: text.slice(0, 100) }, "Failed to parse theme label JSON");
      throw new ClaudeError(
        "Invalid JSON in theme label response",
        "INVALID_JSON",
        true,
        parseError instanceof Error ? parseError : undefined
      );
    }

    const validated = ThemeLabelSchema.parse(parsed);

    logger.debug({ themeName: validated.name }, "Theme label generated");

    return validated;
  } catch (error) {
    let retryable = false;
    let code = "UNKNOWN";

    if (error instanceof ClaudeError) {
      retryable = error.retryable;
      code = error.code;
    } else if (error instanceof z.ZodError) {
      code = "SCHEMA_VALIDATION_FAILED";
      retryable = false;
    } else if (error instanceof Error) {
      const msg = error.message.toLowerCase();
      if (msg.includes("429") || msg.includes("rate limit")) {
        code = "RATE_LIMIT";
        retryable = true;
      } else if (msg.includes("timeout")) {
        code = "TIMEOUT";
        retryable = true;
      }
    }

    if (retryable && retryCount < MAX_RETRIES) {
      const backoffMs = Math.min(1000 * Math.pow(2, retryCount), 5000);
      logger.warn({ retryCount, backoffMs, code }, "Retrying theme label");
      await sleepMs(backoffMs);
      return generateThemeLabel(sampleQuotes, retryCount + 1);
    }

    logger.error(
      { error: error instanceof Error ? error.message : String(error), code },
      "Theme label generation failed"
    );

    throw new ClaudeError(
      error instanceof Error ? error.message : "Theme label generation failed",
      code,
      false,
      error instanceof Error ? error : undefined
    );
  }
}
