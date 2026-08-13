"use client";

import { useCallback, useEffect, useState } from "react";
import SentimentBadge from "@/components/feedback/SentimentBadge";
import { useToast } from "@/components/ui/Toast";

type SampleQuote = { id: string; content: string; sentiment: string | null };
type ThemeRow = {
  id: string;
  name: string;
  description: string | null;
  color: string | null;
  count: number;
  sampleQuotes: SampleQuote[];
};

export default function ThemeExplorer({
  workspaceId,
  canCluster,
}: {
  workspaceId: string;
  canCluster: boolean;
}) {
  const [themes, setThemes] = useState<ThemeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [clustering, setClustering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastRun, setLastRun] = useState<string | null>(null);
  const { toast } = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch(`/api/themes?workspaceId=${workspaceId}`);
    const data = await res.json();
    setLoading(false);
    if (res.ok) setThemes(data.themes);
  }, [workspaceId]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleRunClustering() {
    setClustering(true);
    setError(null);
    setLastRun(null);
    const res = await fetch("/api/themes/cluster", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workspaceId }),
    });
    const data = await res.json();
    setClustering(false);
    if (!res.ok) {
      setError(data.error || "Clustering failed");
      toast(data.error || "Clustering failed", "error");
      return;
    }
    setLastRun(
      `Embedded ${data.embedded} new item(s), created/updated ${data.clustersCreated} theme(s), linked ${data.itemsLinked} feedback item(s).`
    );
    toast(`Created/updated ${data.clustersCreated} theme(s)`, "success");
    load();
  }

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Themes</h1>
          <p className="text-sm text-gray-500">Auto-clustered from feedback embeddings.</p>
        </div>
        {canCluster && (
          <button
            onClick={handleRunClustering}
            disabled={clustering}
            className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-60"
          >
            {clustering ? "Clustering..." : "Run clustering"}
          </button>
        )}
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {lastRun && <p className="text-sm text-gray-500">{lastRun}</p>}

      {loading ? (
        <p className="text-sm text-gray-400">Loading...</p>
      ) : themes.length === 0 ? (
        <div className="rounded-2xl bg-white p-8 text-center text-gray-400 shadow-sm ring-1 ring-gray-100">
          No themes yet. {canCluster ? 'Click "Run clustering" to generate some from your feedback.' : "Ask an analyst to run clustering."}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {themes.map((theme) => (
            <div key={theme.id} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-gray-100">
              <div className="flex items-center justify-between">
                <span
                  className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium text-white"
                  style={{ backgroundColor: theme.color || "#3d5afe" }}
                >
                  {theme.name}
                </span>
                <span className="text-sm text-gray-400">{theme.count} items</span>
              </div>
              {theme.description && <p className="mt-2 text-sm text-gray-600">{theme.description}</p>}

              <div className="mt-4 space-y-2 border-t border-gray-100 pt-3">
                {theme.sampleQuotes.map((q) => (
                  <div key={q.id} className="flex items-start justify-between gap-2">
                    <p className="line-clamp-2 flex-1 text-sm text-gray-700">{q.content}</p>
                    <SentimentBadge sentiment={q.sentiment as any} />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
