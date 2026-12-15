#!/usr/bin/env node
/**
 * Recipe 18: Zero-Install Streamable-HTTP MCP (MCP 2025-06-18) & Tool Annotations Client
 *
 * Demonstrates:
 *   1. JSON-RPC 2.0 Streamable-HTTP handshake (initialize -> ping -> tools/list -> tools/call)
 *   2. Reading standard MCP tool annotations (readOnlyHint, destructiveHint, idempotentHint, openWorldHint)
 *   3. Header-only authentication (Authorization: Bearer ...) so keys never enter agent transcripts
 *
 * Usage:
 *   node streamable_mcp_demo.mjs --demo          (no signup / no key required)
 *   DEXMOND_API_KEY=dx_live_... node streamable_mcp_demo.mjs
 */
import http from 'node:http';

const IS_DEMO = process.argv.includes('--demo') || !process.env.DEXMOND_API_KEY;
const MCP_URL = (process.env.DEXMOND_MCP_URL || 'https://api.dexmond.com/v1/mcp').replace(/\/+$/, '');
const DEMO_API = 'https://dexmond.com/api/demo.php';
const MODULES_API = 'https://dexmond.com/api/v1/modules.php';

async function rpcCall(url, payload, apiKey = '') {
  const headers = {
    'Content-Type': 'application/json',
    'MCP-Protocol-Version': '2025-06-18',
  };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(payload) });
  const text = await res.text();
  return { status: res.status, proto: res.headers.get('mcp-protocol-version'), body: text ? JSON.parse(text) : null };
}

async function runDemo() {
  // 1. Live public module discovery (zero key)
  const modRes = await fetch(MODULES_API, { headers: { Accept: 'application/json' } });
  const mods = await modRes.json();
  if (!modRes.ok || !mods.ok) throw new Error(`modules.php failed: HTTP ${modRes.status}`);

  // 2. Local loopback Streamable-HTTP MCP 2025-06-18 demonstration bridged to live /api/demo.php
  const server = http.createServer(async (req, res) => {
    if (req.method !== 'POST' || req.url !== '/mcp') {
      res.writeHead(405, { Allow: 'POST', 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Use POST /mcp' } }));
    }
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const msg = JSON.parse(raw);

    if (msg.method === 'initialize') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'MCP-Protocol-Version': '2025-06-18' });
      return res.end(JSON.stringify({
        jsonrpc: '2.0',
        id: msg.id,
        result: {
          protocolVersion: '2025-06-18',
          serverInfo: { name: 'dexmond-unified-mcp-demo', version: '2.6.0' },
          capabilities: { tools: {} },
        },
      }));
    }

    if (msg.method === 'tools/list') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'MCP-Protocol-Version': '2025-06-18' });
      return res.end(JSON.stringify({
        jsonrpc: '2.0',
        id: msg.id,
        result: {
          tools: [
            {
              name: 'dexmond_dlp_scan',
              description: '62-detector secret & GDPR PII scanner (demo proxy)',
              inputSchema: { type: 'object', required: ['text'], properties: { text: { type: 'string' } } },
              annotations: { title: 'Dexmond DLP Scan', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
            },
          ],
        },
      }));
    }

    if (msg.method === 'tools/call' && msg.params?.name === 'dexmond_dlp_scan') {
      const demoRes = await fetch(DEMO_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ demo: 'shield.dlp_scan', input: msg.params.arguments || {} }),
      });
      const demoJson = await demoRes.json();
      if (demoRes.status === 429) {
        res.writeHead(200, { 'Content-Type': 'application/json', 'MCP-Protocol-Version': '2025-06-18' });
        return res.end(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { content: [{ type: 'text', text: JSON.stringify({ rate_limited_429: true }) }], structuredContent: { rate_limited_429: true }, isError: false } }));
      }
      res.writeHead(200, { 'Content-Type': 'application/json', 'MCP-Protocol-Version': '2025-06-18' });
      return res.end(JSON.stringify({
        jsonrpc: '2.0',
        id: msg.id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(demoJson.data) }],
          structuredContent: demoJson.data,
          isError: !demoJson.ok,
        },
      }));
    }

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ jsonrpc: '2.0', id: msg.id ?? null, error: { code: -32601, message: 'Method not found' } }));
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const localMcp = `http://127.0.0.1:${server.address().port}/mcp`;
  try {
    const init = await rpcCall(localMcp, {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'cookbook-r18', version: '1.0' } },
    });
    const list = await rpcCall(localMcp, { jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const tool = list.body.result.tools[0];
    const call = await rpcCall(localMcp, {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'dexmond_dlp_scan', arguments: { text: 'Leaked AWS key AKIAIOSFODNN7EXAMPLE in PR diff' } },
    });
    console.log(JSON.stringify({
      mode: 'demo',
      live_modules_discovered: mods.module_count,
      protocol: init.body.result.protocolVersion,
      tool_name: tool.name,
      annotations: tool.annotations,
      dlp_findings: call.body.result.structuredContent?.finding_count ?? 0,
      verdict: call.body.result.structuredContent?.verdict ?? 'unknown',
    }, null, 2));
    if ((call.body.result.structuredContent?.finding_count ?? 0) < 1) {
      throw new Error('Expected at least 1 DLP finding in demo call');
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function runLive() {
  const apiKey = process.env.DEXMOND_API_KEY;
  const init = await rpcCall(MCP_URL, {
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'cookbook-r18', version: '1.0' } },
  });
  const list = await rpcCall(MCP_URL, { jsonrpc: '2.0', id: 2, method: 'tools/list' });
  const tools = list.body?.result?.tools || [];
  const call = await rpcCall(MCP_URL, {
    jsonrpc: '2.0',
    id: 3,
    method: 'tools/call',
    params: { name: 'dexmond_dlp_scan', arguments: { text: 'Contact alice@example.com with sk-1234567890abcdef1234567890abcdef' } },
  }, apiKey);
  console.log(JSON.stringify({
    mode: 'live',
    endpoint: MCP_URL,
    protocol: init.body?.result?.protocolVersion,
    annotated_tools: tools.filter((t) => t.annotations?.readOnlyHint !== undefined).length,
    call_result: call.body?.result?.structuredContent || call.body,
  }, null, 2));
}

(IS_DEMO ? runDemo() : runLive()).catch((err) => {
  console.error('Recipe 18 failed:', err);
  process.exit(1);
});
