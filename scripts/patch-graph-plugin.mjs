import fs from "node:fs";

const files = [
  "node_modules/@quartz-community/graph/dist/components/index.js",
  "node_modules/@quartz-community/graph/dist/index.js",
];

const patches = [
  {
    target: "for(var Ju in Ku)eu.set(Fu(Ju),Ku[Ju])",
    replacement:
      'for(var Ju in Ku)eu.set(Fu(Ju),Ku[Ju]);!eu.has(m)&&eu.has(m+"/")&&(m+="/")',
  },
  {
    target: "if(Vu>=0)for(var pu=[m],Cu=new Set([m])",
    replacement: "if(Vu>=0)for(var pu=eu.has(m)?[m]:[],Cu=new Set(pu)",
  },
];

for (const file of files) {
  if (!fs.existsSync(file)) continue;
  let src = fs.readFileSync(file, "utf8");
  for (const { target, replacement } of patches) {
    if (src.includes(replacement)) continue;
    if (!src.includes(target)) {
      throw new Error(`Expected snippet not found in ${file}: ${target}`);
    }
    src = src.replaceAll(target, replacement);
  }
  fs.writeFileSync(file, src);
}
