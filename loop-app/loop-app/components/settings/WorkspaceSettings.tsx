"use client";

import { useEffect, useState } from "react";
import { useToast } from "@/components/ui/Toast";

type Role = "ADMIN" | "ANALYST" | "VIEWER";
type Member = {
  userId: string;
  role: Role;
  user: { id: string; name: string | null; email: string };
};

export default function WorkspaceSettings({
  workspaceId,
  workspaceName,
  currentUserId,
}: {
  workspaceId: string;
  workspaceName: string;
  currentUserId: string;
}) {
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<Role>("VIEWER");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();

  async function loadMembers() {
    setLoading(true);
    const res = await fetch(`/api/workspaces/${workspaceId}/members`);
    const data = await res.json();
    if (res.ok) setMembers(data.members);
    setLoading(false);
  }

  useEffect(() => {
    loadMembers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId]);

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const res = await fetch(`/api/workspaces/${workspaceId}/members`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: inviteEmail, role: inviteRole }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(data.error?.formErrors?.[0] || data.error || "Failed to invite");
      return;
    }
    setInviteEmail("");
    setInviteRole("VIEWER");
    toast("Invite sent", "success");
    loadMembers();
  }

  async function handleRoleChange(userId: string, role: Role) {
    setError(null);
    const res = await fetch(`/api/workspaces/${workspaceId}/members`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, role }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to update role");
      toast(data.error || "Failed to update role", "error");
      return;
    }
    toast("Role updated", "success");
    loadMembers();
  }

  async function handleRemove(userId: string) {
    if (!confirm("Remove this member from the workspace?")) return;
    setError(null);
    const res = await fetch(`/api/workspaces/${workspaceId}/members`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to remove member");
      toast(data.error || "Failed to remove member", "error");
      return;
    }
    toast("Member removed", "success");
    loadMembers();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-gray-900">{workspaceName}</h1>
        <p className="mt-1 text-sm text-gray-500">Manage members and roles for this workspace.</p>
      </div>

      <form onSubmit={handleInvite} className="flex flex-wrap items-end gap-3 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-gray-100">
        <div className="min-w-[220px] flex-1">
          <label className="block text-sm font-medium text-gray-700">Invite by email</label>
          <input
            type="email"
            required
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            placeholder="teammate@company.com"
            className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700">Role</label>
          <select
            value={inviteRole}
            onChange={(e) => setInviteRole(e.target.value as Role)}
            className="mt-1 rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
          >
            <option value="VIEWER">Viewer</option>
            <option value="ANALYST">Analyst</option>
            <option value="ADMIN">Admin</option>
          </select>
        </div>
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-60"
        >
          {busy ? "Inviting..." : "Invite"}
        </button>
      </form>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-gray-100">
        <table className="min-w-full divide-y divide-gray-100 text-sm">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-4 py-3 text-left font-medium text-gray-500">Member</th>
              <th className="px-4 py-3 text-left font-medium text-gray-500">Role</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? (
              <tr><td colSpan={3} className="px-4 py-6 text-center text-gray-400">Loading...</td></tr>
            ) : members.length === 0 ? (
              <tr><td colSpan={3} className="px-4 py-6 text-center text-gray-400">No members yet.</td></tr>
            ) : (
              members.map((m) => (
                <tr key={m.userId}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-gray-900">{m.user.name || m.user.email}</p>
                    <p className="text-gray-500">{m.user.email}</p>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={m.role}
                      onChange={(e) => handleRoleChange(m.userId, e.target.value as Role)}
                      className="rounded-lg border border-gray-300 px-2 py-1 text-sm"
                    >
                      <option value="VIEWER">Viewer</option>
                      <option value="ANALYST">Analyst</option>
                      <option value="ADMIN">Admin</option>
                    </select>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => handleRemove(m.userId)}
                      className="text-red-600 hover:text-red-700"
                    >
                      Remove
                    </button>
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
