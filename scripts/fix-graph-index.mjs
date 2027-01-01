import fs from "node:fs";
import path from "node:path";

const publicDir = "public";
const contentDir = "content";
const indexPath = path.join(publicDir, "static", "contentIndex.json");
const index = JSON.parse(fs.readFileSync(indexPath, "utf8"));

const toSlugPart = (s) => s.trim().toLowerCase().replace(/\s+/g, "-");

// 1. Collect every real folder-note slug from content/ (e.g. "locations/ethrys/sara-dominion")
const backedFolders = new Set();
const walkContent = (dir, relParts = []) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkContent(full, [...relParts, entry.name]);
    } else if (entry.name.toLowerCase().endsWith(".md")) {
      const stem = toSlugPart(entry.name.slice(0, -3));
      const folderSlug = relParts.map(toSlugPart).join("/");
      const folderLeaf = relParts.length
        ? toSlugPart(relParts[relParts.length - 1])
        : "";
      if (folderSlug && (stem === "index" || stem === folderLeaf)) {
        backedFolders.add(folderSlug);
      }
    }
  }
};
walkContent(contentDir);

// 2. Remove synthetic folder HTML pages (like public/groups/index.html) that lack a backing note
const walkPublic = (dir, relParts = []) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const nextParts = [...relParts, entry.name];
    const full = path.join(dir, entry.name);
    walkPublic(full, nextParts);

    const folderSlug = nextParts.join("/").toLowerCase();
    if (folderSlug === "static" || folderSlug.startsWith("tags")) continue;

    const indexHtml = path.join(full, "index.html");
    if (fs.existsSync(indexHtml) && !backedFolders.has(folderSlug)) {
      fs.rmSync(indexHtml);
      // Remove directory only if it is now completely empty
      if (fs.readdirSync(full).length === 0) {
        fs.rmdirSync(full);
      }
      delete index[`${folderSlug}/index`];
    }
  }
};
walkPublic(publicDir);

// 3. Rewrite bare folder-note link stems (e.g. "sara-dominion" -> "locations/ethrys/sara-dominion/")
const folderAliasMap = new Map();
for (const folderSlug of backedFolders) {
  const leaf = folderSlug.split("/").pop();
  if (leaf) {
    folderAliasMap.set(leaf, `${folderSlug}/`);
  }
}

for (const entry of Object.values(index)) {
  if (!Array.isArray(entry?.links)) continue;
  entry.links = [
    ...new Set(
      entry.links.map((target) => {
        const clean = target.replace(/\/+$/, "");
        return folderAliasMap.get(clean) ?? target;
      }),
    ),
  ];
}

fs.writeFileSync(indexPath, JSON.stringify(index));
