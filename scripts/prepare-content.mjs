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

function yamlString(value) {
  return JSON.stringify(value);
}

function readTitle(fm, fallback) {
  const match = fm.match(/^title:\s*(.*)$/m);
  if (!match) return { found: false, value: fallback };
  const cleaned = match[1].trim().replace(/^["']|["']$/g, "");
  return { found: true, value: cleaned || fallback };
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
      .map((a) => `  - ${yamlString(a)}`)
      .join("\n");
    return {
      content: `---\ntitle: ${yamlString(defaultTitle)}\naliases:\n${aliasLines}\n---\n${raw}`,
      displayTitle: defaultTitle,
    };
  }

  let fm = fmMatch[1];
  const rest = raw.slice(fmMatch[0].length);
  const titleInfo = readTitle(fm, defaultTitle);
  const displayTitle = titleInfo.value;

  if (!titleInfo.found) {
    fm = `title: ${yamlString(displayTitle)}\n${fm}`;
  } else if (/^title:\s*["']?["']?\s*$/m.test(fm)) {
    fm = fm.replace(
      /^title:\s*["']?["']?\s*$/m,
      `title: ${yamlString(displayTitle)}`,
    );
  }

  if (displayTitle.toLowerCase() !== folderName.toLowerCase()) {
    aliasCandidates.push(displayTitle);
  }

  const missingAliases = aliasCandidates.filter(
    (a) =>
      !new RegExp(`^\\s*-\\s*["']?${escapeRegex(a)}["']?\\s*$`, "mi").test(fm),
  );

  if (missingAliases.length > 0) {
    const added = missingAliases.map((a) => `  - ${yamlString(a)}`).join("\n");
    if (/^aliases:\s*$/m.test(fm)) {
      fm = fm.replace(/^aliases:\s*$/m, `aliases:\n${added}`);
    } else if (/^aliases:\s*\[(.*)\]\s*$/m.test(fm)) {
      fm = fm.replace(/^aliases:\s*\[(.*)\]\s*$/m, (_, inner) => {
        const existing = inner.trim();
        const formatted = missingAliases.map((a) => yamlString(a)).join(", ");
        const joined = existing ? `${existing}, ${formatted}` : formatted;
        return `aliases: [${joined}]`;
      });
    } else {
      fm += `\naliases:\n${added}`;
    }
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
