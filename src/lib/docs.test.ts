import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ALL_DOCS,
  EN_DOCS,
  KO_DOCS,
  REPO_BLOB_BASE,
  REPO_TREE_BASE,
  docGithubUrl,
  docHref,
  findDoc,
  getDoc,
  readDocSource,
  renderDocHtml,
  resolveDocHref,
} from "./docs";
import { renderMarkdown } from "./markdown";

const ROOT = process.cwd();

function walkMarkdown(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkMarkdown(full, out);
    else if (entry.isFile() && entry.name.endsWith(".md")) out.push(full);
  }
  return out;
}

function headingIdsIn(markdown: string): Set<string> {
  const html = renderMarkdown(markdown);
  const ids = new Set<string>();
  for (const match of html.matchAll(/ id="([^"]+)"/g)) ids.add(match[1]);
  return ids;
}

// Index pages and governance docs (agentic-repo-standard) live in docs/ but are
// not buyer guides, so they are not served at /docs and are not registered in
// src/lib/docs.ts.
const NON_GUIDE_DOCS = new Set([
  "docs/README.md",
  "docs/ko/README.md",
  "docs/PRODUCT.md",
  "docs/SECURITY.md",
  "docs/WEEKLY_MAINTENANCE.md",
]);

describe("docs registry", () => {
  it("covers every Markdown file in docs/ and docs/ko/", () => {
    const files = walkMarkdown(path.join(ROOT, "docs")).map((file) =>
      path.relative(ROOT, file).split(path.sep).join("/"),
    );
    const registered = new Set(ALL_DOCS.map((doc) => doc.file));
    for (const file of files) {
      if (NON_GUIDE_DOCS.has(file)) continue;
      expect(registered.has(file), `${file} is not registered in src/lib/docs.ts`).toBe(true);
    }
    expect(files).toContain("docs/README.md");
    expect(files).toContain("docs/ko/README.md");
  });

  it("has 9 English docs and 6 Korean summaries, each with a file that starts with a title", () => {
    expect(EN_DOCS).toHaveLength(9);
    expect(KO_DOCS).toHaveLength(6);
    for (const doc of ALL_DOCS) {
      const source = readDocSource(doc);
      expect(source.startsWith("# "), `${doc.file} should start with an H1`).toBe(true);
      expect(doc.description.length).toBeGreaterThan(10);
    }
  });

  it("maps URL segments and hrefs", () => {
    expect(docHref({ lang: "en", slug: "credits" })).toBe("/docs/credits");
    expect(docHref({ lang: "ko", slug: "credits" })).toBe("/docs/ko/credits");
    expect(findDoc(["credits"])?.file).toBe("docs/credits.md");
    expect(findDoc(["ko", "credits"])?.file).toBe("docs/ko/credits.md");
    expect(findDoc(["nope"])).toBeUndefined();
    expect(findDoc(["ko"])).toBeUndefined();
    expect(getDoc("en", "email")?.title).toBe("Email (Resend)");
    expect(docGithubUrl(getDoc("en", "credits")!)).toBe(`${REPO_BLOB_BASE}/docs/credits.md`);
  });
});

describe("resolveDocHref", () => {
  const gettingStarted = getDoc("en", "getting-started")!;
  const docsIndex = { ...EN_DOCS[0], file: "docs/README.md", slug: "README", lang: "en" as const };

  it("turns links between docs into /docs routes and keeps anchors", () => {
    expect(resolveDocHref(gettingStarted, "./polar.md#5-sandbox-testing")).toBe(
      "/docs/polar#5-sandbox-testing",
    );
    expect(resolveDocHref(docsIndex, "./ko/README.md")).toBe("/docs/ko");
    expect(resolveDocHref(docsIndex, "./ko/credits.md")).toBe("/docs/ko/credits");
    expect(resolveDocHref(gettingStarted, "./ko/getting-started.md")).toBe(
      "/docs/ko/getting-started",
    );
  });

  it("sends repo files and directories to GitHub", () => {
    expect(resolveDocHref(gettingStarted, "../README.ko.md")).toBe(
      `${REPO_BLOB_BASE}/README.ko.md`,
    );
    expect(resolveDocHref(gettingStarted, "../supabase/migrations/0001_init.sql")).toBe(
      `${REPO_BLOB_BASE}/supabase/migrations/0001_init.sql`,
    );
    expect(resolveDocHref(gettingStarted, "../supabase/migrations")).toBe(
      `${REPO_TREE_BASE}/supabase/migrations`,
    );
  });

  it("leaves anchors and absolute URLs alone", () => {
    expect(resolveDocHref(gettingStarted, "#scripts")).toBe("#scripts");
    expect(resolveDocHref(gettingStarted, "https://example.com/x")).toBe("https://example.com/x");
    expect(resolveDocHref(gettingStarted, "mailto:a@b.c")).toBe("mailto:a@b.c");
  });
});

describe("rendered docs", () => {
  it("renders every doc to HTML with an h1 and no unconverted .md links", () => {
    for (const doc of ALL_DOCS) {
      const html = renderDocHtml(doc);
      expect(html, doc.file).toContain("<h1");
      expect(html, doc.file).not.toMatch(/href="(?!https?:)[^"]*\.md/);
    }
  });

  it("links Korean summaries back to their English source", () => {
    for (const doc of KO_DOCS) {
      const html = renderDocHtml(doc);
      expect(html, doc.file).toContain(`href="/docs/${doc.slug}"`);
    }
  });

  it("rewrites the Korean docs index link in docs/README.md", () => {
    const source = fs.readFileSync(path.join(ROOT, "docs/README.md"), "utf8");
    const html = renderMarkdown(source, {
      resolveHref: (href) => resolveDocHref(docsIndexDoc(), href),
    });
    expect(html).toContain('href="/docs/ko"');
    expect(html).toContain('href="/docs/getting-started"');
  });
});

function docsIndexDoc() {
  const doc = EN_DOCS[0];
  return { ...doc, file: "docs/README.md" };
}

describe("documentation links", () => {
  const files = [
    path.join(ROOT, "README.md"),
    path.join(ROOT, "README.ko.md"),
    ...walkMarkdown(path.join(ROOT, "docs")),
  ];
  const LINK_RE = /!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;

  it("all relative links in README, README.ko and docs/ point at real files", () => {
    const problems: string[] = [];

    for (const file of files) {
      const relativeFile = path.relative(ROOT, file).split(path.sep).join("/");
      const source = fs
        .readFileSync(file, "utf8")
        .replace(/\r\n?/g, "\n")
        .replace(/^```.*$[\s\S]*?^```\s*$/gm, "");

      for (const match of source.matchAll(LINK_RE)) {
        const rawTarget = match[1].replace(/^<|>$/g, "");
        if (/^(https?:|mailto:)/i.test(rawTarget)) continue;

        const hashIndex = rawTarget.indexOf("#");
        const linkPath = hashIndex === -1 ? rawTarget : rawTarget.slice(0, hashIndex);
        const anchor = hashIndex === -1 ? "" : rawTarget.slice(hashIndex + 1);

        if (linkPath === "") {
          if (anchor && !headingIdsIn(fs.readFileSync(file, "utf8")).has(anchor)) {
            problems.push(`${relativeFile}: missing in-page anchor #${anchor}`);
          }
          continue;
        }

        const target = path.resolve(path.dirname(file), decodeURIComponent(linkPath));
        if (!fs.existsSync(target)) {
          problems.push(`${relativeFile}: ${rawTarget} is missing`);
          continue;
        }
        if (anchor && target.endsWith(".md")) {
          const ids = headingIdsIn(fs.readFileSync(target, "utf8"));
          if (!ids.has(anchor)) {
            problems.push(`${relativeFile}: ${rawTarget} has no heading #${anchor}`);
          }
        }
      }
    }

    expect(problems).toEqual([]);
  });
});
