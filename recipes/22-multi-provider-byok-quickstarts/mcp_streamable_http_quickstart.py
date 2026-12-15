#!/usr/bin/env python3
"""Recipe 22.5 (Python): Streamable-HTTP MCP Quickstart (Zero-Auth 44-Tool Discovery + Authenticated Call).

Uses dexmond-sdk >= 3.9.0 against the live Streamable-HTTP MCP server at https://api.dexmond.com/mcp
(MCP 2025-06-18). Credentials travel strictly in HTTP headers (Authorization: Bearer), never in tool args.

Environment variables:
  DEXMOND_API_KEY     - Optional for discovery; required for authenticated metered tool call (or with --require-auth)
  DEXMOND_UNIFIED_URL - Override API base URL (default: https://api.dexmond.com)

Usage:
  python3 mcp_streamable_http_quickstart.py                 # Zero-auth 44-tool discovery (+ DLP call if key set)
  python3 mcp_streamable_http_quickstart.py --require-auth  # Fail fast if DEXMOND_API_KEY is unset
"""
from __future__ import annotations

import json
import os
import re
import sys

from dexmond import DexmondUnifiedClient

PROVIDER_TOOL_RE = re.compile(r"^dexmond_(openai|anthropic|gemini|spacexsi)_")


def main() -> None:
    require_auth = "--require-auth" in sys.argv
    base_url = os.environ.get("DEXMOND_UNIFIED_URL", "https://api.dexmond.com").rstrip("/")
    api_key = os.environ.get("DEXMOND_API_KEY", "").strip()

    if require_auth and not api_key:
        print("Error: DEXMOND_API_KEY environment variable is required when --require-auth is passed.", file=sys.stderr)
        sys.exit(1)

    client = DexmondUnifiedClient(api_key=api_key, base_url=base_url)

    # 1. Zero-auth Streamable-HTTP MCP initialize handshake (POST https://api.dexmond.com/mcp)
    init = client.mcp_initialize({"name": "dexmond-cookbook-r22-py", "version": "3.9.0"})

    # 2. Zero-auth discovery of all 44 annotated MCP tools
    tools = client.mcp_list_tools()
    provider_tools = [
        t["name"]
        for t in tools
        if isinstance(t, dict) and isinstance(t.get("name"), str) and PROVIDER_TOOL_RE.match(t["name"])
    ]

    # 3. Free 0-credit meta-tool call (no API key required)
    modules = client.mcp_call_tool("dexmond_discover_modules", {})
    mod_list = modules.get("modules") if isinstance(modules, dict) else None

    summary = {
        "mcp_endpoint": f"{base_url}/mcp",
        "protocol_version": init.get("protocolVersion"),
        "server_info": init.get("serverInfo"),
        "total_tools_discovered": len(tools),
        "multi_provider_tool_count": len(provider_tools),
        "multi_provider_tools": provider_tools,
        "discovered_module_count": len(mod_list) if isinstance(mod_list, list) else (
            modules.get("module_count") if isinstance(modules, dict) else None
        ),
        "authenticated_tool_call": None,
    }

    # 4. Authenticated metered MCP tool call (only when DEXMOND_API_KEY is set)
    if api_key:
        dlp_result = client.mcp_call_tool(
            "dexmond_dlp_scan",
            {
                "text": "Invoice payout for alice@acme.eu to IBAN IE29AIBK93115212345678.",
                "action": "redact",
            },
            sign_receipt=True,
        )
        out = dlp_result.get("output") if isinstance(dlp_result, dict) and isinstance(dlp_result.get("output"), dict) else dlp_result
        summary["authenticated_tool_call"] = {
            "tool": "dexmond_dlp_scan",
            "ok": dlp_result.get("ok", True) if isinstance(dlp_result, dict) else True,
            "finding_count": out.get("finding_count") if isinstance(out, dict) else None,
            "redacted_text": out.get("redacted_text") if isinstance(out, dict) else None,
            "receipt_signed": bool(dlp_result.get("proof_receipt")) if isinstance(dlp_result, dict) else False,
        }
    else:
        summary["authenticated_tool_call"] = {
            "skipped": True,
            "note": "Set DEXMOND_API_KEY and re-run to execute an authenticated dexmond_dlp_scan MCP tool call.",
        }

    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"Streamable-HTTP MCP quickstart failed: {exc}", file=sys.stderr)
        sys.exit(1)
