import { Sentiment } from "./types";

const STYLES: Record<string, string> = {
  POSITIVE: "bg-green-50 text-green-700 ring-green-200",
  NEUTRAL: "bg-gray-50 text-gray-600 ring-gray-200",
  NEGATIVE: "bg-red-50 text-red-700 ring-red-200",
};

export default function SentimentBadge({ sentiment }: { sentiment: Sentiment | null }) {
  if (!sentiment) {
    return (
      <span className="inline-flex items-center rounded-full bg-gray-50 px-2 py-0.5 text-xs font-medium text-gray-400 ring-1 ring-gray-200">
        Unclassified
      </span>
    );
  }
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${STYLES[sentiment]}`}>
      {sentiment.charAt(0) + sentiment.slice(1).toLowerCase()}
    </span>
  );
}
