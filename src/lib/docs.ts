import fs from "node:fs";
import path from "node:path";
import { renderMarkdown } from "./markdown";

/**
 * Documentation registry + filesystem readers for the /docs routes.
 *
 * The Markdown lives in `docs/` (English) and `docs/ko/` (Korean summaries).
 * This module is server-only: the pages and the sitemap import it to read the
 * files at build time and render them as static pages. No dependency is used.
 */

export type DocLang = "en" | "ko";

export type DocEntry = {
  lang: DocLang;
  /** File name without `.md`, also the URL segment. */
  slug: string;
  /** Short title for navigation and page metadata. */
  title: string;
  description: string;
  /** Repo-relative Markdown path, e.g. `docs/credits.md` or `docs/ko/credits.md`. */
  file: string;
  /** URL segments after /docs — `["credits"]` or `["ko", "credits"]`. */
  segments: string[];
};

export const REPO_URL = "https://github.com/changgi/shipfast-ai";
export const REPO_BLOB_BASE = `${REPO_URL}/blob/main`;
export const REPO_TREE_BASE = `${REPO_URL}/tree/main`;

type DocSeed = { slug: string; title: string; description: string };

const EN_SEEDS: DocSeed[] = [
  {
    slug: "getting-started",
    title: "Getting started",
    description:
      "Run the app in five minutes, what works without keys, and connect Supabase, Polar, AI keys and email in order.",
  },
  {
    slug: "supabase",
    title: "Supabase",
    description:
      "Create the project, apply migrations 0001–0003, configure Auth (Google + magic link), understand RLS and the proxy.",
  },
  {
    slug: "polar",
    title: "Polar.sh",
    description:
      "Three one-time products, environment variables, webhook registration, plan → credit mapping and sandbox testing.",
  },
  {
    slug: "credits",
    title: "Credits",
    description:
      "Token → credit conversion, the append-only ledger, the atomic spend_credits RPC, the monthly cap and monthly_reset.",
  },
  {
    slug: "byok",
    title: "BYOK",
    description:
      "The AES-256-GCM key vault: storage format, /api/keys, key rotation and the policies it enforces.",
  },
  {
    slug: "mcp",
    title: "MCP",
    description:
      "Register MCP servers, how the SSRF guard works, the tool and call limits, and what happens when a server fails.",
  },
  {
    slug: "email",
    title: "Email (Resend)",
    description: "Resend setup for the one-time welcome email and the purchase receipt.",
  },
  {
    slug: "deploy",
    title: "Deploy",
    description:
      "Deploy to Vercel: environment variables, domain, Supabase redirect URLs and the Polar webhook.",
  },
  {
    slug: "faq",
    title: "FAQ",
    description: "Licence scope, refunds, updates and the questions buyers ask before paying.",
  },
];

const KO_SEEDS: DocSeed[] = [
  {
    slug: "getting-started",
    title: "시작하기",
    description: "5분 셋업 — 키 없이 되는 것, 서비스 연결 순서, 스크립트.",
  },
  {
    slug: "supabase",
    title: "Supabase",
    description: "마이그레이션 0001~0003, Auth(Google·매직 링크), RLS, src/proxy.ts 요약.",
  },
  {
    slug: "polar",
    title: "Polar.sh",
    description: "상품 3종, 환경변수, 웹훅 등록, 크레딧 매핑, 샌드박스 테스트 요약.",
  },
  {
    slug: "credits",
    title: "크레딧",
    description: "토큰→크레딧, 원장, spend_credits RPC, 월 한도, monthly_reset 요약.",
  },
  {
    slug: "byok",
    title: "BYOK",
    description: "AES-256-GCM 암호화 구조, /api/keys, 키 회전, 정책 요약.",
  },
  {
    slug: "mcp",
    title: "MCP",
    description: "MCP 서버 등록, SSRF 가드, 도구·호출 상한, 실패 시 동작 요약.",
  },
];

function build(lang: DocLang, seeds: DocSeed[]): DocEntry[] {
  return seeds.map((seed) => ({
    lang,
    slug: seed.slug,
    title: seed.title,
    description: seed.description,
    file: lang === "ko" ? `docs/ko/${seed.slug}.md` : `docs/${seed.slug}.md`,
    segments: lang === "ko" ? ["ko", seed.slug] : [seed.slug],
  }));
}

export const EN_DOCS: DocEntry[] = build("en", EN_SEEDS);
export const KO_DOCS: DocEntry[] = build("ko", KO_SEEDS);
export const ALL_DOCS: DocEntry[] = [...EN_DOCS, ...KO_DOCS];

export function docsForLang(lang: DocLang): DocEntry[] {
  return lang === "ko" ? KO_DOCS : EN_DOCS;
}

export function docHref(doc: Pick<DocEntry, "lang" | "slug">): string {
  return doc.lang === "ko" ? `/docs/ko/${doc.slug}` : `/docs/${doc.slug}`;
}

export function docGithubUrl(doc: DocEntry): string {
  return `${REPO_BLOB_BASE}/${doc.file}`;
}

export function getDoc(lang: DocLang, slug: string): DocEntry | undefined {
  return docsForLang(lang).find((doc) => doc.slug === slug);
}

/** Resolve URL segments (`["credits"]` or `["ko", "credits"]`) to a doc. */
export function findDoc(segments: string[]): DocEntry | undefined {
  if (segments.length === 2 && segments[0] === "ko") return getDoc("ko", segments[1]);
  if (segments.length === 1) return getDoc("en", segments[0]);
  return undefined;
}

export function docSourcePath(doc: DocEntry): string {
  // Scoped to the `docs/` folder so the bundler only traces that directory.
  return doc.lang === "ko"
    ? path.join(process.cwd(), "docs", "ko", `${doc.slug}.md`)
    : path.join(process.cwd(), "docs", `${doc.slug}.md`);
}

export function readDocSource(doc: DocEntry): string {
  return fs.readFileSync(docSourcePath(doc), "utf8");
}

/**
 * Rewrite a Markdown link found inside `doc`:
 *  - `#anchor` stays as is;
 *  - absolute URLs stay as is;
 *  - links to another docs page become /docs routes;
 *  - anything else in the repo becomes a GitHub blob (or tree) URL.
 */
export function resolveDocHref(doc: DocEntry, rawHref: string): string {
  if (rawHref.startsWith("#")) return rawHref;
  if (/^(https?:|mailto:)/i.test(rawHref)) return rawHref;

  const hashIndex = rawHref.indexOf("#");
  const linkPath = hashIndex === -1 ? rawHref : rawHref.slice(0, hashIndex);
  const anchor = hashIndex === -1 ? "" : rawHref.slice(hashIndex);
  if (!linkPath) return anchor || "#";

  const baseDir = path.posix.dirname(doc.file);
  const resolved = path.posix.normalize(path.posix.join(baseDir, linkPath));

  if (resolved === "docs/README.md") return `/docs${anchor}`;
  if (resolved === "docs/ko/README.md") return `/docs/ko${anchor}`;

  const enMatch = /^docs\/([^/]+)\.md$/.exec(resolved);
  if (enMatch && getDoc("en", enMatch[1])) return `/docs/${enMatch[1]}${anchor}`;

  const koMatch = /^docs\/ko\/([^/]+)\.md$/.exec(resolved);
  if (koMatch && getDoc("ko", koMatch[1])) return `/docs/ko/${koMatch[1]}${anchor}`;

  const isDirectory = !/\.[^/]+$/.test(resolved);
  const encoded = resolved
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return `${isDirectory ? REPO_TREE_BASE : REPO_BLOB_BASE}/${encoded}${anchor}`;
}

export function renderDocHtml(doc: DocEntry): string {
  return renderMarkdown(readDocSource(doc), {
    resolveHref: (href) => resolveDocHref(doc, href),
  });
}
