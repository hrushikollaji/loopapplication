import Link from "next/link";

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 text-center">
      <h1 className="text-4xl font-bold">LOOP</h1>
      <p className="max-w-md text-gray-500">AI Customer Feedback Intelligence Platform</p>
      <Link href="/login" className="rounded-lg bg-brand-500 px-5 py-2.5 text-sm font-medium text-white hover:bg-brand-600">
        Sign in
      </Link>
    </div>
  );
}
