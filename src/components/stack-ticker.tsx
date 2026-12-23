const STACK = [
  "Next.js 16",
  "React 19",
  "TypeScript",
  "Tailwind CSS",
  "Supabase",
  "Polar.sh",
  "Vercel AI SDK",
  "MCP",
  "Resend",
  "Vercel",
];

export function StackTicker() {
  const items = [...STACK, ...STACK];

  return (
    <div className="overflow-hidden border-b border-ink-line bg-ink-800 py-3">
      <div className="marquee-track" aria-hidden="true">
        {items.map((item, index) => (
          <span
            key={`${item}-${index}`}
            className="flex items-center gap-6 whitespace-nowrap px-6 font-mono text-[11px] uppercase tracking-[0.2em] text-paper-muted"
          >
            {item}
            <span className="block h-1 w-1 bg-flare" />
          </span>
        ))}
      </div>
      <p className="sr-only">
        Built with {STACK.join(", ")}.
      </p>
    </div>
  );
}
