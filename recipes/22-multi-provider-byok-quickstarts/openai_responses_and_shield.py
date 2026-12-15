#!/usr/bin/env python3
"""Recipe 22.1 (Python): OpenAI Responses API, EU Shield PII Redaction + SSE Streaming, Embeddings & Moderation.

Uses dexmond-sdk >= 3.9.0 against the live Dexmond Unified API (https://api.dexmond.com).

Required environment variables:
  DEXMOND_API_KEY   - Dexmond Unified API key (dx_live_...)
  OPENAI_API_KEY    - Your BYOK OpenAI key (sent strictly in X-OpenAI-Key header; omitted in --dry-run)

Optional:
  DEXMOND_UNIFIED_URL - Override API base URL (default: https://api.dexmond.com)
  OPENAI_MODEL        - Override model (default: gpt-6-luna)
  --dry-run           - Estimate credits without calling OpenAI upstream (no OPENAI_API_KEY required)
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
    model = os.environ.get("OPENAI_MODEL", "gpt-6-luna").strip() or "gpt-6-luna"

    dexmond_key = require_env("DEXMOND_API_KEY")
    openai_key = os.environ.get("OPENAI_API_KEY", "").strip() if dry_run else require_env("OPENAI_API_KEY")

    client = DexmondUnifiedClient(api_key=dexmond_key, base_url=base_url)

    # 1. OpenAI Responses API with strict structured JSON Schema output (gpt-6-luna)
    structured = client.openai_responses(
        {
            "model": model,
            "transfer_consent": ["openai"],
            "input": "Classify the security severity of an unauthenticated PostgreSQL table with RLS disabled.",
            "text": {
                "format": {
                    "type": "json_schema",
                    "name": "security_triage",
                    "strict": True,
                    "schema": {
                        "type": "object",
                        "additionalProperties": False,
                        "required": ["severity", "summary", "remediation"],
                        "properties": {
                            "severity": {"type": "string", "enum": ["low", "medium", "high", "critical"]},
                            "summary": {"type": "string"},
                            "remediation": {"type": "string"},
                        },
                    },
                }
            },
        },
        openai_key=openai_key or None,
        sign_receipt=True,
        dry_run=dry_run,
    )

    out_struct = structured.get("output") or {}
    print("=== 1. Structured JSON Response (gpt-6-luna) ===")
    print(
        json.dumps(
            {
                "dry_run": bool(structured.get("dry_run")),
                "model": out_struct.get("model", model),
                "structured_output": out_struct.get("structured_output"),
                "credits_charged": structured.get("credits_charged", structured.get("credits_required")),
                "receipt_signed": bool(structured.get("proof_receipt")),
            },
            indent=2,
        )
    )

    # 2. EU Shield Responses: redact EU PII before upstream OpenAI call and restore on return
    pii_prompt = (
        "Draft a one-sentence confirmation for customer alice@acme.eu "
        "regarding invoice payout to IBAN IE29AIBK93115212345678."
    )
    shielded = client.shield_responses(
        {
            "model": model,
            "transfer_consent": ["openai"],
            "input": pii_prompt,
            "dlp_mode": "redact",
            "restore_pii": True,
        },
        openai_key=openai_key or None,
        sign_receipt=True,
        dry_run=dry_run,
    )

    out_shield = shielded.get("output") or {}
    print("\n=== 2. EU Shield Responses (PII Redact + Restore) ===")
    print(
        json.dumps(
            {
                "dry_run": bool(shielded.get("dry_run")),
                "text": out_shield.get("text"),
                "dlp_redactions": ((out_shield.get("privacy") or {}).get("dlp") or {}).get("total_redactions"),
                "store": (out_shield.get("privacy") or {}).get("store", False),
            },
            indent=2,
        )
    )

    if dry_run:
        print("\n[dry-run] Skipping SSE streaming, embeddings, and moderation live calls.")
        return

    # 3. EU Shield Responses SSE Streaming with live chunk-boundary PII rehydration
    print("\n=== 3. EU Shield Responses SSE Stream ===")
    for event in client.shield_responses_stream(
        {
            "model": model,
            "transfer_consent": ["openai"],
            "input": f"Repeat this support ticket cleanly in one sentence: {pii_prompt}",
            "dlp_mode": "redact",
            "restore_pii": True,
        },
        openai_key=openai_key,
    ):
        if event.get("type") == "response.output_text.delta" and isinstance(event.get("delta"), str):
            print(event["delta"], end="", flush=True)
    print()

    # 4. OpenAI Embeddings (text-embedding-3-small)
    embeddings = client.openai_embeddings(
        {
            "model": "text-embedding-3-small",
            "transfer_consent": ["openai"],
            "input": ["EU GDPR Art. 49 explicit transfer consent", "Zero-retention PII shielding"],
        },
        openai_key=openai_key,
    )
    out_emb = embeddings.get("output") or {}
    vectors = out_emb.get("embeddings") or out_emb.get("data") or []
    first_dim = None
    if vectors and isinstance(vectors[0], dict):
        first_dim = vectors[0].get("dimensions") or len(vectors[0].get("embedding") or [])
    print("\n=== 4. OpenAI Embeddings ===")
    print(
        json.dumps(
            {
                "model": out_emb.get("model", "text-embedding-3-small"),
                "vector_count": len(vectors),
                "dimensions": first_dim,
            },
            indent=2,
        )
    )

    # 5. OpenAI Omni Moderation (omni-moderation-latest)
    moderation = client.openai_moderations(
        {
            "model": "omni-moderation-latest",
            "transfer_consent": ["openai"],
            "input": "Quarterly EU compliance audit passed with zero findings.",
        },
        openai_key=openai_key,
    )
    out_mod = moderation.get("output") or {}
    results = out_mod.get("results") or []
    flagged = out_mod.get("flagged", results[0].get("flagged", False) if results else False)
    print("\n=== 5. OpenAI Moderation ===")
    print(
        json.dumps(
            {
                "model": out_mod.get("model", "omni-moderation-latest"),
                "flagged": flagged,
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"OpenAI quickstart failed: {exc}", file=sys.stderr)
        sys.exit(1)
