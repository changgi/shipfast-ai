/**
 * Small dependency-free Markdown → HTML renderer for the in-repo docs.
 *
 * It covers exactly what `docs/**\/*.md` uses: ATX headings with GitHub-style
 * ids, paragraphs, fenced code blocks, blockquotes, ordered/unordered lists
 * (with wrapped continuation lines), pipe tables with alignment, horizontal
 * rules, and inline code / **bold** / *italic* / links / bare URLs.
 *
 * Everything is HTML-escaped; raw HTML in the Markdown is shown as text.
 */

export type MarkdownOptions = {
  /** Rewrites link targets, e.g. relative repo paths → /docs routes or GitHub URLs. */
  resolveHref?: (href: string) => string;
};

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ESCAPES[character]);
}

/**
 * GitHub-style heading slug: lowercase, keep letters/numbers/space/_/-,
 * spaces become hyphens. "Module status (v0.3, P3 — 2026-12-23)" →
 * "module-status-v03-p3--2026-12-23".
 */
export function slugifyHeading(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");
}

/** Strip inline syntax from a heading before slugifying it. */
function plainHeadingText(raw: string): string {
  return raw
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1");
}

const TOKEN_RE = new RegExp(
  [
    "(`+)([^`\\n]*?)\\1", // 1,2: inline code
    "\\[([^\\]]+)\\]\\(([^)\\s]+)(?:\\s+\"[^\"]*\")?\\)", // 3,4: [label](href)
    "\\*\\*([^*\\n]+)\\*\\*", // 5: **strong**
    "\\*([^*\\n]+)\\*", // 6: *emphasis*
    "(https?:\\/\\/[^\\s<>()]+)", // 7: bare URL
  ].join("|"),
  "g",
);

function linkHtml(href: string, labelHtml: string): string {
  const external = /^https?:\/\//i.test(href);
  const attrs = external ? ' target="_blank" rel="noopener noreferrer"' : "";
  return `<a href="${escapeHtml(href)}"${attrs}>${labelHtml}</a>`;
}

function resolveHref(href: string, options: MarkdownOptions): string {
  const raw = href.replace(/^<|>$/g, "");
  return options.resolveHref ? options.resolveHref(raw) : raw;
}

function renderInline(text: string, options: MarkdownOptions): string {
  let out = "";
  let last = 0;
  const re = new RegExp(TOKEN_RE.source, "g");
  let match: RegExpExecArray | null;

  while ((match = re.exec(text)) !== null) {
    if (match.index > last) {
      out += escapeHtml(text.slice(last, match.index));
    }

    if (match[2] !== undefined) {
      out += `<code>${escapeHtml(match[2].trim())}</code>`;
    } else if (match[3] !== undefined) {
      const label = renderInline(match[3], options);
      out += linkHtml(resolveHref(match[4], options), label);
    } else if (match[5] !== undefined) {
      out += `<strong>${renderInline(match[5], options)}</strong>`;
    } else if (match[6] !== undefined) {
      out += `<em>${renderInline(match[6], options)}</em>`;
    } else if (match[7] !== undefined) {
      let url = match[7];
      let trailing = "";
      while (/[.,;:!?]$/.test(url)) {
        trailing = url.slice(-1) + trailing;
        url = url.slice(0, -1);
      }
      out += linkHtml(resolveHref(url, options), escapeHtml(url)) + escapeHtml(trailing);
    }

    last = re.lastIndex;
  }

  if (last < text.length) out += escapeHtml(text.slice(last));
  return out;
}

const FENCE_RE = /^\s*```\s*([\w+-]*)\s*$/;
const HEADING_RE = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const HR_RE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
const UL_RE = /^\s{0,3}[-*+]\s+(.*)$/;
const OL_RE = /^\s{0,3}\d+[.)]\s+(.*)$/;
const QUOTE_RE = /^\s*>\s?(.*)$/;

function isTableStart(line: string | undefined, next: string | undefined): boolean {
  if (!line || !next) return false;
  if (!line.includes("|")) return false;
  const separator = next.trim();
  return separator.includes("-") && /^[\s|:-]+$/.test(separator);
}

function splitTableRow(line: string): string[] {
  let row = line.trim();
  if (row.startsWith("|")) row = row.slice(1);
  if (row.endsWith("|") && !row.endsWith("\\|")) row = row.slice(0, -1);

  const cells: string[] = [];
  let current = "";
  for (let index = 0; index < row.length; index += 1) {
    const character = row[index];
    if (character === "\\" && row[index + 1] === "|") {
      current += "|";
      index += 1;
      continue;
    }
    if (character === "|") {
      cells.push(current.trim());
      current = "";
      continue;
    }
    current += character;
  }
  cells.push(current.trim());
  return cells;
}

function parseAlign(cell: string): "left" | "right" | "center" | "" {
  const trimmed = cell.trim();
  if (!/^:?-+:?$/.test(trimmed)) return "";
  const left = trimmed.startsWith(":");
  const right = trimmed.endsWith(":");
  if (left && right) return "center";
  if (right) return "right";
  if (left) return "left";
  return "";
}

function isBlockStart(line: string, next: string | undefined): boolean {
  return (
    FENCE_RE.test(line) ||
    HEADING_RE.test(line) ||
    HR_RE.test(line) ||
    QUOTE_RE.test(line) ||
    UL_RE.test(line) ||
    OL_RE.test(line) ||
    isTableStart(line, next)
  );
}

type ListItem = { text: string; children: string[] };

const SUB_ITEM_RE = /^\s{2,}[-*+]\s+(.*)$/;

function collectList(
  lines: string[],
  start: number,
  itemRe: RegExp,
): { items: ListItem[]; next: number } {
  const items: ListItem[] = [];
  let index = start;

  while (index < lines.length) {
    const line = lines[index];

    // A nested bullet (indented two or more spaces) belongs to the current item.
    const subItem = SUB_ITEM_RE.exec(line);
    if (subItem && items.length > 0) {
      items[items.length - 1].children.push(subItem[1].trim());
      index += 1;
      continue;
    }

    const item = itemRe.exec(line);
    if (item) {
      items.push({ text: item[1].trim(), children: [] });
      index += 1;
      continue;
    }
    if (line.trim() === "") {
      // A blank line only continues the list when the next line is another item
      // (or a nested bullet of the current one).
      const nextLine = lines[index + 1];
      if (nextLine !== undefined && (itemRe.test(nextLine) || SUB_ITEM_RE.test(nextLine))) {
        index += 1;
        continue;
      }
      break;
    }
    if (/^\s+\S/.test(line) && items.length > 0) {
      const last = items[items.length - 1];
      if (last.children.length > 0) {
        last.children[last.children.length - 1] += ` ${line.trim()}`;
      } else {
        last.text += ` ${line.trim()}`;
      }
      index += 1;
      continue;
    }
    break;
  }

  return { items, next: index };
}

function renderListItems(items: ListItem[], options: MarkdownOptions): string {
  return items
    .map((item) => {
      const children = item.children.length
        ? `<ul>${item.children
            .map((child) => `<li>${renderInline(child, options)}</li>`)
            .join("")}</ul>`
        : "";
      return `<li>${renderInline(item.text, options)}${children}</li>`;
    })
    .join("");
}

export function renderMarkdown(markdown: string, options: MarkdownOptions = {}): string {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];

    if (line.trim() === "") {
      index += 1;
      continue;
    }

    const fence = FENCE_RE.exec(line);
    if (fence) {
      const language = fence[1];
      const buffer: string[] = [];
      index += 1;
      while (index < lines.length && !/^\s*```\s*$/.test(lines[index])) {
        buffer.push(lines[index]);
        index += 1;
      }
      index += 1; // closing fence (or end of input)
      const className = language ? ` class="language-${escapeHtml(language)}"` : "";
      out.push(`<pre><code${className}>${escapeHtml(buffer.join("\n"))}</code></pre>`);
      continue;
    }

    const heading = HEADING_RE.exec(line);
    if (heading) {
      const level = Math.min(heading[1].length, 4);
      const text = heading[2];
      const id = slugifyHeading(plainHeadingText(text));
      out.push(`<h${level} id="${escapeHtml(id)}">${renderInline(text, options)}</h${level}>`);
      index += 1;
      continue;
    }

    if (HR_RE.test(line)) {
      out.push("<hr />");
      index += 1;
      continue;
    }

    if (QUOTE_RE.test(line)) {
      const buffer: string[] = [];
      while (index < lines.length && QUOTE_RE.test(lines[index])) {
        const quoted = QUOTE_RE.exec(lines[index]);
        buffer.push(quoted ? quoted[1] : "");
        index += 1;
      }
      out.push(`<blockquote><p>${renderInline(buffer.join(" ").trim(), options)}</p></blockquote>`);
      continue;
    }

    if (isTableStart(line, lines[index + 1])) {
      const header = splitTableRow(line);
      const aligns = splitTableRow(lines[index + 1] ?? "").map(parseAlign);
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length && lines[index].trim() !== "" && lines[index].includes("|")) {
        rows.push(splitTableRow(lines[index]));
        index += 1;
      }
      const styleFor = (column: number) =>
        aligns[column] ? ` style="text-align:${aligns[column]}"` : "";
      const head = `<thead><tr>${header
        .map((cell, column) => `<th${styleFor(column)}>${renderInline(cell, options)}</th>`)
        .join("")}</tr></thead>`;
      const body = `<tbody>${rows
        .map(
          (row) =>
            `<tr>${header
              .map(
                (_, column) =>
                  `<td${styleFor(column)}>${renderInline(row[column] ?? "", options)}</td>`,
              )
              .join("")}</tr>`,
        )
        .join("")}</tbody>`;
      out.push(`<div class="doc-table-wrap"><table>${head}${body}</table></div>`);
      continue;
    }

    if (UL_RE.test(line)) {
      const { items, next } = collectList(lines, index, UL_RE);
      out.push(`<ul>${renderListItems(items, options)}</ul>`);
      index = next;
      continue;
    }

    if (OL_RE.test(line)) {
      const { items, next } = collectList(lines, index, OL_RE);
      out.push(`<ol>${renderListItems(items, options)}</ol>`);
      index = next;
      continue;
    }

    const paragraph: string[] = [line.trim()];
    index += 1;
    while (
      index < lines.length &&
      lines[index].trim() !== "" &&
      !isBlockStart(lines[index], lines[index + 1])
    ) {
      paragraph.push(lines[index].trim());
      index += 1;
    }
    out.push(`<p>${renderInline(paragraph.join(" "), options)}</p>`);
  }

  return out.join("\n");
}
