#!/usr/bin/env node
/**
 * Recipe 23 (Node.js 24, Zero External Dependencies):
 * CloudCut Multi-Cloud Terraform Security Engine v2
 *
 * Loads terraform-sample/* safely (refusing symlinks & enforcing size ceilings),
 * invokes POST /v1/cloudcut/terraform/scan with sign_receipt: true,
 * prints findings, attack paths, in-memory re-scan verified unified diffs,
 * and unresolved assumptions, retrieves GET /v1/cloudcut/scans/:scanId,
 * and verifies the FIPS-204 ML-DSA-65 + Ed25519 receipt via POST /v1/proof/verify.
 *
 * Environment variables:
 *   DEXMOND_API_KEY - Required for live scan (dx_live_... on shield_org/enterprise)
 *   DEXMOND_API_URL - Optional override (default: https://api.dexmond.com)
 *
 * Usage:
 *   node recipes/23-cloudcut-terraform-v2/scan_terraform.mjs --dry-run
 *   export DEXMOND_API_KEY="dx_live_YOUR_KEY"
 *   node recipes/23-cloudcut-terraform-v2/scan_terraform.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE_DIR = path.join(__dirname, 'terraform-sample');
const ALLOWED_EXTS = ['.tf', '.tf.json', '.tfvars', '.tfvars.json'];
const MAX_FILE_BYTES = 256 * 1024; // 256 KiB per-file ceiling
const MAX_PROJECT_BYTES = 1024 * 1024; // 1 MiB aggregate project ceiling
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

const dryRun = process.argv.includes('--dry-run');
const thresholdArg = process.argv.find((a) => a.startsWith('--severity-threshold='));
const severityThreshold = (thresholdArg ? thresholdArg.split('=')[1] : 'high').toLowerCase();
const baseUrl = (process.env.DEXMOND_API_URL || process.env.DEXMOND_UNIFIED_URL || 'https://api.dexmond.com').replace(/\/+$/, '');
const apiKey = (process.env.DEXMOND_API_KEY || '').trim();

function assertSafeApiBaseUrl(rawUrl) {
  const parsed = new URL(rawUrl);
  const isLoopback = LOOPBACK_HOSTS.has(parsed.hostname);
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLoopback)) {
    throw new Error(`Refusing insecure DEXMOND_API_URL "${rawUrl}": HTTPS is required for non-loopback hosts.`);
  }
  return parsed.origin + parsed.pathname.replace(/\/+$/, '');
}

function hasAllowedExtension(filename) {
  return ALLOWED_EXTS.some((ext) => filename.endsWith(ext));
}

/**
 * Safely loads Terraform files from a directory:
 * - Refuses symlinks (on both the root directory and every file/subdirectory)
 * - Prevents path traversal outside baseDir
 * - Enforces per-file (256 KiB) and aggregate (1 MiB) size caps
 */
function loadTerraformSampleSafely(baseDir) {
  const rootStat = fs.lstatSync(baseDir);
  if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
    throw new Error(`Refusing non-directory or symlink root: ${baseDir}`);
  }
  const realRoot = fs.realpathSync(baseDir);
  const files = [];
  let totalBytes = 0;

  function walk(currentDir) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name));

    for (const ent of entries) {
      const fullPath = path.join(currentDir, ent.name);
      const st = fs.lstatSync(fullPath);
      if (st.isSymbolicLink()) {
        throw new Error(`Refusing symlink in Terraform sample directory: ${fullPath}`);
      }
      const resolved = path.resolve(fullPath);
      if (!resolved.startsWith(realRoot + path.sep)) {
        throw new Error(`Refusing path outside sample directory: ${fullPath}`);
      }
      if (st.isDirectory()) {
        walk(fullPath);
        continue;
      }
      if (!st.isFile() || !hasAllowedExtension(ent.name)) {
        continue;
      }
      if (st.size > MAX_FILE_BYTES) {
        throw new Error(`File exceeds 256 KiB CloudCut limit: ${ent.name} (${st.size} bytes)`);
      }
      totalBytes += st.size;
      if (totalBytes > MAX_PROJECT_BYTES) {
        throw new Error(`Aggregate project size exceeds 1 MiB CloudCut limit (${totalBytes} bytes)`);
      }
      const relPath = path.relative(realRoot, fullPath).split(path.sep).join('/');
      const content = fs.readFileSync(fullPath, 'utf8');
      files.push({ path: relPath, content });
    }
  }

  walk(realRoot);
  if (files.length === 0) {
    throw new Error(`No Terraform files (.tf / .tf.json) found in ${baseDir}`);
  }
  return files;
}

function redactPossibleKey(text, key) {
  if (!key || !text) return String(text || '');
  return String(text).split(key).join('[REDACTED_API_KEY]');
}

async function requestJson(url, { method = 'GET', headers = {}, body } = {}) {
  const res = await fetch(url, {
    method,
    headers: {
      Accept: 'application/json',
      'User-Agent': 'dexmond-cookbook-recipe23/2.0',
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(30_000),
  });
  const text = await res.text();
  let parsed = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }
  if (!res.ok) {
    const detail = parsed ? JSON.stringify(parsed) : text.slice(0, 400);
    throw new Error(`HTTP ${res.status} from ${method} ${new URL(url).pathname}: ${redactPossibleKey(detail, apiKey)}`);
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error(`Unexpected non-JSON response from ${method} ${new URL(url).pathname}`);
  }
  return parsed;
}

function printSection(title) {
  console.log(`\n=== ${title} ===`);
}

async function main() {
  const safeBaseUrl = assertSafeApiBaseUrl(baseUrl);
  const terraformFiles = loadTerraformSampleSafely(SAMPLE_DIR);

  const scanRequest = {
    terraform_files: terraformFiles,
    severity_threshold: severityThreshold,
    include_remediation_diffs: true,
    sign_receipt: true,
  };

  if (dryRun) {
    console.log(JSON.stringify({
      mode: 'dry_run',
      endpoint: `${safeBaseUrl}/v1/cloudcut/terraform/scan`,
      files_loaded: terraformFiles.map((f) => ({ path: f.path, bytes: Buffer.byteLength(f.content, 'utf8') })),
      severity_threshold: severityThreshold,
      include_remediation_diffs: true,
      sign_receipt: true,
      next_step: 'Set DEXMOND_API_KEY and re-run without --dry-run to execute the live multi-cloud scan.',
    }, null, 2));
    return;
  }

  if (!apiKey) {
    console.error('Error: DEXMOND_API_KEY environment variable is required (or pass --dry-run to inspect the loaded payload).');
    process.exit(1);
  }

  const authHeaders = {
    'X-API-Key': apiKey,
    'Content-Type': 'application/json',
  };

  // 1. Scan multi-file Terraform project via POST /v1/cloudcut/terraform/scan
  const scan = await requestJson(`${safeBaseUrl}/v1/cloudcut/terraform/scan`, {
    method: 'POST',
    headers: authHeaders,
    body: scanRequest,
  });

  printSection('1. CloudCut Terraform Scan Summary');
  console.log(`Scan ID:            ${scan.scan_id}`);
  console.log(`Engine:             ${scan.engine || 'dexmond-cloudcut-terraform-v2'}`);
  console.log(`Files Scanned:      ${(scan.project_summary?.files_scanned || []).map((f) => `${f.path} (${f.format})`).join(', ')}`);
  console.log(`Providers Detected: ${(scan.project_summary?.providers_detected || []).join(', ') || 'none'}`);
  console.log(`Resources:          ${scan.project_summary?.active_resources_count ?? 0} active, ${scan.project_summary?.disabled_resources_count ?? 0} disabled (count = 0 suppressed)`);
  console.log(`Findings:           ${scan.summary?.total_findings ?? 0} total (${JSON.stringify(scan.summary?.by_severity || {})})`);
  console.log(`Threshold Exceeded: ${Boolean(scan.summary?.threshold_exceeded)} (threshold=${scan.summary?.severity_threshold || severityThreshold})`);

  // 2. Structured multi-cloud security findings
  printSection(`2. Structured Findings (${(scan.findings || []).length})`);
  for (const f of scan.findings || []) {
    const standards = [
      ...(f.standards?.cis || []),
      ...(f.standards?.nist_800_53 || []),
      ...(f.standards?.owasp || []),
    ].slice(0, 3).join(', ');
    console.log(`- [${String(f.severity || 'unknown').toUpperCase()}] ${f.rule_id} (${f.provider}) ${f.resource} @ ${f.file}:${f.line}`);
    console.log(`  ${f.title}${standards ? ` | ${standards}` : ''}`);
    if (f.attack_path_explanation) {
      console.log(`  Path: ${f.attack_path_explanation}`);
    }
  }

  // 3. Attack paths & minimum-cost remediation cut
  const apa = scan.attack_path_analysis || {};
  const topPaths = apa.attack_paths?.top_paths || [];
  const minCutFixes = apa.remediation_plan?.fixes || [];
  printSection(`3. Attack Paths (${apa.attack_paths?.total_found ?? 0} active) & Min-Cut Proof`);
  for (const p of topPaths.slice(0, 5)) {
    console.log(`- (${p.hops}-hop, risk=${p.risk_score}) ${(p.nodes || []).join(' -> ')}`);
  }
  console.log(`Min-Cut Fixes (${minCutFixes.length}): ${minCutFixes.map((fx) => fx.edge_id || fx.action || fx.id).join(', ') || 'none'}`);
  console.log(`Zero Attack Paths Proven (Independent BFS): ${Boolean(apa.verification_proof?.zero_attack_paths_proven)}`);

  // 4. In-memory re-scan verified unified diffs
  const remediations = scan.remediations || [];
  printSection(`4. Re-Scan Verified Unified Diffs (${remediations.length})`);
  for (const r of remediations.slice(0, 5)) {
    console.log(`- ${r.rule_id} on ${r.resource} (${r.file}:${r.line}) | rescan_verified=${Boolean(r.rescan_verified)} (${r.rescan_note || 'n/a'})`);
    if (r.unified_diff) {
      console.log(r.unified_diff.trimEnd());
    }
  }
  if (remediations.length > 5) {
    console.log(`... and ${remediations.length - 5} additional remediation diff(s).`);
  }

  // 5. Explicit unresolved assumptions
  const assumptions = scan.unresolved_assumptions || [];
  printSection(`5. Unresolved Assumptions (${assumptions.length})`);
  if (assumptions.length === 0) {
    console.log('None — all static expressions resolved.');
  } else {
    for (const u of assumptions) {
      console.log(`- ${u.file}:${u.line} (${u.resource || 'project'}${u.attribute ? `.${u.attribute}` : ''}): ${u.expression} [${u.reason}]`);
    }
  }

  // 6. Tenant-isolated retrieval via GET /v1/cloudcut/scans/:scanId
  printSection('6. Tenant-Isolated Scan Retrieval (GET /v1/cloudcut/scans/:scanId)');
  const stored = await requestJson(`${safeBaseUrl}/v1/cloudcut/scans/${encodeURIComponent(scan.scan_id)}`, {
    method: 'GET',
    headers: { 'X-API-Key': apiKey },
  });
  if (stored.scan_id !== scan.scan_id) {
    throw new Error(`Retrieved scan_id mismatch: expected ${scan.scan_id}, got ${stored.scan_id}`);
  }
  console.log(`Verified stored scan retrieval: scan_id=${stored.scan_id}, status=${stored.status}, created_at=${stored.created_at}`);

  // 7. Cryptographic receipt verification via POST /v1/proof/verify (FIPS-204 ML-DSA-65 + Ed25519)
  printSection('7. ML-DSA-65 Proof Receipt Verification (POST /v1/proof/verify)');
  if (!scan.proof_receipt) {
    throw new Error('Expected proof_receipt in scan response when sign_receipt: true was requested.');
  }
  const verify = await requestJson(`${safeBaseUrl}/v1/proof/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: { receipt: scan.proof_receipt },
  });
  console.log(`Receipt ID:              ${scan.proof_receipt.receipt_id || 'n/a'}`);
  console.log(`Signature Valid:         ${Boolean(verify.valid)}`);
  console.log(`Gateway Issuer Trusted:  ${Boolean(verify.issuer_trusted_by_gateway)}`);
  if (!verify.valid) {
    throw new Error('ML-DSA-65 proof receipt verification failed.');
  }

  if (scan.compliance_disclaimer) {
    printSection('Compliance Notice');
    console.log(scan.compliance_disclaimer);
  }
}

main().catch((err) => {
  console.error(`CloudCut scan failed: ${redactPossibleKey(err.message, apiKey)}`);
  process.exit(1);
});
