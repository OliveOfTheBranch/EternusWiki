// scripts/prepare-content.mjs
import fs from "node:fs";
import path from "node:path";

const CONTENT_DIR = "content";
const converted = [];

function toPosix(p) {
  return p.split(path.sep).join("/");
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function formatTitle(folderName) {
  return folderName
    .replace(/[-_]+/g, " ")
    .trim()
    .replace(/\b\p{L}/gu, (ch) => ch.toUpperCase());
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
  return JSON.stringify(String(value));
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
  const cleaned = match[1].trim().replace(/^["']|["']$/g, "");
  return { found: true, value: cleaned || fallback };
}

function mergeAliases(fm, aliasCandidates) {
  const missing = aliasCandidates.filter(
    (a) =>
      !new RegExp(`^\\s*-\\s*["']?${escapeRegex(a)}["']?\\s*$`, "mi").test(
        fm,
      ) &&
      !new RegExp(`^aliases?:\\s*["']?${escapeRegex(a)}["']?\\s*$`, "mi").test(
        fm,
      ),
  );

  if (missing.length === 0) return fm;

  const addedLines = missing.map((a) => `  - ${JSON.stringify(a)}`).join("\n");
  const inlineArrayRe = /^(aliases?:)[ \t]*\[(.*)\][ \t]*$/im;
  const scalarRe = /^(aliases?:)[ \t]+([^\r\n#]+?)[ \t]*$/im;
  const blockKeyRe = /^(aliases?:)[ \t]*(?:#.*)?$/im;

  if (inlineArrayRe.test(fm)) {
    return fm.replace(inlineArrayRe, (_, key, inner) => {
      const existing = inner.trim();
      const formatted = missing.map((a) => JSON.stringify(a)).join(", ");
      return `${key} [${existing ? `${existing}, ${formatted}` : formatted}]`;
    });
  }

  if (scalarRe.test(fm)) {
    return fm.replace(scalarRe, (_, key, singleVal) => {
      const cleaned = singleVal.trim().replace(/^["']|["']$/g, "");
      return `${key}\n  - ${JSON.stringify(cleaned)}\n${addedLines}`;
    });
  }

  if (blockKeyRe.test(fm)) {
    return fm.replace(blockKeyRe, (line) => `${line}\n${addedLines}`);
  }

  return `${fm}\naliases:\n${addedLines}`;
}

function ensureFrontmatter(raw, folderName, relFolder) {
  const defaultTitle = formatTitle(folderName);
  const aliasCandidates = [folderName, `${relFolder}/${folderName}`];
  const fmMatch = raw.match(/^---\r?\n([\s\S]*?)\r?\n---(\r?\n|$)/);

  if (!fmMatch) {
    if (defaultTitle.toLowerCase() !== folderName.toLowerCase()) {
      aliasCandidates.push(defaultTitle);
    }
    const aliasLines = aliasCandidates
      .map((a) => `  - ${JSON.stringify(a)}`)
      .join("\n");
    return {
      content: `---\ntitle: ${JSON.stringify(defaultTitle)}\naliases:\n${aliasLines}\n---\n${raw}`,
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

  if (displayTitle.toLowerCase() !== folderName.toLowerCase()) {
    aliasCandidates.push(displayTitle);
  }

  fm = mergeAliases(fm, aliasCandidates);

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
      const { content, displayTitle } = ensureFrontmatter(
        raw,
        entry.name,
        relFolder,
      );

      fs.writeFileSync(indexNote, content, "utf8");
      fs.unlinkSync(folderNote);

      converted.push({
        folderName: entry.name,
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
      item.folderName.toLowerCase(),
      item.displayTitle.toLowerCase(),
      `${item.relFolder}/${item.folderName}`.toLowerCase(),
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
        const matchItem = byTarget.get(target.trim().toLowerCase());
        if (!matchItem) return match;
        const label = alias || `|${target.trim()}`;
        return `[[${matchItem.relFolder}/${heading}${label}]]`;
      },
    );

    if (updated !== raw) {
      fs.writeFileSync(full, updated, "utf8");
    }
  }
}

convertFolderNotes(CONTENT_DIR);
rewriteWikilinks(CONTENT_DIR);
