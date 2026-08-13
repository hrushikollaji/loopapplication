"use client";

type Source = { id: string; content: string };

/**
 * Renders assistant text, turning "[2]"-style citation markers (added per the
 * system prompt in lib/claude.ts askLoop()) into clickable superscripts that
 * jump to the matching entry in this message's source list below.
 */
export default function AnswerWithCitations({
  text,
  sources,
  messageId,
}: {
  text: string;
  sources: Source[];
  messageId: string;
}) {
  const parts = text.split(/(\[\d+\])/g);

  return (
    <p className="whitespace-pre-wrap text-sm text-gray-800">
      {parts.map((part, i) => {
        const match = part.match(/^\[(\d+)\]$/);
        if (!match) return <span key={i}>{part}</span>;

        const n = parseInt(match[1], 10);
        const source = sources[n - 1];
        if (!source) return <span key={i}>{part}</span>;

        return (
          <a
            key={i}
            href={`#${messageId}-source-${n}`}
            className="mx-0.5 inline-flex h-4 min-w-[1rem] items-center justify-center rounded bg-brand-100 px-1 align-super text-[10px] font-semibold text-brand-700 no-underline hover:bg-brand-200"
          >
            {n}
          </a>
        );
      })}
    </p>
  );
}
