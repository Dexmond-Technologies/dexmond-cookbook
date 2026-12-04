#!/usr/bin/env python3
"""Authenticated AES-256-GCM encrypt/decrypt + Ed25519 keygen/sign via CypherNight API."""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from shared.dexmond import call_dexmond  # noqa: E402


def main() -> None:
    enc = call_dexmond(
        "cyphernight",
        "encrypt",
        {"plaintext": "Confidential Q4 board memo", "aad": "dexmond-cookbook-v1"},
    )["data"]
    dec = call_dexmond(
        "cyphernight",
        "decrypt",
        {
            "ciphertext_b64": enc["ciphertext_b64"],
            "nonce_b64": enc["nonce_b64"],
            "key_b64": enc["key_b64"],
            "aad": "dexmond-cookbook-v1",
        },
    )["data"]
    print(json.dumps({"encrypted_bytes": len(enc["ciphertext_b64"]), "roundtrip_plaintext": dec["plaintext"]}, indent=2))


if __name__ == "__main__":
    main()
