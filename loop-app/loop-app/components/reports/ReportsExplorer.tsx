"use client";

import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/components/ui/Toast";

type ReportRow = {
  id: string;
  title: string;
  status: "PENDING" | "GENERATING" | "READY" | "FAILED";
  periodStart: string | null;
  periodEnd: string | null;
  createdAt: string;
};

const STATUS_STYLES: Record<string, string> = {
  READY: "bg-green-50 text-green-700 ring-green-200",
  GENERATING: "bg-amber-50 text-amber-700 ring-amber-200",
  PENDING: "bg-gray-50 text-gray-600 ring-gray-200",
  FAILED: "bg-red-50 text-red-700 ring-red-200",
};

export default function ReportsExplorer({
  workspaceId,
  canGenerate,
}: {
  workspaceId: string;
  canGenerate: boolean;
}) {
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [periodStart, setPeriodStart] = useState("");
  const [periodEnd, setPeriodEnd] = useState("");
  const { toast } = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch(`/api/reports/voc?workspaceId=${workspaceId}`);
    const data = await res.json();
    setLoading(false);
    if (res.ok) setReports(data.reports);
  }, [workspaceId]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setGenerating(true);
    setError(null);
    const res = await fetch("/api/reports/voc", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        workspaceId,
        periodStart: periodStart ? new Date(periodStart).toISOString() : undefined,
        periodEnd: periodEnd ? new Date(periodEnd).toISOString() : undefined,
      }),
    });
    const data = await res.json();
    setGenerating(false);
    if (!res.ok) {
      setError(data.error || "Failed to generate report");
      toast(data.error || "Failed to generate report", "error");
      return;
    }
    toast("Report generated", "success");
    load();
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold text-gray-900">Voice of Customer Reports</h1>
        <p className="text-sm text-gray-500">Sentiment trends, top themes, and representative quotes — exportable as PDF.</p>
      </div>

      {canGenerate && (
        <form onSubmit={handleGenerate} className="flex flex-wrap items-end gap-3 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-gray-100">
          <div>
            <label className="block text-sm font-medium text-gray-700">From (optional)</label>
            <input
              type="date"
              value={periodStart}
              onChange={(e) => setPeriodStart(e.target.value)}
              className="mt-1 rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700">To (optional)</label>
            <input
              type="date"
              value={periodEnd}
              onChange={(e) => setPeriodEnd(e.target.value)}
              className="mt-1 rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={generating}
            className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-60"
          >
            {generating ? "Generating..." : "Generate Report"}
          </button>
        </form>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-gray-100">
        <table className="min-w-full divide-y divide-gray-100 text-sm">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-4 py-3 text-left font-medium text-gray-500">Report</th>
              <th className="px-4 py-3 text-left font-medium text-gray-500">Status</th>
              <th className="px-4 py-3 text-left font-medium text-gray-500">Created</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? (
              <tr><td colSpan={4} className="px-4 py-6 text-center text-gray-400">Loading...</td></tr>
            ) : reports.length === 0 ? (
              <tr><td colSpan={4} className="px-4 py-6 text-center text-gray-400">No reports yet.</td></tr>
            ) : (
              reports.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-medium text-gray-900">{r.title}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${STATUS_STYLES[r.status]}`}>
                      {r.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-gray-500">{new Date(r.createdAt).toLocaleString()}</td>
                  <td className="px-4 py-3 text-right">
                    {r.status === "READY" && (
                      <a
                        href={`/api/reports/${r.id}/pdf`}
                        className="text-brand-600 hover:text-brand-700"
                      >
                        Download PDF
                      </a>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
