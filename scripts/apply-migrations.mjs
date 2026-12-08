import { neon } from "@neondatabase/serverless";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

const databaseUrl = process.env.CHATBOT_MIGRATION_DATABASE_URL?.trim();
if (!databaseUrl) {
  console.error("CHATBOT_MIGRATION_DATABASE_URL is not set");
  process.exit(1);
}

const sql = neon(databaseUrl);

function splitStatements(content) {
  const statements = [];
  let current = "";
  let inDollarQuote = false;
  let dollarTag = "";

  for (let i = 0; i < content.length; i++) {
    const ch = content[i];

    if (!inDollarQuote && ch === "$" && content[i + 1] === "$") {
      let tag = "$$";
      let j = i + 2;
      current += tag;
      i = j - 1;
      inDollarQuote = true;
      dollarTag = tag;
      continue;
    }

    if (!inDollarQuote && ch === "$") {
      let j = i + 1;
      while (j < content.length && /[a-zA-Z0-9_]/.test(content[j])) j++;
      if (j < content.length && content[j] === "$") {
        const tag = content.slice(i, j + 1);
        current += tag;
        i = j;
        inDollarQuote = true;
        dollarTag = tag;
        continue;
      }
    }

    if (inDollarQuote) {
      current += ch;
      if (current.endsWith(dollarTag) && current.length > dollarTag.length * 2) {
        inDollarQuote = false;
        dollarTag = "";
      }
      continue;
    }

    if (ch === "-" && content[i + 1] === "-") {
      let j = i + 2;
      while (j < content.length && content[j] !== "\n") j++;
      i = j;
      current += "\n";
      continue;
    }

    if (ch === ";") {
      const trimmed = current.trim();
      if (trimmed) statements.push(trimmed);
      current = "";
      continue;
    }

    current += ch;
  }

  const trimmed = current.trim();
  if (trimmed) statements.push(trimmed);

  return statements;
}

const migrations = [
  "0001-conversations-and-transcripts.sql",
  "0002-crm-outbox.sql",
  "0003-operations-and-incidents.sql",
  "0004-central-platform-identity.sql",
  "0005-ai-studio-governance.sql",
  "0006-agent-registry-and-versions.sql",
  "0007-conversation-flow-builder.sql",
  "0008-auth-widget-knowledge.sql",
  "0009-workspace-team-invitations.sql",
  "0010-workspace-activity.sql",
  "0011-workspace-api-tokens.sql",
  "0012-widget-lead-handoff.sql",
  "0013-create-runtime-role.sql",
  "0014-channel-conversations.sql",
  "0015-performance-indexes.sql",
  "0016-workspace-settings.sql",
];

const sqlDir = resolve(__dirname, "..", "docs", "sql");

for (const file of migrations) {
  const path = resolve(sqlDir, file);
  const content = readFileSync(path, "utf8");
  const stmts = splitStatements(content);
  console.log(`Applying ${file} (${stmts.length} statements)...`);
  try {
    for (let i = 0; i < stmts.length; i++) {
      await sql.query(stmts[i]);
    }
    console.log(`  OK`);
  } catch (err) {
    console.error(`  FAILED: ${err.message}`);
    process.exit(1);
  }
}

console.log("\nAll migrations applied successfully.");

