#!/usr/bin/env python3
"""
Recipe 23 (Python 3, Zero External Dependencies):
CloudCut Multi-Cloud Terraform Security Engine v2

Loads terraform-sample/* safely (refusing symlinks & enforcing size ceilings),
invokes POST /v1/cloudcut/terraform/scan with sign_receipt: true,
prints findings, attack paths, in-memory re-scan verified unified diffs,
and unresolved assumptions, retrieves GET /v1/cloudcut/scans/:scanId,
and verifies the FIPS-204 ML-DSA-65 + Ed25519 receipt via POST /v1/proof/verify.

Environment variables:
  DEXMOND_API_KEY - Required for live scan (dx_live_... on shield_org/enterprise)
  DEXMOND_API_URL - Optional override (default: https://api.dexmond.com)

Usage:
  python3 recipes/23-cloudcut-terraform-v2/scan_terraform.py --dry-run
  export DEXMOND_API_KEY="dx_live_YOUR_KEY"
  python3 recipes/23-cloudcut-terraform-v2/scan_terraform.py
"""
from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

SAMPLE_DIR = Path(__file__).resolve().parent / "terraform-sample"
ALLOWED_EXTS = (".tf", ".tf.json", ".tfvars", ".tfvars.json")
MAX_FILE_BYTES = 256 * 1024  # 256 KiB per-file ceiling
MAX_PROJECT_BYTES = 1024 * 1024  # 1 MiB aggregate project ceiling
LOOPBACK_HOSTS = {"127.0.0.1", "localhost", "::1"}


def assert_safe_api_base_url(raw_url: str) -> str:
    parsed = urllib.parse.urlparse(raw_url)
    host = (parsed.hostname or "").lower()
    is_loopback = host in LOOPBACK_HOSTS
    if parsed.scheme != "https" and not (parsed.scheme == "http" and is_loopback):
        raise ValueError(
            f'Refusing insecure DEXMOND_API_URL "{raw_url}": HTTPS is required for non-loopback hosts.'
        )
    if not parsed.netloc:
        raise ValueError(f'Invalid DEXMOND_API_URL "{raw_url}"')
    return f"{parsed.scheme}://{parsed.netloc}{parsed.path.rstrip('/')}"


def has_allowed_extension(filename: str) -> bool:
    return any(filename.endswith(ext) for ext in ALLOWED_EXTS)


def load_terraform_sample_safely(base_dir: Path) -> list[dict[str, str]]:
    """Safely load Terraform files while refusing symlinks and path traversal."""
    if os.path.islink(base_dir) or not base_dir.is_dir():
        raise ValueError(f"Refusing non-directory or symlink root: {base_dir}")

    real_root = base_dir.resolve(strict=True)
    files: list[dict[str, str]] = []
    total_bytes = 0

    def walk(current_dir: Path) -> None:
        nonlocal total_bytes
        entries = sorted(os.scandir(current_dir), key=lambda e: e.name)
        for entry in entries:
            full_path = Path(entry.path)
            if os.path.islink(full_path):
                raise ValueError(f"Refusing symlink in Terraform sample directory: {full_path}")
            resolved = full_path.resolve(strict=True)
            try:
                resolved.relative_to(real_root)
            except ValueError as exc:
                raise ValueError(f"Refusing path outside sample directory: {full_path}") from exc

            if entry.is_dir(follow_symlinks=False):
                walk(full_path)
                continue
            if not entry.is_file(follow_symlinks=False) or not has_allowed_extension(entry.name):
                continue

            size = entry.stat(follow_symlinks=False).st_size
            if size > MAX_FILE_BYTES:
                raise ValueError(f"File exceeds 256 KiB CloudCut limit: {entry.name} ({size} bytes)")
            total_bytes += size
            if total_bytes > MAX_PROJECT_BYTES:
                raise ValueError(f"Aggregate project size exceeds 1 MiB CloudCut limit ({total_bytes} bytes)")

            rel_path = resolved.relative_to(real_root).as_posix()
            content = resolved.read_text(encoding="utf-8")
            files.append({"path": rel_path, "content": content})

    walk(real_root)
    if not files:
        raise ValueError(f"No Terraform files (.tf / .tf.json) found in {base_dir}")
    return files


def redact_possible_key(text: str, api_key: str) -> str:
    if not api_key or not text:
        return str(text or "")
    return str(text).replace(api_key, "[REDACTED_API_KEY]")


def request_json(
    url: str,
    *,
    method: str = "GET",
    headers: dict[str, str] | None = None,
    body: dict | None = None,
    api_key: str = "",
) -> dict:
    req_headers = {
        "Accept": "application/json",
        "User-Agent": "dexmond-cookbook-recipe23/2.0",
    }
    if headers:
        req_headers.update(headers)
    data = None
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        req_headers.setdefault("Content-Type", "application/json")

    req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:  # nosec B310
            raw = resp.read().decode("utf-8", errors="replace")
            parsed = json.loads(raw)
            if not isinstance(parsed, dict):
                raise RuntimeError(f"Unexpected non-object JSON response from {method} {url}")
            return parsed
    except urllib.error.HTTPError as err:
        err_body = err.read().decode("utf-8", errors="replace")[:400]
        path_only = urllib.parse.urlparse(url).path
        raise RuntimeError(
            f"HTTP {err.code} from {method} {path_only}: {redact_possible_key(err_body, api_key)}"
        ) from err


def print_section(title: str) -> None:
    print(f"\n=== {title} ===")


def main() -> None:
    dry_run = "--dry-run" in sys.argv
    severity_threshold = "high"
    for arg in sys.argv[1:]:
        if arg.startswith("--severity-threshold="):
            severity_threshold = arg.split("=", 1)[1].lower()

    raw_base = (
        os.environ.get("DEXMOND_API_URL")
        or os.environ.get("DEXMOND_UNIFIED_URL")
        or "https://api.dexmond.com"
    ).rstrip("/")
    api_key = os.environ.get("DEXMOND_API_KEY", "").strip()

    safe_base_url = assert_safe_api_base_url(raw_base)
    terraform_files = load_terraform_sample_safely(SAMPLE_DIR)

    scan_request = {
        "terraform_files": terraform_files,
        "severity_threshold": severity_threshold,
        "include_remediation_diffs": True,
        "sign_receipt": True,
    }

    if dry_run:
        print(
            json.dumps(
                {
                    "mode": "dry_run",
                    "endpoint": f"{safe_base_url}/v1/cloudcut/terraform/scan",
                    "files_loaded": [
                        {"path": f["path"], "bytes": len(f["content"].encode("utf-8"))}
                        for f in terraform_files
                    ],
                    "severity_threshold": severity_threshold,
                    "include_remediation_diffs": True,
                    "sign_receipt": True,
                    "next_step": "Set DEXMOND_API_KEY and re-run without --dry-run to execute the live multi-cloud scan.",
                },
                indent=2,
            )
        )
        return

    if not api_key:
        print(
            "Error: DEXMOND_API_KEY environment variable is required "
            "(or pass --dry-run to inspect the loaded payload).",
            file=sys.stderr,
        )
        sys.exit(1)

    auth_headers = {"X-API-Key": api_key, "Content-Type": "application/json"}

    # 1. Scan multi-file Terraform project via POST /v1/cloudcut/terraform/scan
    scan = request_json(
        f"{safe_base_url}/v1/cloudcut/terraform/scan",
        method="POST",
        headers=auth_headers,
        body=scan_request,
        api_key=api_key,
    )

    project = scan.get("project_summary") or {}
    summary = scan.get("summary") or {}
    print_section("1. CloudCut Terraform Scan Summary")
    print(f"Scan ID:            {scan.get('scan_id')}")
    print(f"Engine:             {scan.get('engine', 'dexmond-cloudcut-terraform-v2')}")
    scanned_desc = ", ".join(
        f"{f.get('path')} ({f.get('format')})" for f in (project.get("files_scanned") or [])
    )
    print(f"Files Scanned:      {scanned_desc}")
    print(f"Providers Detected: {', '.join(project.get('providers_detected') or []) or 'none'}")
    print(
        f"Resources:          {project.get('active_resources_count', 0)} active, "
        f"{project.get('disabled_resources_count', 0)} disabled (count = 0 suppressed)"
    )
    print(
        f"Findings:           {summary.get('total_findings', 0)} total "
        f"({json.dumps(summary.get('by_severity') or {})})"
    )
    print(
        f"Threshold Exceeded: {bool(summary.get('threshold_exceeded'))} "
        f"(threshold={summary.get('severity_threshold', severity_threshold)})"
    )

    # 2. Structured multi-cloud security findings
    findings = scan.get("findings") or []
    print_section(f"2. Structured Findings ({len(findings)})")
    for f in findings:
        stds = f.get("standards") or {}
        std_tags = (stds.get("cis") or []) + (stds.get("nist_800_53") or []) + (stds.get("owasp") or [])
        std_str = ", ".join(std_tags[:3])
        sev = str(f.get("severity", "unknown")).upper()
        print(f"- [{sev}] {f.get('rule_id')} ({f.get('provider')}) {f.get('resource')} @ {f.get('file')}:{f.get('line')}")
        print(f"  {f.get('title')}" + (f" | {std_str}" if std_str else ""))
        if f.get("attack_path_explanation"):
            print(f"  Path: {f['attack_path_explanation']}")

    # 3. Attack paths & minimum-cost remediation cut
    apa = scan.get("attack_path_analysis") or {}
    attack_paths = apa.get("attack_paths") or {}
    top_paths = attack_paths.get("top_paths") or []
    fixes = (apa.get("remediation_plan") or {}).get("fixes") or []
    verification_proof = apa.get("verification_proof") or {}
    print_section(f"3. Attack Paths ({attack_paths.get('total_found', 0)} active) & Min-Cut Proof")
    for p in top_paths[:5]:
        nodes = " -> ".join(p.get("nodes") or [])
        print(f"- ({p.get('hops')}-hop, risk={p.get('risk_score')}) {nodes}")
    fix_ids = ", ".join(str(fx.get("edge_id") or fx.get("action") or fx.get("id")) for fx in fixes)
    print(f"Min-Cut Fixes ({len(fixes)}): {fix_ids or 'none'}")
    print(f"Zero Attack Paths Proven (Independent BFS): {bool(verification_proof.get('zero_attack_paths_proven'))}")

    # 4. In-memory re-scan verified unified diffs
    remediations = scan.get("remediations") or []
    print_section(f"4. Re-Scan Verified Unified Diffs ({len(remediations)})")
    for r in remediations[:5]:
        print(
            f"- {r.get('rule_id')} on {r.get('resource')} ({r.get('file')}:{r.get('line')}) | "
            f"rescan_verified={bool(r.get('rescan_verified'))} ({r.get('rescan_note', 'n/a')})"
        )
        if r.get("unified_diff"):
            print(str(r["unified_diff"]).rstrip())
    if len(remediations) > 5:
        print(f"... and {len(remediations) - 5} additional remediation diff(s).")

    # 5. Explicit unresolved assumptions
    assumptions = scan.get("unresolved_assumptions") or []
    print_section(f"5. Unresolved Assumptions ({len(assumptions)})")
    if not assumptions:
        print("None — all static expressions resolved.")
    else:
        for u in assumptions:
            attr_suffix = f".{u['attribute']}" if u.get("attribute") else ""
            print(
                f"- {u.get('file')}:{u.get('line')} ({u.get('resource') or 'project'}{attr_suffix}): "
                f"{u.get('expression')} [{u.get('reason')}]"
            )

    # 6. Tenant-isolated retrieval via GET /v1/cloudcut/scans/:scanId
    print_section("6. Tenant-Isolated Scan Retrieval (GET /v1/cloudcut/scans/:scanId)")
    scan_id = str(scan.get("scan_id") or "")
    encoded_id = urllib.parse.quote(scan_id, safe="")
    stored = request_json(
        f"{safe_base_url}/v1/cloudcut/scans/{encoded_id}",
        method="GET",
        headers={"X-API-Key": api_key},
        api_key=api_key,
    )
    if stored.get("scan_id") != scan_id:
        raise RuntimeError(f"Retrieved scan_id mismatch: expected {scan_id}, got {stored.get('scan_id')}")
    print(
        f"Verified stored scan retrieval: scan_id={stored.get('scan_id')}, "
        f"status={stored.get('status')}, created_at={stored.get('created_at')}"
    )

    # 7. Cryptographic receipt verification via POST /v1/proof/verify (FIPS-204 ML-DSA-65 + Ed25519)
    print_section("7. ML-DSA-65 Proof Receipt Verification (POST /v1/proof/verify)")
    receipt = scan.get("proof_receipt")
    if not receipt:
        raise RuntimeError("Expected proof_receipt in scan response when sign_receipt: true was requested.")
    verify = request_json(
        f"{safe_base_url}/v1/proof/verify",
        method="POST",
        headers={"Content-Type": "application/json"},
        body={"receipt": receipt},
        api_key=api_key,
    )
    print(f"Receipt ID:              {receipt.get('receipt_id', 'n/a')}")
    print(f"Signature Valid:         {bool(verify.get('valid'))}")
    print(f"Gateway Issuer Trusted:  {bool(verify.get('issuer_trusted_by_gateway'))}")
    if not verify.get("valid"):
        raise RuntimeError("ML-DSA-65 proof receipt verification failed.")

    if scan.get("compliance_disclaimer"):
        print_section("Compliance Notice")
        print(scan["compliance_disclaimer"])


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:  # noqa: BLE001
        key = os.environ.get("DEXMOND_API_KEY", "").strip()
        print(f"CloudCut scan failed: {redact_possible_key(str(exc), key)}", file=sys.stderr)
        sys.exit(1)
