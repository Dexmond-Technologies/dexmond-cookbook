# Recipe 16 — Local Loopback Edge Bridges (Sentinel 2.0 & Android ProLab) + PowerShell / Bash / Python

Connect **Claude**, **Gemini**, **OpenAI**, or any MCP client to your self-hosted **Sentinel 2.0 Edge Agent Bridge v1.1** (`127.0.0.1:18766`) and **Android ProLab Local Agent Bridge v1.1** (`127.0.0.1:18765`) via `@dexmond/mcp-server@2.4.0` (28 native tools) with strict SSRF protection and two-key fail-closed mutation gating.

## Architecture & Security Invariants

1. **Loopback-only transport:** Both bridges bind strictly to `127.0.0.1`, and `@dexmond/mcp-server@2.4.0` refuses any non-loopback `PROLAB_BRIDGE_URL` or `SENTINEL_BRIDGE_URL` with `SSRF_BLOCKED`.
2. **Timing-safe Bearer auth:** Every non-health endpoint requires `Authorization: Bearer <TOKEN>`.
3. **Two-key fail-closed mutation gate:** State-mutating operations (`prolab.device.reboot`, `prolab.device.tcpip`, `/v1/enforce/dynamic_rule`, `/v1/enforce/throttle`, `/v1/enforce/ips_rule`) return **HTTP 403** unless **both**:
   - the bridge was explicitly started with mutations enabled (`PROLAB_ALLOW_MUTATIONS=true` / `SENTINEL_ALLOW_ENFORCE=true`), **and**
   - the caller passes out-of-band `X-Dexmond-Confirm-Action: true` after explicit human authorization (and on `POST /mcp`, also binds each call with single-use `X-Dexmond-Confirm-Call: <jsonrpc_id>:<tool_name>` — standing connection headers and JSON tool-argument flags are rejected on unified provider mutations).
4. **Restricted `0600` JSONL audit trail:** Every authorized and denied action is logged locally.

## Run Zero-Dependency Self-Contained Demo

```bash
node recipes/16-loopback-edge-bridges-and-powershell/bridge_workflow_demo.mjs --demo
```

## MCP Configuration (`@dexmond/mcp-server@2.4.0`)

```json
{
  "mcpServers": {
    "dexmond": {
      "command": "npx",
      "args": ["-y", "@dexmond/mcp-server@2.4.0"],
      "env": {
        "DEXMOND_API_KEY": "dx_live_YOUR_KEY",
        "PROLAB_BRIDGE_URL": "http://127.0.0.1:18765",
        "PROLAB_BRIDGE_TOKEN": "YOUR_64_HEX_PROLAB_TOKEN",
        "SENTINEL_BRIDGE_URL": "http://127.0.0.1:18766",
        "SENTINEL_BRIDGE_TOKEN": "YOUR_64_HEX_SENTINEL_TOKEN"
      }
    }
  }
}
```

## Linux / macOS Bash Quickstart

```bash
# 1. Inspect local Android ProLab bridge (read_only)
curl -s -X POST http://127.0.0.1:18765/v1/execute \
  -H "Authorization: Bearer $PROLAB_BRIDGE_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"operation":"prolab.devices.list"}' | jq .

# 2. Evaluate network flow on Sentinel 2.0 Edge Bridge (read_only)
curl -s -X POST http://127.0.0.1:18766/v1/evaluate_flow \
  -H "Authorization: Bearer $SENTINEL_BRIDGE_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"source_ip":"203.0.113.42","features":{"bytes_sec":540000,"packets_sec":9500,"avg_packet_size":56.8,"syn_fin_ratio":0.98,"protocol":"TCP"}}' | jq .

# 3. Apply confirmed dynamic rule (state_mutating — requires explicit human confirmation)
curl -s -X POST http://127.0.0.1:18766/v1/enforce/dynamic_rule \
  -H "Authorization: Bearer $SENTINEL_BRIDGE_TOKEN" \
  -H "X-Dexmond-Confirm-Action: true" \
  -H "Content-Type: application/json" \
  -d '{"source_ip":"203.0.113.42","action":"drop","ttl":300}' | jq .
```

## Windows PowerShell Quickstart

Run [`bridge_quickstart.ps1`](./bridge_quickstart.ps1):

```powershell
pwsh ./recipes/16-loopback-edge-bridges-and-powershell/bridge_quickstart.ps1
```
