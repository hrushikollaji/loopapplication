"use client";

import { useCallback, useEffect, useState } from "react";
import { FeedbackItem, FeedbackStatus, Pagination, Sentiment } from "./types";
import SentimentBadge from "./SentimentBadge";
import UploadCsvModal from "./UploadCsvModal";
import FeedbackDetailDrawer from "./FeedbackDetailDrawer";
import { useToast } from "@/components/ui/Toast";

const PAGE_SIZE = 20;

export default function FeedbackExplorer({
  workspaceId,
  canWrite,
  canDelete,
}: {
  workspaceId: string;
  canWrite: boolean;
  canDelete: boolean;
}) {
  const [items, setItems] = useState<FeedbackItem[]>([]);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [sentiment, setSentiment] = useState<Sentiment | "">("");
  const [featureArea, setFeatureArea] = useState("");
  const [source, setSource] = useState("");
  const [status, setStatus] = useState<FeedbackStatus | "">("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);

  const [content, setContent] = useState("");
  const [newSource, setNewSource] = useState("MANUAL");
  const [showUpload, setShowUpload] = useState(false);
  const [selected, setSelected] = useState<FeedbackItem | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [classifying, setClassifying] = useState(false);
  const [classifyMsg, setClassifyMsg] = useState<string | null>(null);
  const { toast } = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({
      workspaceId,
      page: String(page),
      pageSize: String(PAGE_SIZE),
    });
    if (query) params.set("q", query);
    if (sentiment) params.set("sentiment", sentiment);
    if (featureArea) params.set("featureArea", featureArea);
    if (source) params.set("source", source);
    if (status) params.set("status", status);
    if (from) params.set("from", from);
    if (to) params.set("to", to);

    const res = await fetch(`/api/feedback?${params.toString()}`);
    const data = await res.json();
    setLoading(false);

    if (!res.ok) {
      setError(data.error || "Failed to load feedback");
      return;
    }
    setItems(data.items);
    setPagination(data.pagination);
    setSelectedIds(new Set());
  }, [workspaceId, page, query, sentiment, featureArea, source, status, from, to]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [query, sentiment, featureArea, source, status, from, to]);

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    setSelectedIds((prev) => (prev.size === items.length ? new Set() : new Set(items.map((i) => i.id))));
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this feedback item? This cannot be undone.")) return;
    const res = await fetch(`/api/feedback/${id}`, { method: "DELETE" });
    if (res.ok) {
      setSelected(null);
      toast("Feedback deleted", "success");
      load();
    } else {
      toast("Failed to delete feedback", "error");
    }
  }

  async function handleClassifySelected() {
    if (selectedIds.size === 0) return;
    setClassifying(true);
    setClassifyMsg(null);
    const res = await fetch("/api/feedback/classify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workspaceId, feedbackIds: Array.from(selectedIds) }),
    });
    const data = await res.json();
    setClassifying(false);
    if (!res.ok) {
      setClassifyMsg(data.error || "Classification failed");
      toast("Classification failed", "error");
      return;
    }
    setClassifyMsg(`Classified ${data.classified}${data.failed ? `, ${data.failed} failed` : ""}`);
    toast(`Classified ${data.classified} item${data.classified === 1 ? "" : "s"}`, "success");
    load();
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!content.trim()) return;
    const res = await fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workspaceId, content, source: newSource }),
    });
    if (!res.ok) {
      toast("Failed to add feedback", "error");
      return;
    }
    setContent("");
    setNewSource("MANUAL");
    toast("Feedback added", "success");
    load();
  }

  async function handleSimulateChannel(channel: string) {
    const res = await fetch("/api/feedback/simulate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workspaceId, channel }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || "Failed to import channel feedback", "error");
      return;
    }
    toast(`Imported ${data.imported} ${channel.toLowerCase().replace("_", " ")} items`, "success");
    load();
  }

  async function handleStatusChange(item: FeedbackItem, nextStatus: FeedbackStatus) {
    const res = await fetch(`/api/feedback/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (!res.ok) {
      toast("Failed to update status", "error");
      return;
    }
    setItems((current) => current.map((row) => (row.id === item.id ? { ...row, status: nextStatus } : row)));
    setSelected((current) => (current?.id === item.id ? { ...current, status: nextStatus } : current));
  }

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-gray-900">Feedback</h1>
        {canWrite && (
          <div className="flex flex-wrap items-center gap-2">
            {selectedIds.size > 0 && (
              <button
                onClick={handleClassifySelected}
                disabled={classifying}
                className="rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm font-medium text-brand-700 hover:bg-brand-100 disabled:opacity-60"
              >
                {classifying ? "Classifying..." : `Classify ${selectedIds.size} selected`}
              </button>
            )}
            <button
              onClick={() => setShowUpload(true)}
              className="rounded-lg bg-brand-500 px-3 py-2 text-sm font-medium text-white hover:bg-brand-600"
            >
              Upload CSV
            </button>
            <button
              onClick={() => handleSimulateChannel("SUPPORT")}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Simulate support
            </button>
          </div>
        )}
      </div>

      {classifyMsg && <p className="text-sm text-gray-500">{classifyMsg}</p>}

      {canWrite && (
        <form onSubmit={handleCreate} className="grid gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-100 md:grid-cols-[1fr_180px_auto]">
          <textarea
            required
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Add a customer quote, ticket note, survey response, or sales call insight..."
            className="min-h-20 rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
          />
          <select value={newSource} onChange={(e) => setNewSource(e.target.value)} className="h-10 rounded-lg border border-gray-300 px-3 py-2 text-sm">
            <option value="MANUAL">Manual</option>
            <option value="SUPPORT">Support ticket</option>
            <option value="APP_STORE">App store</option>
            <option value="SURVEY">Survey</option>
            <option value="SALES">Sales note</option>
            <option value="COMMUNITY">Community</option>
          </select>
          <button className="h-10 rounded-lg bg-brand-500 px-4 text-sm font-medium text-white hover:bg-brand-600">
            Add feedback
          </button>
        </form>
      )}

      <div className="flex flex-wrap gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-100">
        <input
          type="text"
          placeholder="Search feedback, customer, summary..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="min-w-[220px] flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
        />
        <select value={sentiment} onChange={(e) => setSentiment(e.target.value as Sentiment | "")} className="rounded-lg border border-gray-300 px-3 py-2 text-sm">
          <option value="">All sentiments</option>
          <option value="POSITIVE">Positive</option>
          <option value="NEUTRAL">Neutral</option>
          <option value="NEGATIVE">Negative</option>
        </select>
        <select value={source} onChange={(e) => setSource(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm">
          <option value="">All channels</option>
          <option value="MANUAL">Manual</option>
          <option value="CSV">CSV</option>
          <option value="SUPPORT">Support</option>
          <option value="APP_STORE">App store</option>
          <option value="SURVEY">Survey</option>
          <option value="SALES">Sales</option>
          <option value="COMMUNITY">Community</option>
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value as FeedbackStatus | "")} className="rounded-lg border border-gray-300 px-3 py-2 text-sm">
          <option value="">All statuses</option>
          <option value="NEW">New</option>
          <option value="REVIEWED">Reviewed</option>
          <option value="ACTIONED">Actioned</option>
        </select>
        <input
          type="text"
          placeholder="Feature area"
          value={featureArea}
          onChange={(e) => setFeatureArea(e.target.value)}
          className="w-40 rounded-lg border border-gray-300 px-3 py-2 text-sm"
        />
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" aria-label="From date" />
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" aria-label="To date" />
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-gray-100">
        <table className="min-w-full divide-y divide-gray-100 text-sm">
          <thead className="bg-gray-50">
            <tr>
              {canWrite && (
                <th className="w-10 px-4 py-3">
                  <input type="checkbox" checked={items.length > 0 && selectedIds.size === items.length} onChange={toggleSelectAll} />
                </th>
              )}
              <th className="px-4 py-3 text-left font-medium text-gray-500">Content</th>
              <th className="px-4 py-3 text-left font-medium text-gray-500">Sentiment</th>
              <th className="px-4 py-3 text-left font-medium text-gray-500">Status</th>
              <th className="px-4 py-3 text-left font-medium text-gray-500">Channel</th>
              <th className="px-4 py-3 text-left font-medium text-gray-500">Feature Area</th>
              <th className="px-4 py-3 text-left font-medium text-gray-500">Submitted</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-gray-400">Loading...</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-gray-400">No feedback matches your filters.</td></tr>
            ) : (
              items.map((item) => (
                <tr key={item.id} className="cursor-pointer hover:bg-gray-50">
                  {canWrite && (
                    <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" checked={selectedIds.has(item.id)} onChange={() => toggleSelect(item.id)} />
                    </td>
                  )}
                  <td className="max-w-md px-4 py-3 text-gray-800" onClick={() => setSelected(item)}>
                    <p className="truncate">{item.content}</p>
                  </td>
                  <td className="px-4 py-3" onClick={() => setSelected(item)}>
                    <SentimentBadge sentiment={item.sentiment} />
                  </td>
                  <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                    {canWrite ? (
                      <select value={item.status} onChange={(e) => handleStatusChange(item, e.target.value as FeedbackStatus)} className="rounded-md border border-gray-300 px-2 py-1 text-xs">
                        <option value="NEW">New</option>
                        <option value="REVIEWED">Reviewed</option>
                        <option value="ACTIONED">Actioned</option>
                      </select>
                    ) : (
                      <span className="text-xs font-medium text-gray-500">{item.status}</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-gray-500" onClick={() => setSelected(item)}>
                    {item.source.replace("_", " ")}
                  </td>
                  <td className="px-4 py-3 text-gray-500" onClick={() => setSelected(item)}>
                    {item.featureArea || "-"}
                  </td>
                  <td className="px-4 py-3 text-gray-500" onClick={() => setSelected(item)}>
                    {new Date(item.createdAt).toLocaleDateString()}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {pagination && pagination.totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-gray-500">
          <p>
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
          </p>
          <div className="flex gap-2">
            <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} className="rounded-lg border border-gray-300 px-3 py-1.5 disabled:opacity-40">
              Previous
            </button>
            <button onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))} disabled={page >= pagination.totalPages} className="rounded-lg border border-gray-300 px-3 py-1.5 disabled:opacity-40">
              Next
            </button>
          </div>
        </div>
      )}

      {showUpload && <UploadCsvModal workspaceId={workspaceId} onClose={() => setShowUpload(false)} onImported={load} />}

      {selected && (
        <FeedbackDetailDrawer
          item={selected}
          canDelete={canDelete}
          onClose={() => setSelected(null)}
          onDelete={handleDelete}
        />
      )}
    </div>
  );
}
