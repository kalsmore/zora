import fs from "node:fs";
import { spawnSync, execSync } from "node:child_process";

let payload = {};
try {
  payload = JSON.parse(fs.readFileSync(0, "utf8") || "{}");
} catch {
  process.exit(0);
}

// Prevent infinite Stop-hook loops after Claude has already retried once
if (payload.stop_hook_active) process.exit(0);

let changed = [];
try {
  changed = execSync("git status --porcelain", { encoding: "utf8" })
    .split("\n")
    .map((l) => l.slice(3).trim())
    .filter(Boolean);
} catch {
  process.exit(0);
}

const hasCodeChanges = changed.some((f) => /\.(ts|tsx|js|jsx|mjs|cjs)$/.test(f));
const hasSqlChanges = changed.some((f) => f.startsWith("supabase/") && f.endsWith(".sql"));

if (!hasCodeChanges && !hasSqlChanges) process.exit(0);

function runGate(label, cmd, args) {
  // Windows: npx/npm are .cmd files, which spawnSync finds only through a shell (otherwise ENOENT and a blank failure).
  const win = process.platform === "win32"; // args are fixed literals below, never user input
  const res = win ? spawnSync([cmd, ...args].join(" "), { encoding: "utf8", shell: true }) : spawnSync(cmd, args, { encoding: "utf8" });
  if (res.status !== 0) {
    const output = `${res.error ? `could not start ${cmd}: ${res.error.message}\n` : ""}${res.stdout ?? ""}\n${res.stderr ?? ""}`.trim().split("\n").slice(-35).join("\n");
    process.stderr.write(`GATE FAILED [${label}]. Fix before finishing:\n${output}\n`);
    process.exit(2);
  }
}

if (hasCodeChanges) {
  runGate("tsc --noEmit", "npx", ["tsc", "--noEmit"]);
  runGate("npm test", "npm", ["test"]);
}

if (hasSqlChanges) {
  const sbStatus = spawnSync("supabase", ["status"], { encoding: "utf8" });
  if (sbStatus.status === 0) {
    runGate("supabase test db", "supabase", ["test", "db"]);
  } else {
    process.stderr.write("NOTE: SQL files changed but local Supabase is stopped. Run `supabase start && supabase test db` before merging.\n");
  }
}
