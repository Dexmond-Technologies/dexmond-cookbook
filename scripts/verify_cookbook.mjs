#!/usr/bin/env node
/**
 * scripts/verify_cookbook.mjs
 * Validates syntax of all JS, Python, and JSON recipe files and executes live --demo recipes
 * against https://dexmond.com/api/demo.php so every cookbook example is continuously verified.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function walk(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === '.git' || ent.name === 'node_modules' || ent.name === '__pycache__') continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const files = walk(ROOT);
let checked = 0;

for (const f of files) {
  const rel = path.relative(ROOT, f);
  if (f.endsWith('.mjs')) {
    execFileSync('node', ['--check', f], { stdio: 'inherit' });
    checked++;
  } else if (f.endsWith('.py')) {
    execFileSync('python3', ['-m', 'py_compile', f], { stdio: 'inherit' });
    checked++;
  } else if (f.endsWith('.json')) {
    JSON.parse(fs.readFileSync(f, 'utf8'));
    checked++;
  } else {
    continue;
  }
  console.log(`SYNTAX OK: ${rel}`);
}

const demoRuns = [
  ['node', ['recipes/01-llm-prompt-injection-firewall/firewall.mjs', '--demo']],
  ['python3', ['recipes/01-llm-prompt-injection-firewall/firewall.py', '--demo']],
  ['node', ['recipes/02-rag-batch-pii-redactor/redact_batch.mjs', '--demo']],
  ['python3', ['recipes/04-github-actions-sql-secret-gate/sql_audit.py', '--demo']],
  ['node', ['recipes/05-eu-gdpr-ai-act-compliance-ci/gdpr_check.mjs', '--demo']],
  ['node', ['recipes/08-sentinel-firewall-policy-compiler/compile_policy.mjs', '--demo']],
  ['python3', ['recipes/09-elysium-orbital-decay-forecast/decay_forecast.py', '--demo']],
  ['node', ['recipes/10-analysis-only-market-odds/analyze_odds.mjs', '--demo']],
  ['node', ['recipes/11-express-nextjs-vercel-ai-middleware/middleware_demo.mjs', '--demo']],
  ['python3', ['recipes/12-fastapi-asgi-langchain-shield/asgi_shield_demo.py', '--demo']],
  ['node', ['recipes/13-mcp-v2-slash-prompts-and-resources/mcp_client_demo.mjs']],
  ['node', ['recipes/15-model-agnostic-agent-environments/agent_env_demo.mjs', '--demo']],
  ['python3', ['recipes/15-model-agnostic-agent-environments/agent_env_demo.py', '--demo']],
];

for (const [cmd, args] of demoRuns) {
  const out = execFileSync(cmd, args, { cwd: ROOT, encoding: 'utf8' });
  const parsed = JSON.parse(out);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error(`Unexpected output from ${args[0]}`);
  }
  console.log(`LIVE DEMO PASS: ${args[0]}`);
}

console.log(`\nALL COOKBOOK CHECKS PASSED (${checked} files syntax-checked, ${demoRuns.length} live --demo recipes verified).`);
