import fs from "node:fs";

const files = [
  "node_modules/@quartz-community/graph/dist/components/index.js",
  "node_modules/@quartz-community/graph/dist/index.js",
];

const target = "for(var Ju in Ku)eu.set(Fu(Ju),Ku[Ju])";
const replacement =
  'for(var Ju in Ku)eu.set(Fu(Ju),Ku[Ju]);!eu.has(m)&&eu.has(m+"/")&&(m+="/")';

for (const file of files) {
  if (!fs.existsSync(file)) continue;
  const src = fs.readFileSync(file, "utf8");
  if (src.includes(replacement)) continue;
  if (!src.includes(target)) {
    throw new Error(`Expected snippet not found in ${file}`);
  }
  fs.writeFileSync(file, src.replaceAll(target, replacement));
}
