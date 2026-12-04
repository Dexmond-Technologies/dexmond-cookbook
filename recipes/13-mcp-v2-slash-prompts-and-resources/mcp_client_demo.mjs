#!/usr/bin/env node
/**
 * Recipe 13 — Inspect Official Dexmond MCP Server v2.1.0 (22 Tools, 4 Slash Prompts, 2 Resources)
 * Demonstrates the exact JSON-RPC 2.0 requests sent by Claude Code, Cursor & Windsurf.
 */
const sampleHandshake = [
  { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'cookbook-demo', version: '1.1.0' } } },
  { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
  { jsonrpc: '2.0', id: 3, method: 'prompts/list', params: {} },
  { jsonrpc: '2.0', id: 4, method: 'prompts/get', params: { name: 'audit-sql-migration', arguments: { sql: 'CREATE TABLE public.orders(id uuid);' } } },
  { jsonrpc: '2.0', id: 5, method: 'resources/read', params: { uri: 'dexmond://security/benchmark' } },
];

console.log(JSON.stringify({
  mcp_package: '@dexmond/mcp-server@2.1.0',
  cursor_1click_install: 'https://dexmond.com/integrations.html#sec-cursor',
  prompts: ['audit-pr-diff', 'audit-sql-migration', 'gdpr-ai-act-review', 'compile-zero-trust-firewall'],
  resources: ['dexmond://catalog/tools', 'dexmond://security/benchmark'],
  jsonrpc_sequence: sampleHandshake,
}, null, 2));
