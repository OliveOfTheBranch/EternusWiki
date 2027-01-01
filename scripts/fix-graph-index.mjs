import fs from "node:fs";

const indexPath = "public/static/contentIndex.json";
const index = JSON.parse(fs.readFileSync(indexPath, "utf8"));

const hasRealFolderNote = (key, entry) => {
  if (!key.endsWith("/index")) return true;
  const fp = String(entry?.filePath || "").replace(/\\/g, "/");
  if (!fp.toLowerCase().endsWith(".md")) return false;

  const folderSlug = key.slice(0, -"/index".length).toLowerCase();
  const folderLeaf = folderSlug.split("/").pop();
  const stem = fp
    .split("/")
    .pop()
    .replace(/\.md$/i, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-");

  return stem === "index" || stem === folderLeaf;
};

for (const [key, entry] of Object.entries(index)) {
  if (!hasRealFolderNote(key, entry)) {
    delete index[key];
  }
}

// Map each folder note's bare filename stem (e.g. "sara-dominion")
// to its Quartz SimpleSlug ("locations/ethrys/sara-dominion/")
const folderAliasMap = new Map();

for (const [key, entry] of Object.entries(index)) {
  if (!key.endsWith("/index")) continue;

  const folderSimpleSlug = key.slice(0, -"index".length); // keeps trailing "/"
  const folderName = folderSimpleSlug.slice(0, -1).split("/").pop();
  if (folderName) {
    folderAliasMap.set(folderName, folderSimpleSlug);
  }

  // Also map from filePath stem (e.g. "Sara Dominion.md" -> "sara-dominion")
  if (entry?.filePath) {
    const stem = entry.filePath
      .split("/")
      .pop()
      .replace(/\.md$/i, "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, "-");
    if (stem) {
      folderAliasMap.set(stem, folderSimpleSlug);
    }
  }
}

// Rewrite ONLY matching bare folder-note strings inside existing links arrays
for (const entry of Object.values(index)) {
  if (!Array.isArray(entry?.links)) continue;
  const updated = entry.links.map((target) => {
    const clean = target.replace(/\/+$/, "");
    return folderAliasMap.get(clean) ?? target;
  });
  entry.links = [...new Set(updated)];
}

fs.writeFileSync(indexPath, JSON.stringify(index));
