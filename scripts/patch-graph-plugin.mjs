import fs from "node:fs";
import path from "node:path";

const folderPluginFiles = [
  "node_modules/@quartz-community/folder-page/dist/index.js",
  "node_modules/@quartz-community/folder-page/dist/pageType.js",
];

const helperCode = `
const __hasBackingNote = (slug, content) => {
  const folder = slug.replace(/\\/index$/, "").replace(/^\\/+|\\/+$/g, "");
  if (!folder) return true;
  const folderLeaf = folder.split("/").pop().toLowerCase();
  return content.some(([, vfile]) => {
    const fp = String(vfile?.data?.filePath || "").replace(/\\\\/g, "/");
    if (!fp) return false;
    const dir = fp.includes("/") ? fp.slice(0, fp.lastIndexOf("/")) : "";
    const stem = fp.split("/").pop().replace(/\\.md$/i, "");
    const normDir = dir.toLowerCase().replace(/\\s+/g, "-");
    const normStem = stem.toLowerCase().replace(/\\s+/g, "-");
    return normDir === folder.toLowerCase() && (normStem === "index" || normStem === folderLeaf);
  });
};
`;

for (const file of folderPluginFiles) {
  if (!fs.existsSync(file)) continue;
  let src = fs.readFileSync(file, "utf8");
  if (src.includes("__hasBackingNote")) continue;

  // Wrap any generate({ content, ... }) return array with __hasBackingNote
  const genPattern =
    /(generate\s*\(\s*\{\s*content[^}]*\}\s*\)\s*\{)([\s\S]*?)(\n\s*\})/;
  if (genPattern.test(src)) {
    src =
      helperCode +
      src.replace(genPattern, (_, head, body, tail) => {
        const wrappedBody = body.replace(
          /return\s+([^;]+);/g,
          "return ($1).filter((p) => !p?.slug || __hasBackingNote(p.slug, content));",
        );
        return `${head}${wrappedBody}${tail}`;
      });
    fs.writeFileSync(file, src);
    console.log(`Patched folder-page plugin: ${path.basename(file)}`);
  }
}
