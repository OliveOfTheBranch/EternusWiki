// scripts/fix-graph-index.mjs
import fs from "node:fs";
import path from "node:path";

const CONTENT_DIR = "content";
const INDEX_PATH = "public/static/contentIndex.json";
const data = JSON.parse(fs.readFileSync(INDEX_PATH, "utf8"));

const stripIndex = (slug) =>
  slug
    .replace(/\/index$/i, "")
    .replace(/^\/+|\/+$/g, "")
    .normalize("NFC");

function collectRealNotes(dir) {
  const realFolders = new Set([""]);
  const realPages = new Set(["index"]);

  function walk(current) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!entry.name.toLowerCase().endsWith(".md")) continue;

      const rel = path
        .relative(CONTENT_DIR, full)
        .split(path.sep)
        .join("/")
        .normalize("NFC");
      const withoutExt = rel.replace(/\.md$/i, "");
      realPages.add(withoutExt.toLowerCase());

      if (path.basename(entry.name).toLowerCase() === "index.md") {
        const folderRel = stripIndex(withoutExt).toLowerCase();
        realFolders.add(folderRel);
      }
    }
  }

  walk(dir);
  return { realFolders, realPages };
}

const { realFolders, realPages } = collectRealNotes(CONTENT_DIR);
const removedBases = new Set();

// 1. Drop folder-page entries that have no backing index.md in content/
for (const key of Object.keys(data)) {
  const normKey = key
    .replace(/^\/+|\/+$/g, "")
    .normalize("NFC")
    .toLowerCase();
  const base = stripIndex(key).toLowerCase();
  const isFolderSlug =
    key.endsWith("/") || /\/index$/i.test(key) || !realPages.has(normKey);

  if (isFolderSlug && !realFolders.has(base)) {
    delete data[key];
    removedBases.add(base);
  }
}

// 2. Align remaining folder-note entries with their canonical title and links
const byBase = new Map();
for (const [key, entry] of Object.entries(data)) {
  const base = stripIndex(key).toLowerCase();
  const prev = byBase.get(base);
  if (!prev || (entry.links?.length ?? 0) > (prev.entry.links?.length ?? 0)) {
    byBase.set(base, { key, entry });
  }
}

for (const [key, entry] of Object.entries(data)) {
  const base = stripIndex(key).toLowerCase();
  const best = byBase.get(base);
  if (best && best.key !== key) {
    if (!entry.title || entry.title.toLowerCase() === base) {
      entry.title = best.entry.title;
    }
    entry.links = [
      ...new Set([...(entry.links ?? []), ...(best.entry.links ?? [])]),
    ];
  }

  // Strip dangling links to removed empty folder pages
  if (Array.isArray(entry.links)) {
    entry.links = entry.links.filter(
      (target) => !removedBases.has(stripIndex(target).toLowerCase()),
    );
  }
}

fs.writeFileSync(INDEX_PATH, JSON.stringify(data), "utf8");
console.log(
  `[fix-graph-index] kept ${Object.keys(data).length} entries, removed ${removedBases.size} empty folder pages`,
);
