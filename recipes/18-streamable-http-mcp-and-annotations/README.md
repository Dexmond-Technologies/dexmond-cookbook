# Recipe 18: Zero-Install Streamable-HTTP MCP (`POST /mcp`) & Annotated Tools (`@dexmond/mcp-server@2.6.0`)

Connect **Claude Code**, **Cursor**, **Windsurf**, **OpenAI Agents**, **Gemini**, or custom remote agents to Dexmond using either:
1. **Local stdio MCP (`@dexmond/mcp-server@2.6.0`)** — 33 annotated tools (`title`, `readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`), 4 slash prompts, 3 resources, MCP `2025-06-18` / `2025-03-26` / `2024-11-05`.
2. **Stateless Streamable-HTTP MCP (`POST /mcp`)** — zero local install for cloud/remote agents; credentials travel strictly in `Authorization: Bearer <key>` / `X-API-Key` HTTP headers (never in tool arguments).

## Run Immediately (Zero Signup)

```bash
node recipes/18-streamable-http-mcp-and-annotations/streamable_mcp_demo.mjs --demo
```

## Run Against a Live Streamable-HTTP MCP Server

```bash
export DEXMOND_API_KEY="dx_live_YOUR_KEY"
export DEXMOND_MCP_URL="https://api.dexmond.com/v1/mcp"   # or http://127.0.0.1:8787/v1/mcp locally
node recipes/18-streamable-http-mcp-and-annotations/streamable_mcp_demo.mjs
```

## Inspect All 33 Annotated Tools Interactively (MCP Inspector)

```bash
npx @modelcontextprotocol/inspector npx -y @dexmond/mcp-server@2.6.0
```
