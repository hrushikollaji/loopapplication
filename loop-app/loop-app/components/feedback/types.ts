export type Sentiment = "POSITIVE" | "NEUTRAL" | "NEGATIVE";
export type FeedbackStatus = "NEW" | "REVIEWED" | "ACTIONED";

export type ThemeLink = { theme: { id: string; name: string; color: string | null } };

export type FeedbackItem = {
  id: string;
  content: string;
  customerName: string | null;
  customerEmail: string | null;
  rating: number | null;
  source: string;
  status: FeedbackStatus;
  sentiment: Sentiment | null;
  sentimentConfidence: number | null;
  featureArea: string | null;
  aiSummary: string | null;
  classifiedAt: string | null;
  createdAt: string;
  themes: ThemeLink[];
};

export type Pagination = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};
