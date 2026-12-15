"""shared/dexmond.py — Zero-dependency Dexmond Commercial API & Public Demo client."""
from __future__ import annotations

import json
import os
import secrets
import urllib.error
import urllib.parse
import urllib.request
from typing import Any


class _NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Fail-closed redirect handler so credentials are never forwarded cross-origin."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):  # type: ignore[override]
        raise RuntimeError(f"HTTP {code} redirect refused to protect API credentials.")


NO_REDIRECT_OPENER = urllib.request.build_opener(_NoRedirectHandler)


def validate_https_url(raw_url: str, *, allow_loopback_http: bool = False) -> str:
    cleaned = str(raw_url or "").strip()
    parsed = urllib.parse.urlparse(cleaned)
    if parsed.username or parsed.password:
        raise ValueError("Embedded credentials in URL are forbidden.")
    host = (parsed.hostname or "").lower()
    if parsed.scheme == "https" and host:
        return cleaned.rstrip("/")
    if allow_loopback_http and parsed.scheme == "http" and host in ("127.0.0.1", "localhost", "::1"):
        return cleaned.rstrip("/")
    raise ValueError(f"Insecure URL {cleaned!r} rejected; use https://.")


COMMERCE_URL = validate_https_url(os.getenv("DEXMOND_API_URL", "https://dexmond.com/api/v1/commerce.php"))
DEMO_URL = validate_https_url(os.getenv("DEXMOND_DEMO_URL", "https://dexmond.com/api/demo.php"))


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

    validated_url = validate_https_url(url)
    req = urllib.request.Request(validated_url, data=data, headers=headers, method="POST")
    try:
        with NO_REDIRECT_OPENER.open(req, timeout=timeout) as resp:  # nosec B310
            parsed = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        err_text = exc.read().decode("utf-8", errors="ignore")
        raise RuntimeError(f"HTTP {exc.code}: {err_text[:300]}") from exc

    if not parsed.get("ok"):
        raise RuntimeError(f"Dexmond API error: {parsed.get('error', 'Unknown error')}")
    return parsed
