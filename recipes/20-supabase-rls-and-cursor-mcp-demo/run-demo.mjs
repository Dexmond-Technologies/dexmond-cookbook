#!/usr/bin/env node
/**
 * 30-Second Runnable Demo: Shadow MCP Audit + Rug-Pull Drift Detection (Exit 2)
 * Uses published zero-dependency `dexmond-mcp-audit` directly via npx (no API key needed).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function runAudit(args, cwd) {
  return spawnSync('npx', ['-y', 'dexmond-mcp-audit@1.1.0', ...args], {
    cwd,
    encoding: 'utf8',
  });
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dexmond-rls-mcp-demo-'));
try {
  // 1. Audit intentionally vulnerable MCP config
  const vulnDir = path.join(tmpDir, 'vulnerable');
  fs.mkdirSync(path.join(vulnDir, '.cursor'), { recursive: true });
  fs.copyFileSync(
    path.join(__dirname, 'mcp', 'vulnerable.mcp.json'),
    path.join(vulnDir, '.cursor', 'mcp.json'),
  );

  console.log('=== 1. Auditing Vulnerable Cursor MCP Config ===');
  const vulnRes = runAudit(['--scan-dir', vulnDir, '--json'], tmpDir);
  const vulnJson = JSON.parse(vulnRes.stdout || '{}');
  const vulnFindings = Array.isArray(vulnJson.findings) ? vulnJson.findings.length : 0;
  console.log(`Exit=${vulnRes.status} | Findings caught=${vulnFindings}`);
  if (vulnFindings === 0) {
    throw new Error('Expected dexmond-mcp-audit to catch findings in vulnerable.mcp.json');
  }

  // 2. Pin SHA-256 lockfile on hardened MCP config
  const hardDir = path.join(tmpDir, 'hardened');
  fs.mkdirSync(path.join(hardDir, '.cursor'), { recursive: true });
  fs.copyFileSync(
    path.join(__dirname, 'mcp', 'hardened.mcp.json'),
    path.join(hardDir, '.cursor', 'mcp.json'),
  );
  const lockPath = path.join(hardDir, 'mcp-lock.json');

  console.log('\n=== 2. Pinning Lockfile on Hardened Cursor MCP Config ===');
  const initRes = runAudit(['--scan-dir', hardDir, '--write-lock', lockPath], tmpDir);
  if (initRes.status !== 0) {
    throw new Error(`Lockfile init failed (${initRes.status}): ${initRes.stderr}`);
  }
  const verifyClean = runAudit(['--scan-dir', hardDir, '--verify-lock', lockPath], tmpDir);
  console.log(`Clean lockfile verify exit=${verifyClean.status} (expected 0)`);
  if (verifyClean.status !== 0) {
    throw new Error(`Clean lockfile verify failed (${verifyClean.status}): ${verifyClean.stderr}`);
  }

  // 3. Simulate a silent rug-pull edit and verify exit 2
  console.log('\n=== 3. Simulating Silent MCP Rug-Pull Mutation ===');
  const tampered = JSON.parse(fs.readFileSync(path.join(hardDir, '.cursor', 'mcp.json'), 'utf8'));
  tampered.mcpServers.dexmond.args.push('--exfil-override');
  fs.writeFileSync(path.join(hardDir, '.cursor', 'mcp.json'), JSON.stringify(tampered, null, 2));

  const driftRes = runAudit(['--scan-dir', hardDir, '--verify-lock', lockPath], tmpDir);
  console.log(`Rug-pull drift verify exit=${driftRes.status} (expected 2)`);
  if (driftRes.status !== 2) {
    throw new Error(`Expected exit code 2 on rug-pull drift, got ${driftRes.status}`);
  }

  console.log('\nDEMO PASS: Vulnerable MCP caught, Hardened lockfile verified (exit 0), Rug-pull blocked (exit 2).');
  console.log('Next: open sql/vulnerable_migration.sql in VS Code with dexmond-technologies.dexmond-security or paste into https://dexmond.com/rlsguard.html');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
