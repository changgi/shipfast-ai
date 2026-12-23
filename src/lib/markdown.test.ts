import { describe, expect, it } from "vitest";
import { escapeHtml, renderMarkdown, slugifyHeading } from "./markdown";

describe("slugifyHeading", () => {
  it("matches GitHub slugs for README headings", () => {
    expect(slugifyHeading("Module status (v0.3, P3 — 2026-12-23)")).toBe(
      "module-status-v03-p3--2026-12-23",
    );
    expect(slugifyHeading("5. Sandbox testing")).toBe("5-sandbox-testing");
    expect(slugifyHeading("5. monthly_reset")).toBe("5-monthly_reset");
    expect(slugifyHeading("Events and what they do")).toBe("events-and-what-they-do");
    expect(slugifyHeading("한국어 문서")).toBe("한국어-문서");
  });
});

describe("renderMarkdown — blocks", () => {
  it("renders headings with ids and inline code", () => {
    const html = renderMarkdown("# Title\n\n## 5. `monthly_reset`\n\n### Scheduling");
    expect(html).toContain('<h1 id="title">Title</h1>');
    expect(html).toContain('<h2 id="5-monthly_reset">5. <code>monthly_reset</code></h2>');
    expect(html).toContain('<h3 id="scheduling">Scheduling</h3>');
  });

  it("joins wrapped paragraph lines and renders inline formatting", () => {
    const html = renderMarkdown("Hello **bold** and *em* with `code`.\nSecond line.");
    expect(html).toBe(
      "<p>Hello <strong>bold</strong> and <em>em</em> with <code>code</code>. Second line.</p>",
    );
  });

  it("escapes HTML and code fences", () => {
    const html = renderMarkdown("Use <script>alert(1)</script>.\n\n```ts\nconst x = '<b>';\n```");
    expect(html).toContain("<p>Use &lt;script&gt;alert(1)&lt;/script&gt;.</p>");
    expect(html).toContain('<pre><code class="language-ts">const x = &#39;&lt;b&gt;&#39;;</code></pre>');
  });

  it("renders pipe tables with alignment and escaped pipes", () => {
    const md = [
      "| Plan | Body |",
      "| --- | :---: |",
      "| early | `{ a \\| b }` |",
    ].join("\n");
    const html = renderMarkdown(md);
    expect(html).toContain("<table>");
    expect(html).toContain('<th style="text-align:center">Body</th>');
    expect(html).toContain('<td style="text-align:center"><code>{ a | b }</code></td>');
  });

  it("renders lists, continuation lines and blockquotes", () => {
    const md = [
      "- first item",
      "  continued here",
      "- second item",
      "",
      "1. one",
      "2. two",
      "",
      "> quoted line",
    ].join("\n");
    const html = renderMarkdown(md);
    expect(html).toContain("<ul><li>first item continued here</li><li>second item</li></ul>");
    expect(html).toContain("<ol><li>one</li><li>two</li></ol>");
    expect(html).toContain("<blockquote><p>quoted line</p></blockquote>");
  });

  it("renders horizontal rules", () => {
    expect(renderMarkdown("a\n\n---\n\nb")).toContain("<hr />");
  });

  it("renders nested bullets inside an ordered item", () => {
    const md = ["4. outer", "   - inner one", "   - inner two"].join("\n");
    expect(renderMarkdown(md)).toBe(
      "<ol><li>outer<ul><li>inner one</li><li>inner two</li></ul></li></ol>",
    );
  });
});

describe("renderMarkdown — links", () => {
  it("rewrites links through resolveHref and marks external links", () => {
    const html = renderMarkdown("[Guide](./guide.md) and [Site](https://example.com/x)", {
      resolveHref: (href) => (href.startsWith("./") ? `/docs/${href.slice(2, -3)}` : href),
    });
    expect(html).toContain('<a href="/docs/guide">Guide</a>');
    expect(html).toContain(
      '<a href="https://example.com/x" target="_blank" rel="noopener noreferrer">Site</a>',
    );
  });

  it("supports code spans inside link labels", () => {
    const html = renderMarkdown("[`README.md`](./README.md)", {
      resolveHref: () => "/docs",
    });
    expect(html).toBe('<p><a href="/docs"><code>README.md</code></a></p>');
  });

  it("autolinks bare URLs without trailing punctuation", () => {
    const html = renderMarkdown("See https://example.com/docs. Next");
    expect(html).toContain('<a href="https://example.com/docs"');
    expect(html).toContain(">https://example.com/docs</a>. Next");
  });
});

describe("escapeHtml", () => {
  it("escapes the five HTML characters", () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
  });
});
