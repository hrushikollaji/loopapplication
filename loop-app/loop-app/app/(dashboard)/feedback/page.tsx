import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import FeedbackExplorer from "@/components/feedback/FeedbackExplorer";

export default async function FeedbackPage({
  searchParams,
}: {
  searchParams: { workspaceId?: string };
}) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");

  const requested = searchParams.workspaceId;
  const membership = requested
    ? session.user.memberships.find((m) => m.workspaceId === requested)
    : session.user.memberships[0];

  if (!membership) {
    return (
      <div className="p-8 text-gray-500">
        You're not part of any workspace yet.{" "}
        <a href="/settings" className="text-brand-600 underline">
          Create one
        </a>
        .
      </div>
    );
  }

  return (
    <FeedbackExplorer
      workspaceId={membership.workspaceId}
      canWrite={membership.role === "ADMIN" || membership.role === "ANALYST"}
      canDelete={membership.role === "ADMIN"}
    />
  );
}
