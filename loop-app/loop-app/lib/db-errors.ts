import { logger } from "@/lib/logger";

export class DatabaseError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly statusCode: number = 500
  ) {
    super(message);
    this.name = "DatabaseError";
  }
}

/**
 * Handle Prisma errors and convert to user-friendly HTTP responses
 * Supports common error codes: P2002 (unique), P2003 (FK), P2025 (not found), P2024 (timeout)
 */
export function handlePrismaError(error: any, context: string): DatabaseError {
  logger.error({ error: String(error), code: error?.code, context }, "Database error");

  // P2002: Unique constraint violation
  if (error?.code === "P2002") {
    const field = error?.meta?.target?.[0] || "field";
    return new DatabaseError(
      `A record with this ${field} already exists`,
      "UNIQUE_CONSTRAINT",
      409
    );
  }

  // P2003: Foreign key constraint violation
  if (error?.code === "P2003") {
    return new DatabaseError(
      "Referenced record not found",
      "FK_VIOLATION",
      400
    );
  }

  // P2025: Record not found
  if (error?.code === "P2025") {
    return new DatabaseError(
      "Record not found",
      "NOT_FOUND",
      404
    );
  }

  // P2024: Database connection timeout
  if (error?.code === "P2024") {
    return new DatabaseError(
      "Database connection timeout. Please try again.",
      "TIMEOUT",
      503
    );
  }

  // P2028: Transaction API error
  if (error?.code === "P2028") {
    return new DatabaseError(
      "Database transaction failed. Please try again.",
      "TRANSACTION_ERROR",
      503
    );
  }

  // Generic database error
  return new DatabaseError(
    "Database operation failed",
    error?.code || "UNKNOWN",
    500
  );
}
