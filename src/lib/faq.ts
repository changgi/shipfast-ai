export type FaqItem = { question: string; answer: string };

export const FAQ: readonly FaqItem[] = [
  {
    question: "Is this a boilerplate or a framework?",
    answer:
      "A boilerplate: a Next.js 16 App Router project you own outright. There is no runtime package to upgrade, no abstraction to learn around. Delete what you do not need and keep what you do.",
  },
  {
    question: "How finished is v0.1?",
    answer:
      "The skeleton is complete and honest: landing, pricing, blog, SEO, health check, checkout contract, webhook signature verification, streaming chat route and a CI pipeline that runs lint, typecheck, tests and a production build. Auth, payments, credits and chat ship as typed stubs that switch on when you add your Supabase, Polar and OpenAI keys.",
  },
  {
    question: "Do I need my own API keys?",
    answer:
      "Yes. You connect Supabase (auth + database), Polar.sh (payments), Resend (email) and an OpenAI key for the built-in chat. Users can also bring their own keys through the BYOK vault, which stores them encrypted with AES-256-GCM.",
  },
  {
    question: "Is the payment one-time or a subscription?",
    answer:
      "One-time. Pay once for the kit and keep the updates for v1. Your own product can charge however you like — the Polar checkout module handles both one-time products and subscriptions.",
  },
  {
    question: "What is the refund policy?",
    answer:
      "If you have not cloned the repository, ask for a full refund within 14 days. Once access is granted the source is yours and it is non-refundable, because digital goods cannot be returned — statutory withdrawal rights in the EU and UK still apply.",
  },
  {
    question: "Can I use it for client work?",
    answer:
      "STARTER covers unlimited personal and client projects for one developer. PRO adds a team licence for up to 5 seats, commercial reskinning and the MCP module with commercial-use docs.",
  },
  {
    question: "Which stack will I be maintaining?",
    answer:
      "Next.js 16, React 19, strict TypeScript, Tailwind CSS, Supabase (Postgres + RLS), Polar.sh, the Vercel AI SDK, Resend and MCP. Everything is deployed to Vercel, and the README walks you through it in about five minutes.",
  },
];
