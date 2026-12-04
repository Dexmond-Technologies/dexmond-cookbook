# 01 — LLM Prompt Injection & PII Firewall

Screen every user prompt or retrieved RAG chunk with **`shield.prompt_guard`** + **`shield.dlp_scan`** before sending it to OpenAI, Claude, or Gemini.

- **Zero payload persistence:** Payloads are scanned in memory in the EU and discarded immediately.
- **Run immediately (zero signup):**
  ```bash
  node recipes/01-llm-prompt-injection-firewall/firewall.mjs --demo
  python3 recipes/01-llm-prompt-injection-firewall/firewall.py --demo
  ```
- **Run in production:** `export DEXMOND_API_KEY="dx_live_..."` and omit `--demo`.
