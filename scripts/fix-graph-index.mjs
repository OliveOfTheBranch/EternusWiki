import fs from "node:fs";

const indexPath = "public/static/contentIndex.json";
const index = JSON.parse(fs.readFileSync(indexPath, "utf8"));

for (const [key, entry] of Object.entries(index)) {
  if (key.endsWith("/") && key !== "/") {
    const noSlash = key.slice(0, -1);
    if (!index[noSlash]) {
      index[noSlash] = { ...entry };
    }
  }
}

fs.writeFileSync(indexPath, JSON.stringify(index));
