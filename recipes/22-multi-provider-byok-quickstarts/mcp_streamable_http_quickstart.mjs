#!/usr/bin/env node
/**
 * Recipe 22.5 (Node.js): Streamable-HTTP MCP Quickstart (Zero-Auth 44-Tool Discovery + Authenticated Call)
 *
 * Uses @dexmond/sdk >= 3.9.0 against the live Streamable-HTTP MCP server at https://api.dexmond.com/mcp
 * (MCP 2025-06-18). Credentials travel strictly in HTTP headers (Authorization: Bearer), never in tool args.
 *
 * Environment variables:
 *   DEXMOND_API_KEY     - Optional for discovery; required for authenticated metered tool call (or with --require-auth)
 *   DEXMOND_UNIFIED_URL - Override API base URL (default: https://api.dexmond.com)
 *
 * Usage:
 *   node mcp_streamable_http_quickstart.mjs                 # Zero-auth 44-tool discovery (+ DLP call if key set)
 *   node mcp_streamable_http_quickstart.mjs --require-auth  # Fail fast if DEXMOND_API_KEY is unset
 */
import { DexmondUnifiedClient } from '@dexmond/sdk/unified';

const requireAuthFlag = process.argv.includes('--require-auth');
const baseUrl = (process.env.DEXMOND_UNIFIED_URL || 'https://api.dexmond.com').replace(/\/+$/, '');
const apiKey = (process.env.DEXMOND_API_KEY || '').trim();

if (requireAuthFlag && !apiKey) {
  console.error('Error: DEXMOND_API_KEY environment variable is required when --require-auth is passed.');
  process.exit(1);
}

const client = new DexmondUnifiedClient({ apiKey, baseUrl });

async function main() {
  // 1. Zero-auth Streamable-HTTP MCP initialize handshake (POST https://api.dexmond.com/mcp)
  const init = await client.mcpInitialize({ name: 'dexmond-cookbook-r22', version: '3.9.0' });

  // 2. Zero-auth discovery of all 44 annotated MCP tools
  const tools = await client.mcpListTools();
  const providerTools = tools
    .map((t) => t.name)
    .filter((name) => /^dexmond_(openai|anthropic|gemini|spacexsi)_/.test(name));

  // 3. Free 0-credit meta-tool call (no API key required)
  const modules = await client.mcpCallTool('dexmond_discover_modules', {});

  const summary = {
    mcp_endpoint: `${baseUrl}/mcp`,
    protocol_version: init.protocolVersion,
    server_info: init.serverInfo,
    total_tools_discovered: tools.length,
    multi_provider_tool_count: providerTools.length,
    multi_provider_tools: providerTools,
    discovered_module_count: Array.isArray(modules?.modules) ? modules.modules.length : modules?.module_count ?? null,
    authenticated_tool_call: null,
  };

  // 4. Authenticated metered MCP tool call (only when DEXMOND_API_KEY is set)
  if (apiKey) {
    const dlpResult = await client.mcpCallTool(
      'dexmond_dlp_scan',
      {
        text: 'Invoice payout for alice@acme.eu to IBAN IE29AIBK93115212345678.',
        action: 'redact',
      },
      { signReceipt: true }
    );
    summary.authenticated_tool_call = {
      tool: 'dexmond_dlp_scan',
      ok: dlpResult?.ok ?? true,
      finding_count: dlpResult?.output?.finding_count ?? dlpResult?.finding_count ?? null,
      redacted_text: dlpResult?.output?.redacted_text ?? dlpResult?.redacted_text ?? null,
      receipt_signed: Boolean(dlpResult?.proof_receipt),
    };
  } else {
    summary.authenticated_tool_call = {
      skipped: true,
      note: 'Set DEXMOND_API_KEY and re-run to execute an authenticated dexmond_dlp_scan MCP tool call.',
    };
  }

  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(`Streamable-HTTP MCP quickstart failed: ${err.message}`);
  process.exit(1);
});
