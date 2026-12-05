#!/usr/bin/env node
/**
 * Recipe 15 (Node.js) — Model-Agnostic AI Agent Environments (Claude / Gemini / OpenAI -> Sentinel & Android ProLab)
 *
 * Usage:
 *   node recipes/15-model-agnostic-agent-environments/agent_env_demo.mjs --demo
 *   DEXMOND_API_KEY=dx_live_... node recipes/15-model-agnostic-agent-environments/agent_env_demo.mjs
 */
import { callDexmond } from '../../shared/dexmond.mjs';

const isDemo = process.argv.includes('--demo') || !process.env.DEXMOND_API_KEY;
const MODULES_URL = process.env.DEXMOND_MODULES_URL || 'https://dexmond.com/api/v1/modules.php';

function toOpenAiTools(modules) {
  return modules.flatMap((m) => (m.operations || []).map((op) => ({
    type: 'function',
    function: {
      name: `dexmond_${String(op.operation || op.slug).replace(/[.-]/g, '_')}`,
      description: `[${m.module_id} | ${op.access_class}] ${op.summary || op.name || ''}`,
      parameters: { type: 'object', properties: {}, additionalProperties: true },
    },
  })));
}

function toClaudeTools(modules) {
  return modules.flatMap((m) => (m.operations || []).map((op) => ({
    name: `dexmond_${String(op.operation || op.slug).replace(/[.-]/g, '_')}`,
    description: `[${m.module_id} | ${op.access_class}] ${op.summary || op.name || ''}`,
    input_schema: { type: 'object', properties: {}, additionalProperties: true },
  })));
}

function toGeminiDeclarations(modules) {
  return modules.flatMap((m) => (m.operations || []).map((op) => ({
    name: `dexmond_${String(op.operation || op.slug).replace(/[.-]/g, '_')}`,
    description: `[${m.module_id} | ${op.access_class}] ${op.summary || op.name || ''}`,
    parameters: { type: 'object', properties: {} },
  })));
}

async function main() {
  const res = await fetch(MODULES_URL, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Module discovery failed: HTTP ${res.status}`);
  const discovery = await res.json();
  const modules = Array.isArray(discovery.modules) ? discovery.modules : [];
  const targetEnvs = modules.filter((m) => ['sentinel', 'prolab', 'android-prolab'].includes(m.module_id));

  const openaiTools = toOpenAiTools(targetEnvs);
  const claudeTools = toClaudeTools(targetEnvs);
  const geminiDecls = toGeminiDeclarations(targetEnvs);

  // In live mode (DEXMOND_API_KEY set), execute a read-only Sentinel policy compilation.
  // In --demo mode, verify live /api/v1/modules.php discovery and provider tool schemas without burning demo.php quota.
  let execution = null;
  if (!isDemo) {
    const sentinelParams = {
      rules: [
        { direction: 'ingress', action: 'allow', protocol: 'tcp', cidr: '0.0.0.0/0', port: 443, comment: 'Public TLS' },
        { direction: 'ingress', action: 'allow', protocol: 'tcp', cidr: '10.10.0.0/24', port: 22, comment: 'Admin VPN' },
      ],
    };
    execution = await callDexmond('sentinel', 'policy_compile', sentinelParams);
  }

  console.log(JSON.stringify({
    ok: true,
    mode: isDemo ? 'demo' : 'live',
    discovery_url: MODULES_URL,
    total_modules_discovered: modules.length,
    specialized_environments_loaded: targetEnvs.map((m) => m.module_id),
    tool_schemas_generated: {
      openai: openaiTools.length,
      claude: claudeTools.length,
      gemini: geminiDecls.length,
    },
    confirmation_policy: 'state_mutating operations require explicit X-Dexmond-Confirm-Action: true',
    sentinel_execution_ok: isDemo ? 'skipped_in_discovery_demo' : Boolean(execution && execution.ok !== false),
  }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
