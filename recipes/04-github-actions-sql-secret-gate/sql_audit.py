#!/usr/bin/env python3
"""Audit SQL migrations for injection sinks, missing PostgreSQL RLS & destructive queries."""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from shared.dexmond import call_dexmond  # noqa: E402

SAMPLE_SQL = """
CREATE TABLE public.customer_tokens (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL,
    secret_token TEXT NOT NULL
);
DELETE FROM public.customer_tokens;
"""

if __name__ == "__main__":
    is_demo = "--demo" in sys.argv
    res = call_dexmond("sqlalpha", "audit", {"sql": SAMPLE_SQL}, demo=is_demo)
    data = res["data"]
    print(json.dumps({
        "security_score": data.get("security_score"),
        "grade": data.get("grade"),
        "findings": data.get("findings", []),
    }, indent=2))
