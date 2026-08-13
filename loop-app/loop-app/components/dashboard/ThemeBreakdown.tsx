"use client";

import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";

export default function ThemeBreakdown({ data }: { data: { name: string; count: number }[] }) {
  if (!data.length) return <p className="text-sm text-gray-400">No themes clustered yet.</p>;

  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} layout="vertical" margin={{ left: 24 }}>
        <XAxis type="number" hide />
        <YAxis dataKey="name" type="category" width={110} tick={{ fontSize: 12 }} />
        <Tooltip />
        <Bar dataKey="count" fill="#3d5afe" radius={[0, 6, 6, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
