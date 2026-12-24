// Vercel runs this before every build. It fetches the released version of the app and hands over to that version's
// own scripts/apply-update.mjs, so later releases can change how they are installed.
// This file stays as it was on the day the site was first deployed. Keep it small.
// If anything fails, the build stops and the site that is online stays online.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const repo = process.env.HEADLESSNEXT_UPDATE_REPO || "https://github.com/Siyana158/headlessnext-live";
const version = process.env.HEADLESSNEXT_VERSION || "stable";
const run = (file, args) => execFileSync(file, args, { stdio: "inherit" });

if (!process.env.VERCEL) {
  console.error("This script replaces the app's files, so it only runs on Vercel. Use npm install on your computer.");
  process.exit(1);
}
if (version === "off") {
  console.log("HEADLESSNEXT_VERSION is off: building the files in this repository.");
  run(process.execPath, ["scripts/apply-update.mjs"]);
} else {
  if (!/^\w[\w./-]*$/.test(version)) throw new Error("HEADLESSNEXT_VERSION must be a version such as v0.2.0, stable or off.");
  const folder = mkdtempSync(join(tmpdir(), "headlessnext-"));
  try {
    run("git", ["clone", "--quiet", "--depth", "1", "--branch", version, "--", repo, folder]);
    run(process.execPath, [join(folder, "scripts/apply-update.mjs"), folder]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
