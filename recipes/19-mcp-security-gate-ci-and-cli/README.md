# Recipe 19: Full-Stack MCP Security Gate (`shield.mcp_audit` API, CLI & SARIF GitHub Action)

Audit third-party Model Context Protocol (MCP) servers **before** connecting them to Claude Code, Cursor, or production agents — catching hidden `<IMPORTANT>` tool-poisoning directives, BiDi Unicode smuggling, API-key-in-arguments leaks, missing/contradictory MCP `2025-06-18` annotations, and unconstrained shell/SQL/SSRF sinks.

## Run Immediately (Zero Signup)

```bash
node recipes/19-mcp-security-gate-ci-and-cli/mcp_security_gate_demo.mjs --demo
```

## Run via Official CLI (`@dexmond/sdk@3.6.2` / `dexmond-sdk==3.6.2`)

```bash
npx @dexmond/sdk@3.6.2 mcp-audit ./mcp-tools.json
dexmond-py --demo mcp-audit --file ./mcp-tools.json
npx @dexmond/sdk@3.6.2 mcp-check https://api.dexmond.com/v1/mcp
```

## Automate in GitHub Actions (SARIF 2.1.0 Code Scanning)

```yaml
- uses: Dexmond-Technologies/dexmond-gate-action@v1.2.0
  with:
    api_key: ${{ secrets.DEXMOND_API_KEY }}
    enable_mcp_audit: "true"
    sarif_output: dexmond-gate.sarif
```
