import { describe, it, expect } from "vitest";
import { renderVocPdf, VocReportContent } from "@/lib/pdf";

const sample: VocReportContent = {
  title: "Test Report",
  periodLabel: "All time",
  generatedAt: new Date().toISOString(),
  totalFeedback: 10,
  sentimentBreakdown: [
    { sentiment: "POSITIVE", count: 6, pct: 60 },
    { sentiment: "NEGATIVE", count: 4, pct: 40 },
  ],
  topThemes: [{ name: "Pricing", count: 3, description: "Cost-related feedback" }],
  executiveSummary: "Customers are largely positive, with some concerns about pricing.",
  representativeQuotes: [{ content: "Great product overall.", sentiment: "POSITIVE", theme: "Pricing" }],
};

describe("renderVocPdf", () => {
  it("produces a non-empty PDF buffer", async () => {
    const buffer = await renderVocPdf(sample);
    expect(buffer.length).toBeGreaterThan(0);
    expect(buffer.subarray(0, 5).toString()).toBe("%PDF-");
  });
});
