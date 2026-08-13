import PDFDocument from "pdfkit";

export type VocReportContent = {
  title: string;
  periodLabel: string;
  generatedAt: string;
  totalFeedback: number;
  sentimentBreakdown: { sentiment: string; count: number; pct: number }[];
  topThemes: { name: string; count: number; description: string | null }[];
  executiveSummary: string;
  representativeQuotes: { content: string; sentiment: string | null; theme: string | null }[];
};

const SENTIMENT_COLOR: Record<string, string> = {
  POSITIVE: "#22c55e",
  NEUTRAL: "#94a3b8",
  NEGATIVE: "#ef4444",
};

/**
 * Renders a VocReportContent into a PDF buffer. Kept as a pure function of already-computed
 * data (no DB/AI calls here) so it can be regenerated on demand from Report.contentJson
 * without re-running clustering/classification/AI summary generation each download.
 */
export function renderVocPdf(content: VocReportContent): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50, size: "A4" });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    // --- Header ---
    doc.fontSize(22).fillColor("#111827").text(content.title, { align: "left" });
    doc.moveDown(0.2);
    doc.fontSize(10).fillColor("#6b7280").text(`${content.periodLabel}  ·  Generated ${new Date(content.generatedAt).toLocaleString()}`);
    doc.moveDown(1);
    doc.strokeColor("#e5e7eb").moveTo(50, doc.y).lineTo(545, doc.y).stroke();
    doc.moveDown(1);

    // --- Executive summary ---
    doc.fontSize(14).fillColor("#111827").text("Executive Summary");
    doc.moveDown(0.4);
    doc.fontSize(10.5).fillColor("#374151").text(content.executiveSummary, { align: "left", lineGap: 3 });
    doc.moveDown(1.2);

    // --- Sentiment breakdown ---
    doc.fontSize(14).fillColor("#111827").text("Sentiment Breakdown");
    doc.moveDown(0.4);
    doc.fontSize(10).fillColor("#374151").text(`Total feedback analyzed: ${content.totalFeedback}`);
    doc.moveDown(0.3);

    content.sentimentBreakdown.forEach((s) => {
      const barWidth = Math.max(2, (s.pct / 100) * 300);
      const y = doc.y;
      doc.fontSize(9.5).fillColor("#374151").text(`${s.sentiment}`, 50, y, { continued: false, width: 90 });
      doc.rect(150, y, 300, 10).fillColor("#f3f4f6").fill();
      doc.rect(150, y, barWidth, 10).fillColor(SENTIMENT_COLOR[s.sentiment] || "#3d5afe").fill();
      doc.fontSize(9.5).fillColor("#6b7280").text(`${s.count} (${s.pct.toFixed(0)}%)`, 460, y, { width: 80 });
      doc.moveDown(1.1);
    });
    doc.moveDown(0.6);

    // --- Top themes ---
    doc.fontSize(14).fillColor("#111827").text("Top Themes");
    doc.moveDown(0.4);
    content.topThemes.forEach((t) => {
      doc.fontSize(11).fillColor("#111827").text(`${t.name}  ·  ${t.count} mentions`);
      if (t.description) {
        doc.fontSize(9.5).fillColor("#6b7280").text(t.description, { lineGap: 2 });
      }
      doc.moveDown(0.5);
    });
    doc.moveDown(0.6);

    // --- Representative quotes ---
    doc.fontSize(14).fillColor("#111827").text("Representative Feedback");
    doc.moveDown(0.4);
    content.representativeQuotes.forEach((q) => {
      if (doc.y > 700) doc.addPage();
      const tag = [q.sentiment, q.theme].filter(Boolean).join(" · ");
      doc.fontSize(10).fillColor("#374151").text(`"${q.content}"`, { lineGap: 2 });
      if (tag) doc.fontSize(8.5).fillColor("#9ca3af").text(tag);
      doc.moveDown(0.6);
    });

    doc.end();
  });
}
