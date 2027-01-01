import fs from "node:fs";
import path from "node:path";

const contentDir = "content";
const indexPath = path.join("public", "static", "contentIndex.json");
const index = JSON.parse(fs.readFileSync(indexPath, "utf8"));

const toSlugPart = (s) => s.trim().toLowerCase().replace(/\s+/g, "-");

// 1. Find every folder that has a real index.md or <folder>.md note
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

// 2. Remove unbacked folder entries from contentIndex.json ONLY (leave HTML pages intact)
const hiddenFolderSlugs = new Set();
for (const key of Object.keys(index)) {
  if (!key.endsWith("/index")) continue;
  const folderSlug = key.slice(0, -"/index".length).toLowerCase();
  if (!backedFolders.has(folderSlug)) {
    delete index[key];
    hiddenFolderSlugs.add(folderSlug);
    hiddenFolderSlugs.add(`${folderSlug}/`);
    hiddenFolderSlugs.add(key);
  }
}

// 3. Rewrite bare backed folder-note stems and drop links to hidden unbacked folders
const folderAliasMap = new Map();
for (const folderSlug of backedFolders) {
  const leaf = folderSlug.split("/").pop();
  if (leaf) {
    folderAliasMap.set(leaf, `${folderSlug}/`);
  }
}

for (const entry of Object.values(index)) {
  if (!Array.isArray(entry?.links)) continue;
  const nextLinks = entry.links
    .filter((target) => !hiddenFolderSlugs.has(target.toLowerCase()))
    .map((target) => {
      const clean = target.replace(/\/+$/, "");
      return folderAliasMap.get(clean) ?? target;
    });
  entry.links = [...new Set(nextLinks)];
}

fs.writeFileSync(indexPath, JSON.stringify(index));
