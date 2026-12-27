// scripts/prepare-content.mjs
import fs from "node:fs";
import path from "node:path";

const CONTENT_DIR = "content";
const converted = [];

function toPosix(p) {
  return p.split(path.sep).join("/").normalize("NFC");
}

function normKey(str) {
  return str.trim().normalize("NFC").toLowerCase();
}

function formatTitle(folderName) {
  const clean = folderName.normalize("NFC").replace(/[-_]+/g, " ").trim();
  if (!clean) return clean;

  // Preserve the folder name's own casing; only capitalize words that start lowercase
  return clean
    .split(/(\s+)/)
    .map((part) => {
      if (/^\s+$/.test(part)) return part;
      const [first, ...rest] = [...part];
      return first.toLocaleUpperCase() + rest.join("");
    })
    .join("");
}

function yamlValue(value) {
  if (Array.isArray(value)) {
    if (value.length === 0) return "[]";
    return `\n${value.map((item) => `  - ${yamlValue(item)}`).join("\n")}`;
  }
  if (value && typeof value === "object") {
    return JSON.stringify(value);
  }
  if (
    typeof value === "boolean" ||
    typeof value === "number" ||
    value === null
  ) {
    return String(value);
  }
  return JSON.stringify(String(value).normalize("NFC"));
}

function normalizeFrontmatter(fm) {
  const trimmed = fm.trim();
  if (!trimmed.startsWith("{")) return fm;

  try {
    const parsed = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return fm;
    }
    return Object.entries(parsed)
      .map(([key, val]) => `${key}: ${yamlValue(val)}`)
      .join("\n");
  } catch {
    return fm;
  }
}

function readTitle(fm, fallback) {
  const match = fm.match(/^title:\s*(.*)$/im);
  if (!match) return { found: false, value: fallback };
  const cleaned = match[1]
    .trim()
    .replace(/^["']|["']$/g, "")
    .normalize("NFC");
  return { found: true, value: cleaned || fallback };
}

function ensureFrontmatter(raw, folderName) {
  const defaultTitle = formatTitle(folderName);
  const fmMatch = raw.match(/^---\r?\n([\s\S]*?)\r?\n---(\r?\n|$)/);

  if (!fmMatch) {
    return {
      content: `---\ntitle: ${JSON.stringify(defaultTitle)}\n---\n${raw}`,
      displayTitle: defaultTitle,
    };
  }

  let fm = normalizeFrontmatter(fmMatch[1]);
  const rest = raw.slice(fmMatch[0].length);
  const titleInfo = readTitle(fm, defaultTitle);
  const displayTitle = titleInfo.value;

  if (!titleInfo.found) {
    fm = `title: ${JSON.stringify(displayTitle)}\n${fm}`;
  } else if (/^title:\s*["']?["']?\s*$/im.test(fm)) {
    fm = fm.replace(
      /^title:\s*["']?["']?\s*$/im,
      `title: ${JSON.stringify(displayTitle)}`,
    );
  }

  return {
    content: `---\n${fm}\n---\n${rest}`,
    displayTitle,
  };
}

function convertFolderNotes(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const sub = path.join(dir, entry.name);
    const folderNote = path.join(sub, `${entry.name}.md`);
    const indexNote = path.join(sub, "index.md");

    if (fs.existsSync(folderNote) && !fs.existsSync(indexNote)) {
      const relFolder = toPosix(path.relative(CONTENT_DIR, sub));
      const raw = fs.readFileSync(folderNote, "utf8");
      const { content, displayTitle } = ensureFrontmatter(raw, entry.name);

      fs.writeFileSync(indexNote, content, "utf8");
      fs.unlinkSync(folderNote);

      converted.push({
        folderName: entry.name.normalize("NFC"),
        relFolder,
        displayTitle,
      });
    }

    convertFolderNotes(sub);
  }
}

function rewriteWikilinks(dir) {
  if (converted.length === 0) return;

  const byTarget = new Map();
  for (const item of converted) {
    const keys = [
      normKey(item.folderName),
      normKey(item.displayTitle),
      normKey(`${item.relFolder}/${item.folderName}`),
    ];
    for (const key of keys) {
      byTarget.set(key, item);
    }
  }

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      rewriteWikilinks(full);
      continue;
    }
    if (!entry.name.endsWith(".md")) continue;

    const raw = fs.readFileSync(full, "utf8");
    const updated = raw.replace(
      /(!?)\[\[([^\]|#]+)(#[^\]|]+)?(\|[^\]]+)?\]\]/g,
      (match, embed, target, heading = "", alias = "") => {
        if (embed) return match;
        const matchItem = byTarget.get(normKey(target));
        if (!matchItem) return match;
        const label = alias || `|${target.trim().normalize("NFC")}`;
        return `[[${matchItem.relFolder}/index${heading}${label}]]`;
      },
    );

    if (updated !== raw) {
      fs.writeFileSync(full, updated, "utf8");
    }
  }
}

convertFolderNotes(CONTENT_DIR);
rewriteWikilinks(CONTENT_DIR);
