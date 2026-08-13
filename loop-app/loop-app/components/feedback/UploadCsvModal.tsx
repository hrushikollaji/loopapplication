"use client";

import { useRef, useState } from "react";

type UploadResult = {
  imported: number;
  rejectedCount: number;
  rejected: { row: number; issues: string[] }[];
};

export default function UploadCsvModal({
  workspaceId,
  onClose,
  onImported,
}: {
  workspaceId: string;
  onClose: () => void;
  onImported: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UploadResult | null>(null);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    const file = fileInputRef.current?.files?.[0];
    if (!file) {
      setError("Choose a CSV file first");
      return;
    }

    setBusy(true);
    setError(null);
    setResult(null);

    const formData = new FormData();
    formData.append("file", file);
    formData.append("workspaceId", workspaceId);

    const res = await fetch("/api/feedback/upload", { method: "POST", body: formData });
    const data = await res.json();
    setBusy(false);

    if (!res.ok) {
      setError(data.error || "Upload failed");
      return;
    }

    setResult(data);
    if (data.imported > 0) onImported();
  }

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/30 p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between">
          <h2 className="text-lg font-semibold text-gray-900">Upload CSV</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">✕</button>
        </div>
        <p className="mt-1 text-sm text-gray-500">
          Columns expected: <code className="rounded bg-gray-100 px-1">content</code> (required),{" "}
          <code className="rounded bg-gray-100 px-1">customerName</code>,{" "}
          <code className="rounded bg-gray-100 px-1">customerEmail</code>,{" "}
          <code className="rounded bg-gray-100 px-1">rating</code> (1–5).
        </p>

        <form onSubmit={handleUpload} className="mt-4 space-y-3">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className="block w-full text-sm text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-500 file:px-3 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-brand-600"
          />
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-60"
          >
            {busy ? "Uploading..." : "Upload"}
          </button>
        </form>

        {result && (
          <div className="mt-5 rounded-xl border border-gray-100 bg-gray-50 p-4 text-sm">
            <p className="font-medium text-gray-900">
              Imported {result.imported} row{result.imported === 1 ? "" : "s"}
              {result.rejectedCount > 0 && `, rejected ${result.rejectedCount}`}
            </p>
            {result.rejected.length > 0 && (
              <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-gray-600">
                {result.rejected.map((r) => (
                  <li key={r.row}>
                    Row {r.row}: {r.issues.join("; ")}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
