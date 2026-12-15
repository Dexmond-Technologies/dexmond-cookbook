#!/usr/bin/env python3
"""Recipe 22.4 (Python): SpaceXSI Grok BYOK Connectors — I-11 (Text & Tools) & I-12 (Live X Search).

Uses dexmond-sdk >= 3.9.0 against the live Dexmond Unified API (https://api.dexmond.com).
Strictly BYOK-only: your key travels in the X-XAI-Key header; store is always false server-side.

Required environment variables:
  DEXMOND_API_KEY   - Dexmond Unified API key (dx_live_...)
  XAI_API_KEY       - Your BYOK SpaceXSI / xAI key (omitted in --dry-run)

Optional:
  DEXMOND_UNIFIED_URL - Override API base URL (default: https://api.dexmond.com)
  XAI_MODEL           - Override model (default: grok-4.7)
  --dry-run           - Estimate credits without calling SpaceXSI upstream
"""
from __future__ import annotations

import json
import os
import sys

from dexmond import DexmondUnifiedClient


def require_env(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        print(f"Error: {name} environment variable is required. Export {name} and re-run.", file=sys.stderr)
        sys.exit(1)
    return value


def main() -> None:
    dry_run = "--dry-run" in sys.argv
    base_url = os.environ.get("DEXMOND_UNIFIED_URL", "https://api.dexmond.com").rstrip("/")
    model = os.environ.get("XAI_MODEL", "grok-4.7").strip() or "grok-4.7"

    dexmond_key = require_env("DEXMOND_API_KEY")
    xai_key = os.environ.get("XAI_API_KEY", "").strip() if dry_run else require_env("XAI_API_KEY")

    client = DexmondUnifiedClient(api_key=dexmond_key, base_url=base_url)

    # 1. SpaceXSI I-11 (spacexsi-text): Text & Web Search Responses (grok-4.7, store: false)
    text_res = client.spacexsi_text(
        {
            "model": model,
            "transfer_consent": ["grok"],
            "system": "You are a concise engineering analyst. Reply in 2 sentences.",
            "prompt": "What are the key benefits of stateless Streamable-HTTP MCP for enterprise AI agents?",
            "web_search": True,
        },
        xai_key=xai_key or None,
        sign_receipt=True,
        dry_run=dry_run,
    )
    out_text = text_res.get("output") or {}
    print("=== 1. SpaceXSI I-11 Text & Tools (grok-4.7) ===")
    print(
        json.dumps(
            {
                "dry_run": bool(text_res.get("dry_run")),
                "service_id": text_res.get("service_id", "I-11"),
                "credits_charged": text_res.get("credits_charged", text_res.get("credits_required")),
                "output_text": out_text.get("text") or out_text.get("output_text"),
                "receipt_signed": bool(text_res.get("proof_receipt")),
            },
            indent=2,
        )
    )

    # 2. SpaceXSI I-12 (spacexsi-x-search): Live X Search
    x_search_res = client.spacexsi_x_search(
        {
            "model": model,
            "transfer_consent": ["grok"],
            "prompt": (
                "Summarize recent developer discussions on X about Model Context Protocol (MCP) "
                "security and tool pinning."
            ),
            "x_search": True,
        },
        xai_key=xai_key or None,
        sign_receipt=True,
        dry_run=dry_run,
    )
    out_search = x_search_res.get("output") or {}
    print("\n=== 2. SpaceXSI I-12 Live X Search ===")
    print(
        json.dumps(
            {
                "dry_run": bool(x_search_res.get("dry_run")),
                "service_id": x_search_res.get("service_id", "I-12"),
                "credits_charged": x_search_res.get("credits_charged", x_search_res.get("credits_required")),
                "output_text": out_search.get("text") or out_search.get("output_text"),
                "citations": out_search.get("citations"),
                "receipt_signed": bool(x_search_res.get("proof_receipt")),
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"SpaceXSI Grok quickstart failed: {exc}", file=sys.stderr)
        sys.exit(1)
