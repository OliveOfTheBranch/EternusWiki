import fs from "node:fs";

const indexPath = "public/static/contentIndex.json";
const raw = JSON.parse(fs.readFileSync(indexPath, "utf8"));

const normalizeSlug = (slug) => {
  if (!slug || slug === "/" || slug === "index") return "index";
  return slug.replace(/\/index$/, "").replace(/^\/+|\/+$/g, "");
};

const fixed = {};

for (const [key, entry] of Object.entries(raw)) {
  const cleanKey = normalizeSlug(key);
  const cleanLinks = Array.isArray(entry.links)
    ? [...new Set(entry.links.map(normalizeSlug))]
    : [];

  if (!fixed[cleanKey]) {
    fixed[cleanKey] = {
      ...entry,
      slug: cleanKey,
      links: cleanLinks,
    };
  } else {
    // Merge into one node instead of creating duplicate entries
    fixed[cleanKey] = {
      ...fixed[cleanKey],
      ...entry,
      title:
        entry.title && entry.title !== cleanKey
          ? entry.title
          : fixed[cleanKey].title,
      slug: cleanKey,
      links: [...new Set([...fixed[cleanKey].links, ...cleanLinks])],
    };
  }
}

fs.writeFileSync(indexPath, JSON.stringify(fixed));
