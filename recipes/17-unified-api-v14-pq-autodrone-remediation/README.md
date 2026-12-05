# Recipe 17 — Unified API v1.4 (AUTODRONE Safety, Sentinel DPI, Attack-Path Solver, Repo SBOM) & TeslaForge RF Physics

Demonstrates connecting any LLM (Claude, Gemini, OpenAI) or MCP client (`@dexmond/mcp-server@2.5.0` — **33 native tools**) to Dexmond's expanded operational modules:

- **TeslaForge RF / LC Resonance Physics (`teslacoil.design_calc`):** Deterministic Wheeler helical & spiral inductance, Medhurst self-capacitance, isotropic toroid capacitance, resonant frequency, quarter-wave wire ratio & primary tank tuning (available live with zero signup via `https://dexmond.com/api/demo.php`).
- **Unified API v1.4 (`DexmondUnifiedClient` in `@dexmond/sdk@3.5.2` / `dexmond-sdk==3.5.1`):**
  - `B-02` CypherNight Hybrid Post-Quantum (`ML-KEM-768` + `ML-DSA-65`)
  - `B-04` StealthDrive Plausible-Deniability Vault
  - `B-05` Sentinel Deep Packet Inspection (`dexmond_sentinel_dpi_inspect`)
  - `B-12` / `I-05` / `I-06` AUTODRONE Simulation-Only Pilot Gate, 3D Mission Validator & A* Route Planner
  - `I-02` / `I-04` Repo SBOM/CVE Audit & LOD Code-Graph Compiler
  - `E-04` Attack-Path Optimal Minimum-Cut Remediation Solver

## Run Zero-Signup Live Demo

```bash
node recipes/17-unified-api-v14-pq-autodrone-remediation/unified_v14_demo.mjs --demo
```

## Run Against Unified API v1.4 (`https://api.dexmond.com` or local Node 24 instance)

```bash
export DEXMOND_UNIFIED_API_URL="http://127.0.0.1:8790"
export DEXMOND_API_KEY="dx_live_YOUR_KEY"
node recipes/17-unified-api-v14-pq-autodrone-remediation/unified_v14_demo.mjs
```
