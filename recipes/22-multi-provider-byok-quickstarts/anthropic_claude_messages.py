#!/usr/bin/env python3
"""Recipe 22.2 (Python): Anthropic Claude Messages API (Sync + SSE Streaming + count_tokens).

Uses dexmond-sdk >= 3.9.0 against the live Dexmond Unified API (https://api.dexmond.com).
Strictly BYOK-only: your key travels in the X-Anthropic-Key header (zero key retention).

Required environment variables:
  DEXMOND_API_KEY    - Dexmond Unified API key (dx_live_...)
  ANTHROPIC_API_KEY  - Your BYOK Anthropic key (omitted in --dry-run)

Optional:
  DEXMOND_UNIFIED_URL - Override API base URL (default: https://api.dexmond.com)
  ANTHROPIC_MODEL     - Override model (default: claude-sonnet-5-5; fast alt: claude-haiku-4-5-20251001)
  --dry-run           - Estimate credits without calling Anthropic upstream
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
    model = os.environ.get("ANTHROPIC_MODEL", "claude-sonnet-5-5").strip() or "claude-sonnet-5-5"

    dexmond_key = require_env("DEXMOND_API_KEY")
    anthropic_key = os.environ.get("ANTHROPIC_API_KEY", "").strip() if dry_run else require_env("ANTHROPIC_API_KEY")

    client = DexmondUnifiedClient(api_key=dexmond_key, base_url=base_url)

    messages = [
        {
            "role": "user",
            "content": (
                "Summarize GDPR Article 49 explicit consent in two bullet points "
                "for customer alice@acme.eu (IBAN IE29AIBK93115212345678)."
            ),
        }
    ]

    # 1. Pre-flight token count (I-28: POST /v1/anthropic/messages/count_tokens)
    token_count = client.anthropic_count_tokens(
        {
            "model": model,
            "transfer_consent": ["anthropic"],
            "system": "You are a concise EU compliance engineering assistant.",
            "messages": messages,
        },
        anthropic_key=anthropic_key or None,
        dry_run=dry_run,
    )
    out_count = token_count.get("output") or {}
    print("=== 1. Anthropic count_tokens (I-28) ===")
    print(
        json.dumps(
            {
                "dry_run": bool(token_count.get("dry_run")),
                "model": out_count.get("model", model),
                "input_tokens": out_count.get("input_tokens"),
                "credits_charged": token_count.get("credits_charged", token_count.get("credits_required")),
            },
            indent=2,
        )
    )

    # 2. Synchronous Claude Messages call (I-27: POST /v1/anthropic/messages) with EU DLP redaction + restoration
    sync_res = client.anthropic_messages(
        {
            "model": model,
            "transfer_consent": ["anthropic"],
            "max_tokens": 256,
            "system": "You are a concise EU compliance engineering assistant.",
            "messages": messages,
            "dlp_mode": "redact",
            "restore_pii": True,
        },
        anthropic_key=anthropic_key or None,
        sign_receipt=True,
        dry_run=dry_run,
    )
    out_sync = sync_res.get("output") or {}
    print("\n=== 2. Anthropic Messages Sync (I-27) ===")
    print(
        json.dumps(
            {
                "dry_run": bool(sync_res.get("dry_run")),
                "model": out_sync.get("model", model),
                "output_text": out_sync.get("output_text"),
                "usage": out_sync.get("usage"),
                "dlp_redactions": ((out_sync.get("privacy") or {}).get("dlp") or {}).get("total_redactions"),
                "receipt_signed": bool(sync_res.get("proof_receipt")),
            },
            indent=2,
        )
    )

    if dry_run:
        print("\n[dry-run] Skipping live Anthropic SSE streaming call.")
        return

    # 3. Streaming Claude Messages SSE (fast model example: claude-haiku-4-5-20251001)
    stream_model = os.environ.get("ANTHROPIC_STREAM_MODEL", "claude-haiku-4-5-20251001").strip()
    print(f"\n=== 3. Anthropic Messages SSE Stream ({stream_model}) ===")
    for event in client.anthropic_messages_stream(
        {
            "model": stream_model,
            "transfer_consent": ["anthropic"],
            "max_tokens": 180,
            "messages": [
                {
                    "role": "user",
                    "content": "List 3 zero-retention security best practices for BYOK LLM gateways in one line each.",
                }
            ],
            "dlp_mode": "redact",
            "restore_pii": True,
        },
        anthropic_key=anthropic_key,
    ):
        delta = event.get("delta") if isinstance(event.get("delta"), dict) else {}
        if event.get("type") == "content_block_delta" and delta.get("type") == "text_delta":
            text = delta.get("text")
            if isinstance(text, str):
                print(text, end="", flush=True)
    print()


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"Anthropic Claude quickstart failed: {exc}", file=sys.stderr)
        sys.exit(1)
