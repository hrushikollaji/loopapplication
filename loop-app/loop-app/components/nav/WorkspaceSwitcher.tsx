"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

type WorkspaceOption = { id: string; name: string; myRole: string };

export default function WorkspaceSwitcher() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [workspaces, setWorkspaces] = useState<WorkspaceOption[]>([]);

  useEffect(() => {
    fetch("/api/workspaces")
      .then((r) => r.json())
      .then((d) => setWorkspaces(d.workspaces || []));
  }, []);

  const current = searchParams.get("workspaceId") || workspaces[0]?.id || "";

  function handleChange(id: string) {
    const url = new URL(window.location.href);
    url.searchParams.set("workspaceId", id);
    router.push(url.pathname + url.search);
  }

  if (workspaces.length <= 1) return null;

  return (
    <select
      value={current}
      onChange={(e) => handleChange(e.target.value)}
      className="rounded-lg border border-gray-300 px-2 py-1 text-sm"
    >
      {workspaces.map((w) => (
        <option key={w.id} value={w.id}>
          {w.name} ({w.myRole.toLowerCase()})
        </option>
      ))}
    </select>
  );
}
