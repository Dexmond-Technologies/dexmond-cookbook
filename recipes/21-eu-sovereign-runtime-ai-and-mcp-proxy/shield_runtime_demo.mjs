#!/usr/bin/env node
/**
 * Recipe 21: EU Sovereign Runtime AI & MCP Security Proxy (Zero External Dependencies)
 * - --demo: runs live zero-signup PII redaction + Prompt Guard preview via dexmond.com/api/demo.php
 * - default: streams POST /v1/shield/chat/completions (SSE) with EU PII redaction & LLM01 pre-gate
 *            and optionally proxies an upstream Streamable HTTP MCP server via POST /v1/shield/mcp
 */
import { callDexmond, validateHttpsUrl } from '../../shared/dexmond.mjs';

const demo = process.argv.includes('--demo');
const apiBase = validateHttpsUrl(process.env.DEXMOND_UNIFIED_URL || 'https://api.dexmond.com');
const samplePrompt =
  process.argv.find((a) => a.startsWith('--prompt='))?.slice(9) ||
  'Summarize EU invoice status for customer alice@acme.eu with IBAN IE29AIBK93115212345678.';

async function runDemoPreview() {
  const [dlp, guard] = await Promise.all([
    callDexmond('shield', 'dlp_scan', { text: samplePrompt, redact: true }, { demo: true }),
    callDexmond('shield', 'prompt_guard', { text: samplePrompt }, { demo: true }),
  ]);
  console.log(JSON.stringify({
    mode: 'demo_preview',
    eu_residency: 'eu-north-1',
    prompt_guard_verdict: guard.data?.verdict || 'safe',
    pii_redacted_count: dlp.data?.finding_count ?? 0,
    outbound_to_llm_preview: dlp.data?.redacted_text || samplePrompt,
    next_step: 'Set DEXMOND_API_KEY + OPENAI_API_KEY and re-run without --demo to stream via /v1/shield/chat/completions.',
  }, null, 2));
}

async function runLiveShieldStream() {
  const dexKey = process.env.DEXMOND_API_KEY || '';
  const providerKey = process.env.OPENAI_API_KEY || process.env.ANTHROPIC_API_KEY || '';
  const model = process.env.DEXMOND_SHIELD_MODEL || 'gpt-4o-mini';
  if (!dexKey || !providerKey) {
    console.error('Set DEXMOND_API_KEY and OPENAI_API_KEY (or pass --demo for a zero-signup preview).');
    process.exit(1);
  }

  const res = await fetch(`${apiBase}/v1/shield/chat/completions`, {
    method: 'POST',
    redirect: 'error',
    headers: {
      Authorization: `Bearer ${dexKey}`,
      'X-Provider-Key': providerKey,
      'Content-Type': 'application/json',
      'User-Agent': 'dexmond-cookbook/1.0',
    },
    body: JSON.stringify({
      model,
      stream: true,
      block_prompt_injection: true,
      sign_receipt: true,
      messages: [{ role: 'user', content: samplePrompt }],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    console.error(`Shield Proxy HTTP ${res.status}: ${errText}`);
    process.exit(1);
  }

  console.error(JSON.stringify({
    eu_residency: res.headers.get('x-dexmond-eu-residency'),
    pii_redacted_count: res.headers.get('x-dexmond-pii-redacted-count'),
    proxy_latency_ms: res.headers.get('x-dexmond-latency-ms'),
    receipt_id: res.headers.get('x-dexmond-receipt-id'),
  }));

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop() || '';
    for (const line of lines) {
      if (!line.startsWith('data: ')) continue;
      const payload = line.slice(6).trim();
      if (payload === '[DONE]') continue;
      try {
        const chunk = JSON.parse(payload);
        const delta = chunk?.choices?.[0]?.delta?.content;
        if (delta) process.stdout.write(delta);
      } catch {
        // ignore non-JSON keepalive comments
      }
    }
  }
  process.stdout.write('\n');
}

if (demo) await runDemoPreview();
else await runLiveShieldStream();
