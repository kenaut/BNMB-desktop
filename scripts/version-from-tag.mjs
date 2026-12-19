import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const ref = process.env.GITHUB_REF_NAME ?? "";
const match = /^v(\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?)$/.exec(ref);
if (!match) {
  console.log(`GITHUB_REF_NAME=${ref || "(empty)"}，不是发布标签，跳过版本同步。`);
  process.exit(0);
}

const version = match[1];
console.log(`从标签 ${ref} 同步版本号 ${version}`);

const root = resolve(import.meta.dirname, "..");

function updateJson(file, mutate) {
  const path = resolve(root, file);
  const json = JSON.parse(readFileSync(path, "utf8"));
  mutate(json);
  writeFileSync(path, `${JSON.stringify(json, null, 2)}\n`);
}

updateJson("package.json", (json) => {
  json.version = version;
});
updateJson("package-lock.json", (json) => {
  json.version = version;
  if (json.packages?.[""]) json.packages[""].version = version;
});
updateJson("src-tauri/tauri.conf.json", (json) => {
  json.version = version;
});
