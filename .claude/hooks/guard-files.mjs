import fs from "node:fs";

const SECRET_PATTERNS = [
  { name: "Stripe secret/webhook key", re: /\b(sk_live|rk_live|whsec)_[A-Za-z0-9]{16,}\b/ },
  { name: "Resend API key", re: /\bre_[A-Za-z0-9_]{20,}\b/ },
  { name: "AWS access key", re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "GitHub token", re: /\b(ghp|gho|ghs|github_pat)_[A-Za-z0-9_]{20,}\b/ },
  { name: "JWT / Supabase service key", re: /\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\b/ },
  { name: "Private PEM key", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
];

const BLOCKED_PATHS = [
  { reason: "Never edit real .env files (use .env.example only)", re: /(^|\/)\.env($|\.(?!example$))/i },
  { reason: "Do not modify generated build info (tsconfig.tsbuildinfo)", re: /(^|\/)tsconfig\.tsbuildinfo$/ },
  { reason: "Config protection: fix source code instead of weakening tsconfig/linter/hook configs", re: /(^|\/)(tsconfig\.json|eslint\.config\.\w+|\.eslintrc(\.\w+)?|\.claude\/settings\.json)$/ },
];

function block(msg) {
  process.stderr.write(`BLOCKED by guard-files: ${msg}\n`);
  process.exit(2);
}

let payload = {};
try {
  payload = JSON.parse(fs.readFileSync(0, "utf8") || "{}");
} catch {
  process.exit(0);
}

const input = payload.tool_input ?? {};
const filePath = String(input.file_path ?? "").replace(/\\/g, "/");

for (const rule of BLOCKED_PATHS) {
  if (rule.re.test(filePath)) block(`${rule.reason} (${filePath})`);
}

const textToScan = [input.content, input.new_string].filter(Boolean).join("\n");
for (const secret of SECRET_PATTERNS) {
  if (secret.re.test(textToScan)) {
    block(`Detected possible ${secret.name} in ${filePath}. Move secrets to environment variables.`);
  }
}
