import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import WorkspaceSettings from "@/components/settings/WorkspaceSettings";
import CreateWorkspaceForm from "@/components/settings/CreateWorkspaceForm";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: { workspaceId?: string };
}) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");

  const workspaceId = searchParams.workspaceId || session.user.memberships[0]?.workspaceId;
  if (!workspaceId) {
    return (
      <div className="mx-auto max-w-4xl p-6">
        <p className="mb-4 text-gray-500">You're not part of any workspace yet. Create one to get started.</p>
        <CreateWorkspaceForm />
      </div>
    );
  }

  const membership = session.user.memberships.find((m) => m.workspaceId === workspaceId);
  if (!membership) redirect("/dashboard");

  if (membership.role !== "ADMIN") {
    return <div className="p-8 text-gray-500">Only workspace admins can view settings.</div>;
  }

  const workspace = await prisma.workspace.findUnique({ where: { id: workspaceId } });
  if (!workspace) redirect("/dashboard");

  return (
    <div className="mx-auto max-w-4xl p-6">
      <WorkspaceSettings
        workspaceId={workspace.id}
        workspaceName={workspace.name}
        currentUserId={session.user.id}
      />
    </div>
  );
}
