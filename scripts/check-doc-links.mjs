#!/usr/bin/env node
/**
 * check-doc-links.mjs — verifies relative links in README.md, README.ko.md and
 * docs/**\/*.md point at files that exist (and at headings that exist when the
 * link carries a #anchor).
 *
 * No dependencies. Run with: npm run check:links
 * Exits 1 when a link is broken, 0 otherwise.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile() && entry.name.endsWith(".md")) out.push(full);
  }
  return out;
}

function listDocFiles() {
  const files = [];
  for (const name of ["README.md", "README.ko.md"]) {
    const full = path.join(ROOT, name);
    if (fs.existsSync(full)) files.push(full);
  }
  const docsDir = path.join(ROOT, "docs");
  if (fs.existsSync(docsDir)) files.push(...walk(docsDir));
  return files;
}

function slugifyHeading(text) {
  return text
    .trim()
    .toLowerCase()
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");
}

function plainHeadingText(raw) {
  return raw
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1");
}

function headingIds(file) {
  const source = fs
    .readFileSync(file, "utf8")
    .replace(/\r\n?/g, "\n")
    .replace(/^```.*$[\s\S]*?^```\s*$/gm, "");
  const ids = new Set();
  for (const line of source.split("\n")) {
    const match = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (match) ids.add(slugifyHeading(plainHeadingText(match[2])));
  }
  return ids;
}

function stripCodeFences(source) {
  return source.replace(/\r\n?/g, "\n").replace(/^```.*$[\s\S]*?^```\s*$/gm, "");
}

const LINK_RE = /!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
const files = listDocFiles();
const problems = [];
let checkedLinks = 0;
let checkedAnchors = 0;

for (const file of files) {
  const source = stripCodeFences(fs.readFileSync(file, "utf8"));
  const relativeFile = path.relative(ROOT, file);
  let match;

  while ((match = LINK_RE.exec(source)) !== null) {
    const rawTarget = match[1].replace(/^<|>$/g, "");
    if (/^(https?:|mailto:)/i.test(rawTarget)) continue;

    const hashIndex = rawTarget.indexOf("#");
    const linkPath = hashIndex === -1 ? rawTarget : rawTarget.slice(0, hashIndex);
    const anchor = hashIndex === -1 ? "" : rawTarget.slice(hashIndex + 1);

    if (linkPath === "") {
      if (anchor) {
        checkedAnchors += 1;
        if (!headingIds(file).has(anchor)) {
          problems.push(`${relativeFile}: missing in-page anchor #${anchor}`);
        }
      }
      continue;
    }

    let decoded = linkPath;
    try {
      decoded = decodeURIComponent(linkPath);
    } catch {
      // keep the raw path
    }

    const target = path.resolve(path.dirname(file), decoded);
    checkedLinks += 1;

    if (!fs.existsSync(target)) {
      problems.push(`${relativeFile}: ${rawTarget} → missing (${path.relative(ROOT, target)})`);
      continue;
    }

    if (anchor && target.endsWith(".md")) {
      checkedAnchors += 1;
      if (!headingIds(target).has(anchor)) {
        problems.push(
          `${relativeFile}: ${rawTarget} → ${path.relative(ROOT, target)} has no heading #${anchor}`,
        );
      }
    }
  }
}

console.log(`check-doc-links: ${files.length} files, ${checkedLinks} relative links, ${checkedAnchors} anchors`);

if (problems.length > 0) {
  console.error(`\n${problems.length} broken link(s):`);
  for (const problem of problems) console.error(`  ✗ ${problem}`);
  process.exit(1);
}

console.log("✓ all documentation links resolve");
