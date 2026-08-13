import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import SentimentChart from "@/components/dashboard/SentimentChart";
import ThemeBreakdown from "@/components/dashboard/ThemeBreakdown";
import StatCard from "@/components/dashboard/StatCard";

export default async function DashboardPage({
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
  const workspaceId = membership.workspaceId;

  const [total, sentimentCounts, themes] = await Promise.all([
    prisma.feedback.count({ where: { workspaceId } }),
    prisma.feedback.groupBy({ by: ["sentiment"], where: { workspaceId }, _count: true }),
    prisma.theme.findMany({
      where: { workspaceId },
      include: { _count: { select: { feedbackLinks: true } } },
      orderBy: { feedbackLinks: { _count: "desc" } },
      take: 8,
    }),
  ]);

  const sentimentData = sentimentCounts.map((s) => ({
    name: s.sentiment ?? "Unclassified",
    value: s._count,
  }));
  const themeData = themes.map((t) => ({ name: t.name, count: t._count.feedbackLinks }));

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <h1 className="text-2xl font-semibold text-gray-900">Dashboard</h1>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Total Feedback" value={total} />
        <StatCard
          label="Positive"
          value={sentimentData.find((s) => s.name === "POSITIVE")?.value ?? 0}
        />
        <StatCard
          label="Negative"
          value={sentimentData.find((s) => s.name === "NEGATIVE")?.value ?? 0}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-gray-100">
          <h2 className="mb-4 text-sm font-medium text-gray-700">Sentiment Distribution</h2>
          <SentimentChart data={sentimentData} />
        </div>
        <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-gray-100">
          <h2 className="mb-4 text-sm font-medium text-gray-700">Top Themes</h2>
          <ThemeBreakdown data={themeData} />
        </div>
      </div>
    </div>
  );
}
