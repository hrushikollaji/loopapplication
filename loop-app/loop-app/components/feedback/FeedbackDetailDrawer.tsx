"use client";

import { FeedbackItem } from "./types";
import SentimentBadge from "./SentimentBadge";

export default function FeedbackDetailDrawer({
  item,
  canDelete,
  onClose,
  onDelete,
}: {
  item: FeedbackItem;
  canDelete: boolean;
  onClose: () => void;
  onDelete: (id: string) => void;
}) {
  return (
    <div className="fixed inset-0 z-20 flex justify-end bg-black/20">
      <div className="h-full w-full max-w-md overflow-y-auto bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between">
          <h2 className="text-lg font-semibold text-gray-900">Feedback Detail</h2>
          <button onClick={onClose} className="text-sm font-medium text-gray-500 hover:text-gray-700">
            Close
          </button>
        </div>

        <div className="mt-4 space-y-4 text-sm">
          <div>
            <p className="text-xs font-medium uppercase text-gray-400">Content</p>
            <p className="mt-1 whitespace-pre-wrap text-gray-800">{item.content}</p>
          </div>

          <div className="flex flex-wrap gap-2">
            <SentimentBadge sentiment={item.sentiment} />
            <span className="inline-flex items-center rounded-full bg-gray-50 px-2 py-0.5 text-xs font-medium text-gray-600 ring-1 ring-gray-200">
              {item.status}
            </span>
            {item.featureArea && (
              <span className="inline-flex items-center rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700 ring-1 ring-brand-100">
                {item.featureArea}
              </span>
            )}
            {item.sentimentConfidence != null && (
              <span className="inline-flex items-center rounded-full bg-gray-50 px-2 py-0.5 text-xs text-gray-500 ring-1 ring-gray-200">
                {Math.round(item.sentimentConfidence * 100)}% confidence
              </span>
            )}
          </div>

          {item.aiSummary && (
            <div>
              <p className="text-xs font-medium uppercase text-gray-400">AI Summary</p>
              <p className="mt-1 text-gray-700">{item.aiSummary}</p>
            </div>
          )}

          {item.themes.length > 0 && (
            <div>
              <p className="text-xs font-medium uppercase text-gray-400">Themes</p>
              <div className="mt-1 flex flex-wrap gap-2">
                {item.themes.map((themeLink) => (
                  <span
                    key={themeLink.theme.id}
                    className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium text-white"
                    style={{ backgroundColor: themeLink.theme.color || "#3d5afe" }}
                  >
                    {themeLink.theme.name}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 border-t border-gray-100 pt-4 text-gray-500">
            <div>
              <p className="text-xs font-medium uppercase text-gray-400">Customer</p>
              <p>{item.customerName || "-"}</p>
            </div>
            <div>
              <p className="text-xs font-medium uppercase text-gray-400">Rating</p>
              <p>{item.rating ? `${item.rating} / 5` : "-"}</p>
            </div>
            <div>
              <p className="text-xs font-medium uppercase text-gray-400">Channel</p>
              <p>{item.source.replace("_", " ")}</p>
            </div>
            <div>
              <p className="text-xs font-medium uppercase text-gray-400">Submitted</p>
              <p>{new Date(item.createdAt).toLocaleString()}</p>
            </div>
          </div>

          {canDelete && (
            <button
              onClick={() => onDelete(item.id)}
              className="mt-2 w-full rounded-lg border border-red-200 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
            >
              Delete feedback
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
