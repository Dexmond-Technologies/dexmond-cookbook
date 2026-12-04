#!/usr/bin/env python3
"""LEO satellite orbital decay lifetime forecast via Project Elysium API."""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from shared.dexmond import call_dexmond  # noqa: E402

if __name__ == "__main__":
    is_demo = "--demo" in sys.argv
    params = {
        "altitude_km": 410,
        "inclination_deg": 51.6,
        "mass_kg": 260,
        "area_m2": 2.2,
        "cd": 2.2,
        "f107": 160,
        "ap": 15,
    }
    res = call_dexmond("elysium", "decay_forecast", params, demo=is_demo)
    print(json.dumps(res["data"], indent=2))
