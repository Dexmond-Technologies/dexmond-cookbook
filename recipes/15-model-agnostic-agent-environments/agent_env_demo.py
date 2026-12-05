#!/usr/bin/env python3
"""Recipe 15 (Python) — Model-Agnostic AI Agent Environments (Claude / Gemini / OpenAI -> Sentinel & Android ProLab).

Usage:
  python3 recipes/15-model-agnostic-agent-environments/agent_env_demo.py --demo
  DEXMOND_API_KEY=dx_live_... python3 recipes/15-model-agnostic-agent-environments/agent_env_demo.py
"""
import json
import os
import sys
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from shared.dexmond import call_dexmond  # noqa: E402

IS_DEMO = "--demo" in sys.argv or not os.environ.get("DEXMOND_API_KEY")
MODULES_URL = os.environ.get("DEXMOND_MODULES_URL", "https://dexmond.com/api/v1/modules.php")


def build_provider_tools(modules: list[dict]) -> dict:
    openai_tools, claude_tools, gemini_decls = [], [], []
    for mod in modules:
        for op in mod.get("operations", []):
            raw_name = str(op.get("operation") or op.get("slug") or "op").replace(".", "_").replace("-", "_")
            name = f"dexmond_{raw_name}"
            desc = f"[{mod.get('module_id')} | {op.get('access_class')}] {op.get('summary') or op.get('name') or ''}"
            openai_tools.append({"type": "function", "function": {"name": name, "description": desc, "parameters": {"type": "object", "properties": {}}}})
            claude_tools.append({"name": name, "description": desc, "input_schema": {"type": "object", "properties": {}}})
            gemini_decls.append({"name": name, "description": desc, "parameters": {"type": "object", "properties": {}}})
    return {"openai": len(openai_tools), "claude": len(claude_tools), "gemini": len(gemini_decls)}


def main() -> None:
    req = urllib.request.Request(MODULES_URL, headers={"Accept": "application/json", "User-Agent": "dexmond-cookbook/1.5"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        discovery = json.loads(resp.read().decode("utf-8"))

    modules = discovery.get("modules") or []
    target_envs = [m for m in modules if m.get("module_id") in ("sentinel", "prolab", "android-prolab")]
    tool_counts = build_provider_tools(target_envs)

    execution = None
    if not IS_DEMO:
        params = {
            "rules": [
                {"direction": "ingress", "action": "allow", "protocol": "tcp", "cidr": "0.0.0.0/0", "port": 443, "comment": "Public TLS"},
                {"direction": "ingress", "action": "allow", "protocol": "tcp", "cidr": "10.10.0.0/24", "port": 22, "comment": "Admin VPN"},
            ]
        }
        execution = call_dexmond("sentinel", "policy_compile", params)

    print(json.dumps({
        "ok": True,
        "mode": "demo" if IS_DEMO else "live",
        "discovery_url": MODULES_URL,
        "total_modules_discovered": len(modules),
        "specialized_environments_loaded": [m.get("module_id") for m in target_envs],
        "tool_schemas_generated": tool_counts,
        "confirmation_policy": "state_mutating operations require explicit X-Dexmond-Confirm-Action: true",
        "sentinel_execution_ok": "skipped_in_discovery_demo" if IS_DEMO else bool(execution and execution.get("ok") is not False),
    }, indent=2))


if __name__ == "__main__":
    main()
