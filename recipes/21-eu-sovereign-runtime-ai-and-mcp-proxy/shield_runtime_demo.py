#!/usr/bin/env python3
"""Recipe 21: EU Sovereign Runtime AI & MCP Security Proxy (Zero External Dependencies)."""
from __future__ import annotations

import json
import os
import sys
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from shared.dexmond import NO_REDIRECT_OPENER, call_dexmond, validate_https_url  # noqa: E402

SAMPLE_PROMPT = "Summarize EU invoice status for customer alice@acme.eu with IBAN IE29AIBK93115212345678."


def run_demo_preview() -> None:
    dlp = call_dexmond("shield", "dlp_scan", {"text": SAMPLE_PROMPT, "redact": True}, demo=True)["data"]
    guard = call_dexmond("shield", "prompt_guard", {"text": SAMPLE_PROMPT}, demo=True)["data"]
    print(json.dumps({
        "mode": "demo_preview",
        "eu_residency": "eu-north-1",
        "prompt_guard_verdict": guard.get("verdict", "safe"),
        "pii_redacted_count": dlp.get("finding_count", 0),
        "outbound_to_llm_preview": dlp.get("redacted_text", SAMPLE_PROMPT),
        "next_step": "Set DEXMOND_API_KEY + OPENAI_API_KEY and re-run without --demo to stream via /v1/shield/chat/completions.",
    }, indent=2))


def run_live_shield_stream() -> None:
    dex_key = os.environ.get("DEXMOND_API_KEY", "").strip()
    provider_key = (os.environ.get("OPENAI_API_KEY") or os.environ.get("ANTHROPIC_API_KEY") or "").strip()
    if not dex_key or not provider_key:
        print("Set DEXMOND_API_KEY and OPENAI_API_KEY (or pass --demo for a zero-signup preview).", file=sys.stderr)
        sys.exit(1)

    api_base = validate_https_url(os.environ.get("DEXMOND_UNIFIED_URL", "https://api.dexmond.com"))
    payload = json.dumps({
        "model": os.environ.get("DEXMOND_SHIELD_MODEL", "gpt-4o-mini"),
        "stream": True,
        "block_prompt_injection": True,
        "sign_receipt": True,
        "messages": [{"role": "user", "content": SAMPLE_PROMPT}],
    }).encode("utf-8")

    req = urllib.request.Request(
        f"{api_base}/v1/shield/chat/completions",
        data=payload,
        method="POST",
        headers={
            "Authorization": f"Bearer {dex_key}",
            "X-Provider-Key": provider_key,
            "Content-Type": "application/json",
            "User-Agent": "dexmond-cookbook/1.0",
        },
    )
    with NO_REDIRECT_OPENER.open(req, timeout=60) as resp:  # nosec B310
        print(json.dumps({
            "eu_residency": resp.headers.get("X-Dexmond-EU-Residency"),
            "pii_redacted_count": resp.headers.get("X-Dexmond-PII-Redacted-Count"),
            "proxy_latency_ms": resp.headers.get("X-Dexmond-Latency-Ms"),
            "receipt_id": resp.headers.get("X-Dexmond-Receipt-Id"),
        }), file=sys.stderr)
        for raw_line in resp:
            line = raw_line.decode("utf-8", errors="replace").strip()
            if not line.startswith("data: "):
                continue
            body = line[6:].strip()
            if body == "[DONE]":
                break
            try:
                chunk = json.loads(body)
                delta = chunk.get("choices", [{}])[0].get("delta", {}).get("content")
                if delta:
                    print(delta, end="", flush=True)
            except json.JSONDecodeError:
                continue
    print()


if __name__ == "__main__":
    if "--demo" in sys.argv:
        run_demo_preview()
    else:
        run_live_shield_stream()
