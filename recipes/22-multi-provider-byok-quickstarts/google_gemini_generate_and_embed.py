#!/usr/bin/env python3
"""Recipe 22.3 (Python): Google Gemini GenerateContent (Sync + SSE Streaming) & Embeddings (Header-Only BYOK).

Uses dexmond-sdk >= 3.9.0 against the live Dexmond Unified API (https://api.dexmond.com).
Strictly BYOK-only: your key travels in X-Gemini-Key -> upstream x-goog-api-key header (NEVER URL ?key=).

Required environment variables:
  DEXMOND_API_KEY   - Dexmond Unified API key (dx_live_...)
  GEMINI_API_KEY    - Your BYOK Google Gemini API key (omitted in --dry-run)

Optional:
  DEXMOND_UNIFIED_URL - Override API base URL (default: https://api.dexmond.com)
  GEMINI_MODEL        - Override generate model (default: gemini-3.5-flash-lite; flagship: gemini-3.8-flash)
  --dry-run           - Estimate credits without calling Google upstream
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
    model = os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite").strip() or "gemini-3.5-flash-lite"

    dexmond_key = require_env("DEXMOND_API_KEY")
    gemini_key = os.environ.get("GEMINI_API_KEY", "").strip() if dry_run else require_env("GEMINI_API_KEY")

    client = DexmondUnifiedClient(api_key=dexmond_key, base_url=base_url)

    # 1. Synchronous Gemini GenerateContent (I-29: POST /v1/gemini/generate)
    sync_res = client.gemini_generate(
        {
            "model": model,
            "transfer_consent": ["gemini"],
            "system": "You are a concise EU cloud security architect.",
            "prompt": (
                "Explain in two sentences why header-only API key transport prevents key leakage "
                "in access logs for customer alice@acme.eu."
            ),
            "maxOutputTokens": 256,
            "dlp_mode": "redact",
            "restore_pii": True,
        },
        gemini_key=gemini_key or None,
        sign_receipt=True,
        dry_run=dry_run,
    )
    out_sync = sync_res.get("output") or {}
    print(f"=== 1. Gemini GenerateContent Sync ({model}, I-29) ===")
    print(
        json.dumps(
            {
                "dry_run": bool(sync_res.get("dry_run")),
                "model": out_sync.get("model", model),
                "output_text": out_sync.get("output_text"),
                "upstream_key_transport": (out_sync.get("privacy") or {}).get(
                    "upstream_key_transport", "x-goog-api-key_header_only"
                ),
                "dlp_redactions": ((out_sync.get("privacy") or {}).get("dlp") or {}).get("total_redactions"),
                "receipt_signed": bool(sync_res.get("proof_receipt")),
            },
            indent=2,
        )
    )

    # 2. Gemini Vector Embeddings (I-30: POST /v1/gemini/embeddings with gemini-embedding-001)
    embed_res = client.gemini_embeddings(
        {
            "model": "gemini-embedding-001",
            "transfer_consent": ["gemini"],
            "texts": [
                "EU sovereign runtime PII redaction before upstream LLM calls",
                "Header-only BYOK transport with zero server-side key retention",
            ],
            "taskType": "RETRIEVAL_DOCUMENT",
            "outputDimensionality": 768,
        },
        gemini_key=gemini_key or None,
        dry_run=dry_run,
    )
    out_embed = embed_res.get("output") or {}
    embs = out_embed.get("embeddings") or []
    first_dim = embs[0].get("dimensions") if embs and isinstance(embs[0], dict) else None
    print("\n=== 2. Gemini Embeddings (gemini-embedding-001, I-30) ===")
    print(
        json.dumps(
            {
                "dry_run": bool(embed_res.get("dry_run")),
                "model": out_embed.get("model", "gemini-embedding-001"),
                "mode": out_embed.get("mode"),
                "count": out_embed.get("count"),
                "dimensions": first_dim,
            },
            indent=2,
        )
    )

    if dry_run:
        print("\n[dry-run] Skipping live Gemini SSE streaming call.")
        return

    # 3. Streaming Gemini GenerateContent SSE (I-29: POST /v1/gemini/generate, stream=True)
    print(f"\n=== 3. Gemini GenerateContent SSE Stream ({model}) ===")
    for chunk in client.gemini_generate_stream(
        {
            "model": model,
            "transfer_consent": ["gemini"],
            "prompt": "Give 3 bullet points on securing multi-provider BYOK AI APIs.",
            "maxOutputTokens": 200,
            "dlp_mode": "redact",
            "restore_pii": True,
        },
        gemini_key=gemini_key,
    ):
        candidates = chunk.get("candidates") or []
        if not candidates or not isinstance(candidates[0], dict):
            continue
        parts = ((candidates[0].get("content") or {}).get("parts")) or []
        for part in parts:
            if isinstance(part, dict) and isinstance(part.get("text"), str) and not part.get("thought"):
                print(part["text"], end="", flush=True)
    print()


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"Google Gemini quickstart failed: {exc}", file=sys.stderr)
        sys.exit(1)
