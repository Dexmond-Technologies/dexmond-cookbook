# Recipe 22 — Multi-Provider BYOK Quickstarts (OpenAI, Claude, Gemini, SpaceXSI Grok & Streamable-HTTP MCP)

Runnable Node.js (`@dexmond/sdk >= 3.9.0`) and Python (`dexmond-sdk >= 3.9.0`) quickstart recipes for the live **4-Provider Dexmond Unified API** (`https://api.dexmond.com`) with **EU Shield PII Redaction + SSE Streaming** and **44-Tool Streamable-HTTP MCP (`POST /mcp`)**.

> **Network transit & privacy note:** Dexmond's `api.dexmond.com` serverless backend executes DLP/PII redaction and policy enforcement in **AWS `eu-north-1` (Stockholm)**, fronted by Cloudflare's global Anycast edge. All provider integrations are **BYOK** with zero server-side key retention: provider keys travel strictly in HTTP headers (`X-OpenAI-Key`, `X-Anthropic-Key`, `X-Gemini-Key` -> upstream `x-goog-api-key` header only, `X-XAI-Key`) and never in URLs or request bodies. Explicit GDPR Art. 49 `transfer_consent` is required per provider (`['openai']`, `['anthropic']`, `['gemini']`, `['grok']`).

## Install Official SDKs (`v3.9.0+`)

```bash
# Node.js (ESM, Node 18+)
npm install @dexmond/sdk@^3.9.0

# Python (3.9+, zero third-party runtime dependencies)
pip install "dexmond-sdk>=3.9.0"
```

## Included Quickstart Recipes

| # | Script (JS / Python) | Provider / Surface | Live SDK Methods & Models |
|---|---|---|---|
| 1 | `openai_responses_and_shield.mjs` / `.py` | **OpenAI + EU Shield** | `openaiResponses`, `shieldResponses`, `shieldResponsesStream`, `openaiEmbeddings`, `openaiModerations` (`gpt-6-luna`, `text-embedding-3-small`, `omni-moderation-latest`, `transfer_consent: ['openai']`) |
| 2 | `anthropic_claude_messages.mjs` / `.py` | **Anthropic Claude (BYOK)** | `anthropicCountTokens` (`I-28`), `anthropicMessages`, `anthropicMessagesStream` (`I-27`, `claude-sonnet-5-5` & `claude-haiku-4-5-20251001`, `transfer_consent: ['anthropic']`) |
| 3 | `google_gemini_generate_and_embed.mjs` / `.py` | **Google Gemini (Header-Only BYOK)** | `geminiGenerate`, `geminiGenerateStream` (`I-29`, `gemini-3.5-flash-lite` / `gemini-3.8-flash`), `geminiEmbeddings` (`I-30`, `gemini-embedding-001`, `transfer_consent: ['gemini']`) |
| 4 | `spacexsi_grok_connectors.mjs` / `.py` | **SpaceXSI Grok (BYOK `I-11..I-20`)** | `spacexsiText` (`I-11`, `grok-4.7` + web search, `store: false`), `spacexsiXSearch` (`I-12`, live X search, `transfer_consent: ['grok']`) |
| 5 | `mcp_streamable_http_quickstart.mjs` / `.py` | **Streamable-HTTP MCP (`POST /mcp`)** | `mcpInitialize`, `mcpListTools` (zero-auth discovery of all 44 annotated tools), `mcpCallTool` (`dexmond_discover_modules` free + authenticated `dexmond_dlp_scan`) |

## Quickstart Commands

### 1. Zero-Auth 44-Tool Streamable-HTTP MCP Discovery (No API Key Needed)

```bash
node recipes/22-multi-provider-byok-quickstarts/mcp_streamable_http_quickstart.mjs
python3 recipes/22-multi-provider-byok-quickstarts/mcp_streamable_http_quickstart.py

# Include an authenticated metered DLP scan via MCP (header-only auth):
export DEXMOND_API_KEY="<your-dexmond-api-key>"
node recipes/22-multi-provider-byok-quickstarts/mcp_streamable_http_quickstart.mjs --require-auth
python3 recipes/22-multi-provider-byok-quickstarts/mcp_streamable_http_quickstart.py --require-auth
```

### 2. OpenAI Responses + EU Shield PII Streaming (`gpt-6-luna`)

```bash
export DEXMOND_API_KEY="<your-dexmond-api-key>"
export OPENAI_API_KEY="<your-openai-api-key>"

node recipes/22-multi-provider-byok-quickstarts/openai_responses_and_shield.mjs
python3 recipes/22-multi-provider-byok-quickstarts/openai_responses_and_shield.py
```

### 3. Anthropic Claude Messages Sync + SSE + `count_tokens`

```bash
export DEXMOND_API_KEY="<your-dexmond-api-key>"
export ANTHROPIC_API_KEY="<your-anthropic-api-key>"

node recipes/22-multi-provider-byok-quickstarts/anthropic_claude_messages.mjs
python3 recipes/22-multi-provider-byok-quickstarts/anthropic_claude_messages.py
```

### 4. Google Gemini Generate + SSE + `gemini-embedding-001` (Header-Only BYOK)

```bash
export DEXMOND_API_KEY="<your-dexmond-api-key>"
export GEMINI_API_KEY="<your-gemini-api-key>"

node recipes/22-multi-provider-byok-quickstarts/google_gemini_generate_and_embed.mjs
python3 recipes/22-multi-provider-byok-quickstarts/google_gemini_generate_and_embed.py
```

### 5. SpaceXSI Grok Connectors (`I-11` Text & `I-12` Live X Search)

```bash
export DEXMOND_API_KEY="<your-dexmond-api-key>"
export XAI_API_KEY="<your-xai-api-key>"

node recipes/22-multi-provider-byok-quickstarts/spacexsi_grok_connectors.mjs
python3 recipes/22-multi-provider-byok-quickstarts/spacexsi_grok_connectors.py
```

### Dry-Run Credit Estimation (`--dry-run`)

All four provider scripts support `--dry-run` with only `DEXMOND_API_KEY` set so you can verify payload shapes and credit requirements without sending an upstream provider key or incurring upstream token costs:

```bash
export DEXMOND_API_KEY="<your-dexmond-api-key>"
node recipes/22-multi-provider-byok-quickstarts/openai_responses_and_shield.mjs --dry-run
python3 recipes/22-multi-provider-byok-quickstarts/anthropic_claude_messages.py --dry-run
node recipes/22-multi-provider-byok-quickstarts/google_gemini_generate_and_embed.mjs --dry-run
python3 recipes/22-multi-provider-byok-quickstarts/spacexsi_grok_connectors.py --dry-run
```
