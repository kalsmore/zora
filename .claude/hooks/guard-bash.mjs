import fs from "node:fs";
import { execSync } from "node:child_process";

const SECRET_RE =
  /\b(sk_live|rk_live|whsec)_[A-Za-z0-9]{16,}\b|\bre_[A-Za-z0-9_]{20,}\b|\bAKIA[0-9A-Z]{16}\b|\b(ghp|gho|ghs|github_pat)_[A-Za-z0-9_]{20,}\b|\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\b|-----BEGIN [A-Z ]*PRIVATE KEY-----/;

function block(msg) {
  process.stderr.write(`BLOCKED by guard-bash: ${msg}\n`);
  process.exit(2);
}

let payload = {};
try {
  payload = JSON.parse(fs.readFileSync(0, "utf8") || "{}");
} catch {
  process.exit(0);
}

const cmd = String(payload.tool_input?.command ?? "");

if (/--no-verify\b|\bgit\s+commit\b[^\n]*\s-n\b/.test(cmd)) {
  block("Bypassing git hooks (--no-verify / -n) is forbidden.");
}
if (/\bgit\s+push\b[^\n]*(\s--force\b|\s-f\b)/.test(cmd)) {
  block("Force pushing is forbidden.");
}
if (/\bgit\s+reset\s+--hard\b/.test(cmd)) {
  block("git reset --hard is forbidden.");
}
if (/(demo_load|demo_clear)\.sql/.test(cmd) && !/(localhost|127\.0\.0\.1)/.test(cmd)) {
  block("Refusing to run demo SQL without an explicit localhost/127.0.0.1 target.");
}

if (/\bgit\s+commit\b/.test(cmd)) {
  const stagedFiles = execSync("git diff --cached --name-only", { encoding: "utf8" })
    .split("\n")
    .filter(Boolean);

  for (const file of stagedFiles) {
    if (/(^|\/)\.env($|\.(?!example$))/i.test(file) || /(^|\/)tsconfig\.tsbuildinfo$/.test(file)) {
      block(`Unstage forbidden file before committing: ${file}`);
    }
  }

  const diff = execSync("git diff --cached -U0", { encoding: "utf8" });
  const addedLines = diff
    .split("\n")
    .filter((line) => line.startsWith("+") && !line.startsWith("+++"))
    .join("\n");

  if (SECRET_RE.test(addedLines)) {
    block("Staged diff contains a hardcoded secret or token. Remove it before committing.");
  }
}
