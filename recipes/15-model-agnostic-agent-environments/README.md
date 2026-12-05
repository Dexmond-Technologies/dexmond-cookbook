# Recipe 15 — Model-Agnostic AI Agent Environments (Claude, Gemini, OpenAI → Sentinel & Android ProLab)

Demonstrates Dexmond's core architecture:

> **Google Gemini, Anthropic Claude, OpenAI GPT, and local models provide intelligence. Dexmond provides the specialized operational environments (`Sentinel`, `Android ProLab`, `Shield DLP`, `MIE`, `SQL-Alpha`, `ATLAS`, `AUTODRONE`) accessible through a unified, metered API.**

## What This Recipe Does

1. **Discovers live specialized environments** via `GET https://dexmond.com/api/v1/modules.php` (or `GET /v1/modules` + `GET /v1/tools?format=openai|claude|gemini|mcp` on `dexmond-unified-api` v1.4).
2. **Converts discovered operations into native tool declarations** for **Anthropic Claude** (`input_schema`), **Google Gemini** (`functionDeclarations`), and **OpenAI GPT** (`type: "function"`).
3. **Separates `read_only` vs `state_mutating` access classes**, verifying that mutating actions fail closed without explicit `X-Dexmond-Confirm-Action: true`.
4. **Runs a live read-only Sentinel firewall policy compilation** (`--demo` works immediately with zero API key!).

## Quick Run (No API Key Required)

```bash
node recipes/15-model-agnostic-agent-environments/agent_env_demo.mjs --demo
python3 recipes/15-model-agnostic-agent-environments/agent_env_demo.py --demo
```

## Production Run (Against Your Unified Gateway or `dexmond.com`)

```bash
export DEXMOND_API_KEY="dx_live_YOUR_KEY"
node recipes/15-model-agnostic-agent-environments/agent_env_demo.mjs
```
