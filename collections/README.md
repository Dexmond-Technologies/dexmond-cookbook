# Dexmond Unified API Collections (Postman, Insomnia & Bruno)

Ready-to-import API collections covering **all 43 live Dexmond Unified API services** and **all 66 OpenAPI 3.1 paths (77 HTTP operations)** at `https://api.dexmond.com`.

| Client | Artifact | Coverage | Format |
|---|---|---|---|
| **Postman** | [`dexmond-unified-api.postman_collection.json`](dexmond-unified-api.postman_collection.json) | All 66 OpenAPI paths (77 ops) + all 43 `/v1/execute` services + 10 SpaceXSI Grok BYOK connectors + MCP | Postman Collection v2.1.0 |
| **Insomnia** | [`dexmond-unified-api.insomnia.json`](dexmond-unified-api.insomnia.json) | All 66 OpenAPI paths (77 ops) + all 43 `/v1/execute` services + Production environment | Insomnia v4 Export |
| **Bruno** | [`bruno/`](bruno/) | 89 native `.bru` requests across all 66 OpenAPI paths (77 ops) + all 4 native BYOK AI providers + MCP + `Production` secret env | Bruno v1 (Git-friendly) |

---

## 1-Click Import Instructions

### Postman (v2.1)
1. Open **Postman** and click **Import** (top-left).
2. Drag and drop `collections/dexmond-unified-api.postman_collection.json` (or import via raw GitHub URL).
3. Open the collection's **Variables** tab and populate `DEXMOND_API_KEY` (plus any BYOK provider keys you plan to call) in the **Current Value** column — never commit secrets.
4. Start with **01 - Discovery & Health → GET /v1/health** or **07 - Streamable-HTTP MCP → POST /mcp** (both work with zero API key!).

### Insomnia (v4)
1. Open **Insomnia** → **Import** → **From File**.
2. Select `collections/dexmond-unified-api.insomnia.json`.
3. Click the **Environment** selector (top-left), choose **Base Environment** / **Production (api.dexmond.com)**, and enter your local keys.
4. Send **GET /v1/health** or **POST /mcp** to verify connectivity immediately.

### Bruno (Git-Native, Local-First)
1. Open **Bruno** → **Open Collection**.
2. Select the `collections/bruno` directory directly.
3. Select the **Production** environment (top-right) and fill in the `vars:secret` fields (`DEXMOND_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `XAI_API_KEY`) — Bruno keeps secret values strictly out of Git.

---

## Folder Organization

1. **01 - Discovery & Health** — `/v1/health`, `/v1/catalog`, `/v1/modules`, `/v1/tools`, `/v1/openapi.json`, `/v1/models`, `/v1/chat/completions`
2. **02 - OpenAI BYOK (I-21..I-26)** — Responses, Conversations, Images, Audio (STT/TTS/Translation), Realtime ephemeral sessions, Embeddings, Moderations, Files, Vector Stores, Batches, Fine-Tuning, Evals, Containers
3. **03 - Anthropic Claude BYOK (I-27..I-28)** — Capabilities, Models, Health, `/v1/anthropic/messages`, `/v1/anthropic/messages/count_tokens`
4. **04 - Google Gemini BYOK (I-29..I-30)** — Capabilities, Models, Health, `/v1/gemini/generate`, `/v1/gemini/embeddings`
5. **05 - SpaceXSI Grok BYOK (I-11..I-20)** — Dedicated `/v1/execute` templates for all 10 Grok connectors (`I-11` Text & Tools through `I-20` Collections Search)
6. **06 - EU Sovereign Shield** — `/v1/shield/chat/completions`, `/v1/shield/responses`, `/v1/shield/mcp`, `/v1/proxy/chat/completions`
7. **07 - Streamable-HTTP MCP** — `POST /mcp` (`initialize`, `tools/list`, `tools/call`), signed `/v1/mcp/scorecard`, and `/v1/mcp/badge.svg`
8. **08 - Unified Execute & Jobs** — `/v1/execute` (plus a subfolder with ready-to-run templates for **all 43 services**), `/v1/execute/pipeline`, `/v1/jobs`, `/v1/webhooks`, and HTTP 402 `/v1/x402/*`
9. **09 - Billing & Proof Keys** — Hybrid Ed25519 + NIST FIPS-204 ML-DSA-65 proof public key & verification, plans, unit economics, usage, analytics, and scoped child key management

---

## Environment Variables & BYOK Header Reference

| Variable | Header Sent | Used By | Notes |
|---|---|---|---|
| `{{BASE_URL}}` | *(Request URL)* | All requests | Defaults to `https://api.dexmond.com` |
| `{{DEXMOND_API_KEY}}` | `X-Dexmond-Key` (or `Authorization: Bearer`) | Authenticated endpoints | Public discovery (`/v1/health`, `/v1/catalog`, `/v1/modules`, `/v1/tools`, `POST /mcp` discovery) needs no key |
| `{{OPENAI_API_KEY}}` | `X-OpenAI-Key` / `X-Provider-Key` / `X-Upstream-Api-Key` | OpenAI `I-21..I-26`, EU Shield | BYOK-only; zero server-side key retention |
| `{{ANTHROPIC_API_KEY}}` | `X-Anthropic-Key` | Anthropic Claude `I-27..I-28` | BYOK-only; requires `transfer_consent: ["anthropic"]` |
| `{{GEMINI_API_KEY}}` | `X-Gemini-Key` | Google Gemini `I-29..I-30` | Forwarded upstream strictly via `x-goog-api-key` header (never URL query param); requires `transfer_consent: ["gemini"]` |
| `{{XAI_API_KEY}}` | `X-XAI-Key` | SpaceXSI Grok `I-11..I-20` | BYOK-only; `store: false` enforced; requires `transfer_consent: ["grok"]` |

### Safety & Governance Defaults
- **Zero hardcoded secrets:** Every collection uses template placeholders only.
- **Dry-run by default on service examples:** `/v1/execute` templates include `"dry_run": true` so you can inspect schemas and credit estimates before spending credits.
- **Explicit human confirmation for destructive/high-cost calls:** Operations gated by `X-Dexmond-Confirm-Action` (deleting stored OpenAI responses, creating 24h batches, or starting fine-tuning jobs) ship with that header **disabled by default** — never configure it as a standing approval header; enable it only per individual human-reviewed request.

---

## Regenerating & Verifying Locally

Both scripts use **pure Node.js stdlib** (zero `npm install` required):

```bash
# Regenerate all three collections from live https://api.dexmond.com/v1/openapi.json + /v1/catalog
node scripts/generate_collections.mjs

# Validate JSON/Bruno syntax, 100% OpenAPI path coverage, zero secrets & safety defaults
node scripts/verify_collections.mjs
```
