"""shared/dexmond.py — Zero-dependency Dexmond Commercial API & Public Demo client."""
from __future__ import annotations

import json
import os
import secrets
import urllib.error
import urllib.request
from typing import Any

COMMERCE_URL = os.getenv("DEXMOND_API_URL", "https://dexmond.com/api/v1/commerce.php")
DEMO_URL = os.getenv("DEXMOND_DEMO_URL", "https://dexmond.com/api/demo.php")


def call_dexmond(
    service: str,
    operation: str,
    payload: dict[str, Any] | None = None,
    *,
    demo: bool = False,
    api_key: str | None = None,
    idempotency_key: str | None = None,
    timeout: int = 20,
) -> dict[str, Any]:
    key = (api_key or os.getenv("DEXMOND_API_KEY") or "").strip()
    body_dict = payload or {}

    if demo:
        url = DEMO_URL
        headers = {"Content-Type": "application/json", "User-Agent": "dexmond-cookbook/1.0"}
        data = json.dumps({"demo": f"{service}.{operation}", "input": body_dict}).encode("utf-8")
    else:
        if not key:
            raise RuntimeError(
                "DEXMOND_API_KEY is not set. Pass --demo for zero-signup preview, or get 250 free credits at https://dexmond.com/register.php"
            )
        url = COMMERCE_URL
        headers = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {key}",
            "Idempotency-Key": idempotency_key or f"cb_{secrets.token_hex(8)}",
            "User-Agent": "dexmond-cookbook/1.0",
        }
        data = json.dumps({"service": service, "operation": operation, **body_dict}).encode("utf-8")

    req = urllib.request.Request(url, data=data, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            parsed = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        err_text = exc.read().decode("utf-8", errors="ignore")
        raise RuntimeError(f"HTTP {exc.code}: {err_text[:300]}") from exc

    if not parsed.get("ok"):
        raise RuntimeError(f"Dexmond API error: {parsed.get('error', 'Unknown error')}")
    return parsed
