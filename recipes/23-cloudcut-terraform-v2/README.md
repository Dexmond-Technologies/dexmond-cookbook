# Recipe 23 — CloudCut Multi-Cloud Terraform Security Engine v2

Deterministic, zero-dependency multi-cloud Terraform (`.tf` & `.tf.json`) security analysis, attack-path minimum-cut remediation solving with independent BFS reachability proof, in-memory re-scan verified unified HCL diffs, tenant-isolated scan retrieval, FIPS-204 ML-DSA-65 + Ed25519 proof receipts, Streamable-HTTP MCP tool integration, and GitHub Actions PR regression gating.

> **Non-Certification Compliance Disclaimer:** Static Terraform analysis maps findings to CIS, NIST 800-53, and OWASP security guidance for engineering remediation. Passing a CloudCut scan does **not** constitute formal compliance certification or an independent security audit.

---

## Included Files

| File | Description |
|---|---|
| [`terraform-sample/variables.tf`](terraform-sample/variables.tf) | Synthetic Terraform variables including a `count = 0` toggle (`enable_legacy_db = false`) and an unresolved external variable (`external_vpn_cidr`) |
| [`terraform-sample/main.tf`](terraform-sample/main.tf) | Synthetic AWS + Azure HCL2 stack with `locals`, `jsonencode(...)`, `dynamic "ingress"`, `count = 0` disabled resource suppression, IAM wildcard trust/policy, and public storage/DB misconfigurations (zero real secrets) |
| [`terraform-sample/gcp.tf.json`](terraform-sample/gcp.tf.json) | Synthetic GCP Terraform JSON configuration (`.tf.json`) covering Compute Firewall, Cloud Storage public binding, and Cloud SQL |
| [`scan_terraform.mjs`](scan_terraform.mjs) | Zero-dependency Node.js 24 runnable script: safely loads `terraform-sample/*` (refuses symlinks), calls `POST /v1/cloudcut/terraform/scan` (`sign_receipt: true`), retrieves `GET /v1/cloudcut/scans/:scanId`, and verifies the ML-DSA-65 receipt via `POST /v1/proof/verify` |
| [`scan_terraform.py`](scan_terraform.py) | Zero-dependency Python 3 (`urllib.request`) runnable script with identical functionality |
| [`cloudcut-pr-gate.yml`](cloudcut-pr-gate.yml) | Drop-in GitHub Actions PR workflow using `Dexmond-Technologies/dexmond-cloudcut-gate@b06604e63f0db945900ced523d98ae18e36f4996` (`v1.0.1`) with `severity_threshold: high`, `baseline_file`, `fail_on_new_only: true`, and SARIF 2.1.0 upload |

---

## 1. Quickstart: Node.js 24 & Python 3 (Zero External Dependencies)

Inspect the safely loaded multi-file request payload locally without an API key (`--dry-run`):

```bash
node recipes/23-cloudcut-terraform-v2/scan_terraform.mjs --dry-run
python3 recipes/23-cloudcut-terraform-v2/scan_terraform.py --dry-run
```

Run the full multi-cloud scan, tenant-isolated scan retrieval, and ML-DSA-65 proof receipt verification against `https://api.dexmond.com` (requires a `shield_org` or `enterprise` API key):

```bash
export DEXMOND_API_KEY="dx_live_YOUR_KEY"

# Node.js 24 (zero npm dependencies)
node recipes/23-cloudcut-terraform-v2/scan_terraform.mjs

# Python 3 (zero pip dependencies)
python3 recipes/23-cloudcut-terraform-v2/scan_terraform.py
```

Both scripts send `DEXMOND_API_KEY` strictly in the `X-API-Key` HTTP header (never in URLs or request bodies) and refuse symlinks or paths escaping `terraform-sample/`.

---

## 2. REST API Reference (`POST /v1/cloudcut/terraform/scan` & `GET /v1/cloudcut/scans/:scanId`)

### Single-File Scan (`.tf` or `.tf.json`)

```bash
curl -sS -X POST https://api.dexmond.com/v1/cloudcut/terraform/scan \
  -H "Content-Type: application/json" \
  -H "X-API-Key: ${DEXMOND_API_KEY}" \
  -d '{
    "terraform_hcl": "resource \"aws_s3_bucket\" \"public\" { bucket = \"example-public\" acl = \"public-read\" }",
    "severity_threshold": "high",
    "include_remediation_diffs": true,
    "sign_receipt": true
  }'
```

For a single `.tf.json` document, send `"terraform_json": { ... }` instead of `"terraform_hcl"`.

### Multi-File Project Scan (`.tf`, `.tf.json`, `.tfvars`)

Send an array of workspace-relative `{ "path", "content" }` objects in `terraform_files` (enforces 256 KiB per-file and 1 MiB aggregate ceilings; refuses path traversal):

```json
{
  "terraform_files": [
    { "path": "variables.tf", "content": "..." },
    { "path": "main.tf", "content": "..." },
    { "path": "gcp.tf.json", "content": "..." }
  ],
  "severity_threshold": "high",
  "include_remediation_diffs": true,
  "sign_receipt": true
}
```

Key response fields:
- `scan_id`: Deterministic scan identifier (`cc_tf_<16-hex>`)
- `findings`: Provider-isolated AWS, Azure, and GCP findings mapped to CIS, NIST 800-53, and OWASP with `attack_path_explanation` when reachable
- `attack_path_analysis`: Active attack paths, exact minimum-cost hitting-set `remediation_plan`, and independent BFS `verification_proof.zero_attack_paths_proven`
- `remediations`: Actionable unified HCL diffs re-parsed and re-scanned strictly **in memory** (`rescan_verified: true/false`, `requires_human_review: true`, never runs `terraform apply`)
- `unresolved_assumptions`: Explicit inventory of unresolved variables, dynamic comprehensions, or runtime references rather than silent guessing
- `proof_receipt`: Cryptographic execution receipt (FIPS-204 ML-DSA-65 + Ed25519) verifiable via `POST /v1/proof/verify`

### Tenant-Isolated Scan Retrieval (`GET /v1/cloudcut/scans/:scanId`)

```bash
curl -sS "https://api.dexmond.com/v1/cloudcut/scans/${SCAN_ID}" \
  -H "X-API-Key: ${DEXMOND_API_KEY}"
```

Scan retrieval is strictly tenant-scoped: requesting a `scan_id` owned by another tenant fails closed with `404 SCAN_NOT_FOUND`.

### Proof Receipt Verification (`POST /v1/proof/verify`)

```bash
curl -sS -X POST https://api.dexmond.com/v1/proof/verify \
  -H "Content-Type: application/json" \
  -d "{\"receipt\": ${PROOF_RECEIPT_JSON}}"
```

---

## 3. AI Agent Integration via Streamable-HTTP MCP (`dexmond_cloudcut_terraform_scan`)

Any MCP-compatible client (Claude Code, Cursor, Windsurf, or custom JSON-RPC 2.0 agent) can invoke `dexmond_cloudcut_terraform_scan` directly over `POST https://api.dexmond.com/mcp`:

```bash
curl -sS -X POST https://api.dexmond.com/mcp \
  -H "Content-Type: application/json" \
  -H "Accept: application/json" \
  -H "X-API-Key: ${DEXMOND_API_KEY}" \
  -H "X-Dexmond-Sign-Receipt: true" \
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/call",
    "params": {
      "name": "dexmond_cloudcut_terraform_scan",
      "arguments": {
        "terraform_files": [
          {
            "path": "main.tf",
            "content": "resource \"aws_db_instance\" \"demo\" { engine = \"postgres\" publicly_accessible = true storage_encrypted = false }"
          }
        ],
        "severity_threshold": "high",
        "include_remediation_diffs": true
      }
    }
  }'
```

---

## 4. GitHub Actions PR Regression Gating (`dexmond-cloudcut-gate`)

Copy [`cloudcut-pr-gate.yml`](cloudcut-pr-gate.yml) into `.github/workflows/cloudcut-pr-gate.yml` to block PRs on active attack paths or **newly introduced** high/critical Terraform findings relative to a committed `.cloudcut-baseline.json` file, while uploading SARIF 2.1.0 diagnostics to **GitHub Security -> Code Scanning**:

- **Action:** `Dexmond-Technologies/dexmond-cloudcut-gate@b06604e63f0db945900ced523d98ae18e36f4996` (`v1.0.1`)
- **PR regression diffing:** `severity_threshold: 'high'`, `baseline_file: '.cloudcut-baseline.json'`, `fail_on_new_only: 'true'`
- **SARIF upload:** `github/codeql-action/upload-sarif@107d1bed955603d0450c957e04541fd3660ec063` (`v3`)
- **Zero-key offline mode:** Omit `api_key` to run the local deterministic CloudCut v2 engine without outbound network calls; provide `secrets.DEXMOND_API_KEY` to use hosted `/v1/cloudcut/terraform/scan` with signed FIPS-204 ML-DSA-65 receipts.
