"use client";

import { useRef, useState } from "react";
import AnswerWithCitations from "./AnswerWithCitations";

type Source = { id: string; content: string };
type Message =
  | { id: string; role: "user"; content: string }
  | { id: string; role: "assistant"; content: string; sources: Source[]; retrieval: string }
  | { id: string; role: "error"; content: string };

const SUGGESTIONS = [
  "What are customers most frustrated about?",
  "Summarize recent feedback about pricing",
  "What's driving positive sentiment lately?",
];

export default function AskLoopChat({ workspaceId }: { workspaceId: string }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  async function ask(q: string) {
    if (!q.trim() || busy) return;

    const userMsg: Message = { id: crypto.randomUUID(), role: "user", content: q };
    setMessages((prev) => [...prev, userMsg]);
    setQuestion("");
    setBusy(true);

    const res = await fetch("/api/ask-loop", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workspaceId, question: q }),
    });
    const data = await res.json();
    setBusy(false);

    if (!res.ok) {
      setMessages((prev) => [
        ...prev,
        { id: crypto.randomUUID(), role: "error", content: data.error?.formErrors?.[0] || data.error || "Something went wrong." },
      ]);
      return;
    }

    setMessages((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        role: "assistant",
        content: data.answer,
        sources: data.sources || [],
        retrieval: data.retrieval,
      },
    ]);

    setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    ask(question);
  }

  return (
    <div className="mx-auto flex h-[calc(100vh-57px)] max-w-3xl flex-col p-6">
      <div>
        <h1 className="text-2xl font-semibold text-gray-900">Ask LOOP</h1>
        <p className="text-sm text-gray-500">
          Answers are grounded strictly in your stored feedback — LOOP will say so if it doesn't have enough to answer.
        </p>
      </div>

      <div className="mt-4 flex-1 space-y-4 overflow-y-auto">
        {messages.length === 0 && (
          <div className="space-y-2 pt-4">
            <p className="text-sm text-gray-400">Try asking:</p>
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                onClick={() => ask(s)}
                className="block w-full rounded-xl border border-gray-200 px-4 py-2.5 text-left text-sm text-gray-600 hover:border-brand-300 hover:bg-brand-50"
              >
                {s}
              </button>
            ))}
          </div>
        )}

        {messages.map((m) => {
          if (m.role === "user") {
            return (
              <div key={m.id} className="flex justify-end">
                <div className="max-w-[80%] rounded-2xl bg-brand-500 px-4 py-2.5 text-sm text-white">
                  {m.content}
                </div>
              </div>
            );
          }
          if (m.role === "error") {
            return (
              <div key={m.id} className="rounded-2xl bg-red-50 px-4 py-2.5 text-sm text-red-700 ring-1 ring-red-100">
                {m.content}
              </div>
            );
          }
          return (
            <div key={m.id} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-100">
              <AnswerWithCitations text={m.content} sources={m.sources} messageId={m.id} />

              {m.sources.length > 0 && (
                <div className="mt-3 space-y-1.5 border-t border-gray-100 pt-3">
                  <p className="text-xs font-medium uppercase text-gray-400">Sources</p>
                  {m.sources.map((s, i) => (
                    <p key={s.id} id={`${m.id}-source-${i + 1}`} className="scroll-mt-20 text-xs text-gray-500">
                      <span className="font-medium text-gray-400">[{i + 1}]</span> {s.content}
                    </p>
                  ))}
                </div>
              )}
              {m.retrieval === "keyword-fallback" && (
                <p className="mt-2 text-xs text-amber-600">
                  Using keyword search — run theme clustering to enable semantic retrieval.
                </p>
              )}
            </div>
          );
        })}

        {busy && <p className="text-sm text-gray-400">LOOP is thinking...</p>}
        <div ref={bottomRef} />
      </div>

      <form onSubmit={handleSubmit} className="mt-4 flex gap-2">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask a question about your customer feedback..."
          className="flex-1 rounded-xl border border-gray-300 px-4 py-2.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
        />
        <button
          type="submit"
          disabled={busy || !question.trim()}
          className="rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-60"
        >
          Ask
        </button>
      </form>
    </div>
  );
}
