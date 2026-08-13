import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import WorkspaceSwitcher from "@/components/nav/WorkspaceSwitcher";
import SignOutButton from "@/components/nav/SignOutButton";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-10 border-b border-gray-100 bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3">
          <div className="flex items-center gap-6">
            <Link href="/dashboard" className="text-lg font-semibold text-gray-900">LOOP</Link>
            <nav className="flex gap-4 text-sm text-gray-600">
              <Link href="/dashboard" className="hover:text-gray-900">Dashboard</Link>
              <Link href="/feedback" className="hover:text-gray-900">Feedback</Link>
              <Link href="/themes" className="hover:text-gray-900">Themes</Link>
              <Link href="/ask-loop" className="hover:text-gray-900">Ask LOOP</Link>
              <Link href="/reports" className="hover:text-gray-900">Reports</Link>
              <Link href="/settings" className="hover:text-gray-900">Settings</Link>
            </nav>
          </div>
          <div className="flex items-center gap-3">
            <WorkspaceSwitcher />
            <span className="text-sm text-gray-500">{session.user.email}</span>
            <SignOutButton />
          </div>
        </div>
      </header>
      <main>{children}</main>
    </div>
  );
}
