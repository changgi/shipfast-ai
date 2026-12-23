export const site = {
  name: "ShipFast AI",
  legalName: "ShipFast AI",
  tagline: "The AI-native SaaS boilerplate",
  description:
    "ShipFast AI is the AI-native SaaS boilerplate: Next.js 16 + Supabase + Polar + streaming AI chat, credits, BYOK key vault and MCP tools — so you start from a working product, not a blank page.",
  url: process.env.NEXT_PUBLIC_APP_URL ?? "https://shipfast-ai.changgi.vercel.app",
  github: "https://github.com/changgi/shipfast-ai",
  author: "changgi",
  locale: "en_US",
  twitter: "@songchanggi9",
} as const;

export const NAV_LINKS = [
  { href: "/#features", label: "Features" },
  { href: "/pricing", label: "Pricing" },
  { href: "/docs", label: "Docs" },
  { href: "/blog", label: "Blog" },
  { href: "/#faq", label: "FAQ" },
] as const;
