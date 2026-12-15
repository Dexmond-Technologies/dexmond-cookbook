# Recipe 21 — EU Sovereign Runtime AI & MCP Security Proxy (AWS `eu-north-1`)

Route OpenAI, Anthropic, Gemini, or xAI completions and third-party Streamable HTTP MCP servers through Dexmond's **zero-retention EU Sovereign Runtime Proxy** (`AWS eu-north-1`, Stockholm):

> **Network transit note:** The `api.dexmond.com` serverless backend executes PII/secret redaction in **AWS `eu-north-1` (Stockholm)**, fronted by Cloudflare's global Anycast edge (TLS termination/proxy routing may traverse non-EU edge PoPs prior to Stockholm). Redacted BYOK upstream LLM calls route to your selected provider endpoint.

- **AI Shield Streaming Proxy (`POST /v1/shield/chat/completions`):** Redacts 11 EU/enterprise PII & secret classes (IBAN, Irish PPSN Mod-23, Italian Codice Fiscale Mod-26, AWS/Stripe/GitHub tokens, emails) into ephemeral tokens before forwarding to your BYOK provider key, blocks OWASP LLM01 prompt injections (`HTTP 422` with auto-refund before upstream call), and rehydrates split `stream: true` SSE chunks on the fly (`~1.03ms` p95 measured overhead in Node 24).
- **Transparent MCP Security Gateway (`POST /v1/shield/mcp`):** SSRF-hardened reverse proxy for third-party Streamable HTTP MCP servers enforcing canonical SHA-256 `mcp-lock.json` rug-pull pinning (`HTTP 403` / JSON-RPC `-32003`), `allowed_tools`/`denied_tools`/`block_destructive` policies, bidirectional argument & tool-result DLP scrubbing, and offline-verifiable hybrid **Ed25519 + NIST FIPS 204 `ML-DSA-65`** receipts (`~1.19ms` p95 overhead).

## 5-Second Live Preview (`--demo`, No API Key Required)

```bash
node recipes/21-eu-sovereign-runtime-ai-and-mcp-proxy/shield_runtime_demo.mjs --demo
python3 recipes/21-eu-sovereign-runtime-ai-and-mcp-proxy/shield_runtime_demo.py --demo
```

## Live Production Streaming Mode (BYOK OpenAI / Anthropic / Gemini / xAI)

```bash
export DEXMOND_API_KEY="dx_live_YOUR_KEY"
export OPENAI_API_KEY="sk-YOUR_OPENAI_KEY"

node recipes/21-eu-sovereign-runtime-ai-and-mcp-proxy/shield_runtime_demo.mjs
python3 recipes/21-eu-sovereign-runtime-ai-and-mcp-proxy/shield_runtime_demo.py
```

## Official OpenAI SDK Drop-In Pattern

```js
import OpenAI from 'openai';

const client = new OpenAI({
  // Dedicated unbuffered streaming edge (or https://api.dexmond.com/v1/shield)
  baseURL: process.env.DEXMOND_SHIELD_BASE_URL || 'https://api.dexmond.com/v1/shield',
  apiKey: process.env.DEXMOND_API_KEY,
  defaultHeaders: { 'X-Provider-Key': process.env.OPENAI_API_KEY },
});
```
