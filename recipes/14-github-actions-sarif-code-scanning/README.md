# Recipe 14 — GitHub Actions SARIF 2.1.0 Code Scanning & PR Annotations

Drop `dexmond-sarif-gate.yml` into `.github/workflows/` to scan PRs using `Dexmond-Technologies/dexmond-gate-action@v1`, surface inline diff annotations, upsert a single PR summary comment, and upload findings directly into **GitHub Security -> Code Scanning**.

Try without an API key first by setting `demo_mode: "true"` and omitting `api_key`.
