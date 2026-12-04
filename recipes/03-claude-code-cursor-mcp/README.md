# 03 — Claude Code, Claude Desktop, Cursor & Windsurf MCP Setup

Give your coding agent native access to **22 Dexmond MCP tools** (Prompt Guard, DLP Redactor, SQL/RLS Auditor, EU GDPR/AI Act Screener, APK Audit, CypherNight Crypto, Sentinel Firewall Compiler, Elysium Orbital Physics, Analysis-Only Market Math).

## 1-Command Setup via CLI
```bash
npx @dexmond/sdk init --key dx_live_YOUR_KEY
npx @dexmond/sdk install-mcp
```

## Manual Config (`claude_desktop_config.json` or `.cursor/mcp.json`)
Copy [`mcp.json`](./mcp.json) and replace `dx_live_YOUR_KEY` with your free API key from [dexmond.com/register.php](https://dexmond.com/register.php) (includes 250 free starter credits).
