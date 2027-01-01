import fs from "node:fs";

const indexPath = "public/static/contentIndex.json";
const index = JSON.parse(fs.readFileSync(indexPath, "utf8"));

for (const [key, entry] of Object.entries(index)) {
  if (!entry || typeof entry !== "object") continue;

  // Keep Quartz's native key format; only fix missing/path-like titles
  const cleanNoSlash = key.replace(/\/+$/, "");
  if (!entry.title || entry.title === key || entry.title === cleanNoSlash) {
    const lastSegment = cleanNoSlash.split("/").pop() || "Home";
    entry.title = lastSegment
      .split("-")
      .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
      .join(" ");
  }

  if (Array.isArray(entry.links)) {
    entry.links = [...new Set(entry.links)];
  }
}

fs.writeFileSync(indexPath, JSON.stringify(index));
