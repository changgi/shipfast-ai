export type PostBlock =
  | { type: "p" | "h2" | "quote"; text: string }
  | { type: "ul"; items: string[] };

export type Post = {
  slug: string;
  title: string;
  description: string;
  date: string; // ISO date
  readingMinutes: number;
  kicker: string;
  blocks: PostBlock[];
};

export const POSTS: readonly Post[] = [
  {
    slug: "why-ai-saas-needs-a-boilerplate",
    title: "Why AI SaaS needs a boilerplate",
    description:
      "The demo takes an afternoon. The middle — sessions, VAT invoices, credit metering, key handling — is what keeps it from shipping. Here is what changes for AI products, and what belongs in the box.",
    date: "2026-12-23",
    readingMinutes: 5,
    kicker: "Essay",
    blocks: [
      {
        type: "p",
        text: "Every indie hacker has the same repository on their laptop. It has a README that says \"TODO: auth\", a test API key pasted into a file that is definitely not .env, and a chat box that streams from OpenAI through a route with no rate limit. It works. It is also three weeks from being launchable, and it has been three weeks from being launchable for four months.", // nextsast:ignore PREDICT-KISA-TODO — 블로그 글 본문 속 인용(실제 미완성 주석 아님)
      },
      { type: "h2", text: "The blank page is not the hard part" },
      {
        type: "p",
        text: "Building the demo is the fun part, and modern coding models make it quick. The bill arrives afterward, in the unglamorous middle of the product: sessions that survive a refresh, a checkout a stranger in Germany can complete with a VAT invoice, a credit meter that stops a runaway loop at 3 a.m., a sign-in email that actually lands in the inbox. None of it is interesting. All of it is the difference between a demo and something you can charge for.",
      },
      {
        type: "p",
        text: "That middle is what a boilerplate is for. Not to write your idea for you — to make sure the plumbing under the idea is already connected.",
      },
      { type: "h2", text: "AI products add three new pipes" },
      {
        type: "p",
        text: "A classic SaaS starter gives you login, billing and a database. An AI product needs those, plus three more:",
      },
      {
        type: "ul",
        items: [
          "Streaming. The answer arrives as a partial sentence, not a JSON blob. The route handler, the UI and the error path all have to be built for that from the start.",
          "Metering. Every token has a price. Without a credit ledger, you are offering an unlimited plan to a stranger with a for-loop.",
          "Keys. Some users pay you monthly; others bring their own OpenAI or Anthropic key and expect it treated like a password. Both modes have to work, and neither key can end up in a log line.",
        ],
      },
      {
        type: "p",
        text: "None of these are research problems. They are just more surface area — and most people wire them wrong twice before they get them right.",
      },
      { type: "h2", text: "What goes in the box" },
      {
        type: "p",
        text: "ShipFast AI is the ShipFast skeleton with those AI pipes already fitted: Next.js 16 on the App Router, Supabase for auth and Postgres, Polar.sh for checkout, the Vercel AI SDK for streaming, and an MCP bridge for tool servers. The box also holds the parts nobody wants to rewrite: a landing page, a blog, the SEO files, typed API routes, and a CI workflow that runs lint, typecheck, tests and a production build on every push.",
      },
      {
        type: "p",
        text: "Stubs are labelled as stubs. In v0.3 the skeleton, landing, SEO, blog, auth, credits, streaming chat, the BYOK vault, MCP tools and the Polar webhook are real code with tests; checkout switches on the moment your Polar token and product ids are in place. An honest map beats a demo that pretends to be finished.",
      },
      { type: "h2", text: "Who it is not for" },
      {
        type: "p",
        text: "If you want a no-code builder, this is the wrong box. If you genuinely enjoy writing webhook signature checks on a Saturday, close the tab and keep the hobby. ShipFast AI is for the developer who has the idea, can read TypeScript, and would rather spend the weekend on the part only they can build.",
      },
      {
        type: "quote",
        text: "A boilerplate does not make shipping easy. It makes the boring parts already done.",
      },
      { type: "h2", text: "One repo, one weekend" },
      {
        type: "p",
        text: "Clone it, add keys, deploy to Vercel. The first commit is the only blank page you write.",
      },
    ],
  },
];

export function getPost(slug: string): Post | undefined {
  return POSTS.find((post) => post.slug === slug);
}

export function formatPostDate(isoDate: string, locale = "en-US"): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
}
