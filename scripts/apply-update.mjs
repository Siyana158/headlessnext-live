// Second half of an update, started by scripts/update.mjs: node apply-update.mjs [folder with the new version]
// Files that the site's owner added stay. Files that came with the app are replaced.
import { execSync } from "node:child_process";
import { cpSync, readFileSync } from "node:fs";
import { basename } from "node:path";

const from = process.argv[2];
if (from) {
  cpSync(from, process.cwd(), { recursive: true, force: true, filter: (path) => basename(path) !== ".git" });
}
console.log(`HeadlessNext Live Site ${JSON.parse(readFileSync("package.json", "utf8")).version}`);
execSync("npm ci --no-audit --no-fund", { stdio: "inherit" });
