#!/usr/bin/env node
/**
 * scripts/verify_collections.mjs
 *
 * Pure Node stdlib validator (Node 20+ / Node 24+, zero npm dependencies) for the
 * Dexmond Unified API Postman v2.1, Insomnia v4, and Bruno collections.
 *
 * Validates:
 *   1. Valid Postman v2.1 JSON schema & folder/request structure
 *   2. Valid Insomnia v4 _type:"export" JSON structure & environments
 *   3. Valid Bruno v1 collection (bruno.json, Production.bru, all .bru request files & body:json)
 *   4. Coverage: >= 66 unique OpenAPI paths (>= 77 operations), all 4 native BYOK providers
 *      (/v1/openai/*, /v1/anthropic/*, /v1/gemini/*, SpaceXSI I-11..I-20), /mcp, and all 43 services
 *   5. Security: zero hardcoded secrets, zero internal vault references, zero enabled standing
 *      X-Dexmond-Confirm-Action approval headers
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

if (typeof net.setDefaultAutoSelectFamilyAttemptTimeout === 'function') {
  net.setDefaultAutoSelectFamilyAttemptTimeout(5000);
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const COLLECTIONS_DIR = path.join(ROOT, 'collections');
const POSTMAN_FILE = path.join(COLLECTIONS_DIR, 'dexmond-unified-api.postman_collection.json');
const INSOMNIA_FILE = path.join(COLLECTIONS_DIR, 'dexmond-unified-api.insomnia.json');
const BRUNO_DIR = path.join(COLLECTIONS_DIR, 'bruno');
const README_FILE = path.join(COLLECTIONS_DIR, 'README.md');

const EXPECTED_ENV_VARS = [
  'BASE_URL',
  'DEXMOND_API_KEY',
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'GEMINI_API_KEY',
  'XAI_API_KEY',
];

const SPACEXSI_IDS = [
  'I-11',
  'I-12',
  'I-13',
  'I-14',
  'I-15',
  'I-16',
  'I-17',
  'I-18',
  'I-19',
  'I-20',
];

function walkFiles(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

function normalizePathFromUrl(rawUrl) {
  let cleaned = String(rawUrl)
    .replace(/\{\{\s*(?:_\.)?BASE_URL\s*\}\}/g, '')
    .split('?')[0]
    .trim();
  if (!cleaned.startsWith('/')) cleaned = `/${cleaned}`;
  // Normalize :param -> {param}
  cleaned = cleaned.replace(/\/:([A-Za-z0-9_]+)/g, '/{$1}');
  return cleaned;
}

function checkSecurityScan(files) {
  // Construct secret prefix detectors without literal false-positive examples
  const forbiddenPatterns = [
    { name: 'OpenAI/provider sk- secret', re: /\bsk-[A-Za-z0-9_-]{8,}/g },
    { name: 'Google AIza secret', re: /\bAIza[A-Za-z0-9_-]{8,}/g },
    { name: 'AQ. provider token', re: /\bAQ\.[A-Za-z0-9_-]{6,}/g },
    { name: 'xAI key', re: /\bxai-[A-Za-z0-9_-]{8,}/g },
    { name: 'Dexmond live key (dx_live_)', re: /\bdx_live_[A-Za-z0-9_-]+/g },
    { name: 'Dexmond live key (dxk_live_)', re: /\bdxk_live_[A-Za-z0-9_-]+/g },
    { name: 'Internal vault mention', re: /dexvault/gi },
    { name: 'Enabled standing confirm header', re: /(?:^|\n)\s*X-Dexmond-Confirm-Action\s*:\s*true\b/gi },
  ];

  for (const file of files) {
    const rel = path.relative(ROOT, file);
    const text = fs.readFileSync(file, 'utf8');
    for (const pat of forbiddenPatterns) {
      const m = text.match(pat.re);
      assert.equal(
        m,
        null,
        `SECURITY FAIL (${pat.name}) in ${rel}: matched ${JSON.stringify(m?.slice(0, 3))}`
      );
    }
  }
}

function verifyPostman() {
  assert.ok(fs.existsSync(POSTMAN_FILE), 'Missing Postman collection file');
  const doc = JSON.parse(fs.readFileSync(POSTMAN_FILE, 'utf8'));

  assert.equal(
    doc.info?.schema,
    'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
    'Invalid Postman v2.1 schema URL'
  );
  assert.ok(doc.info?.name && doc.info?._postman_id, 'Missing Postman info.name or _postman_id');

  const varMap = new Map((doc.variable || []).map((v) => [v.key, v.value]));
  for (const k of EXPECTED_ENV_VARS) {
    assert.ok(varMap.has(k), `Postman missing variable: ${k}`);
  }
  assert.equal(varMap.get('BASE_URL'), 'https://api.dexmond.com', 'Postman BASE_URL must default to https://api.dexmond.com');
  for (const k of EXPECTED_ENV_VARS.filter((x) => x !== 'BASE_URL')) {
    assert.equal(varMap.get(k), '', `Postman secret variable ${k} must be empty by default`);
  }

  const paths = new Set();
  const operations = new Set();
  const executeServices = new Set();
  let totalRequests = 0;

  function visit(items) {
    for (const it of items || []) {
      if (Array.isArray(it.item)) {
        visit(it.item);
        continue;
      }
      totalRequests++;
      assert.ok(it.request?.method && it.request?.url?.raw, `Invalid Postman request: ${it.name}`);
      const p = normalizePathFromUrl(it.request.url.raw);
      paths.add(p);
      operations.add(`${it.request.method.toUpperCase()} ${p}`);

      for (const h of it.request.header || []) {
        if (String(h.key).toLowerCase() === 'x-dexmond-confirm-action') {
          assert.equal(h.disabled, true, `Postman confirm header MUST be disabled on ${it.name}`);
          assert.notEqual(
            String(h.value).toLowerCase(),
            'true',
            `Postman confirm header value MUST NOT default to true on ${it.name}`
          );
        }
      }

      if (it.request.body?.mode === 'raw' && it.request.body.raw) {
        const parsedBody = JSON.parse(it.request.body.raw);
        if (p === '/v1/execute' && parsedBody.service) {
          executeServices.add(parsedBody.service);
        }
      }
    }
  }

  visit(doc.item);

  assert.ok(paths.size >= 66, `Postman covers only ${paths.size} paths (expected >= 66)`);
  assert.ok(operations.size >= 77, `Postman covers only ${operations.size} operations (expected >= 77)`);
  assert.ok(executeServices.size >= 43, `Postman covers only ${executeServices.size} /v1/execute services (expected >= 43)`);
  assertProviderCoverage('Postman', paths, executeServices);

  return {
    totalRequests,
    uniquePaths: paths.size,
    uniqueOperations: operations.size,
    executeServices: executeServices.size,
    paths,
    operations,
  };
}

function verifyInsomnia() {
  assert.ok(fs.existsSync(INSOMNIA_FILE), 'Missing Insomnia collection file');
  const doc = JSON.parse(fs.readFileSync(INSOMNIA_FILE, 'utf8'));

  assert.equal(doc._type, 'export', 'Insomnia _type must be "export"');
  assert.equal(doc.__export_format, 4, 'Insomnia __export_format must be 4');
  assert.ok(Array.isArray(doc.resources) && doc.resources.length > 0, 'Insomnia resources array missing');

  const workspaces = doc.resources.filter((r) => r._type === 'workspace');
  const envs = doc.resources.filter((r) => r._type === 'environment');
  const groups = doc.resources.filter((r) => r._type === 'request_group');
  const requests = doc.resources.filter((r) => r._type === 'request');

  assert.equal(workspaces.length, 1, 'Expected 1 Insomnia workspace');
  assert.ok(envs.length >= 1, 'Expected at least 1 Insomnia environment');
  assert.ok(groups.length >= 9, `Expected >= 9 Insomnia folders, got ${groups.length}`);

  const baseEnv = envs.find((e) => e.parentId === workspaces[0]._id);
  assert.ok(baseEnv, 'Missing Insomnia Base Environment');
  for (const k of EXPECTED_ENV_VARS) {
    assert.ok(Object.prototype.hasOwnProperty.call(baseEnv.data || {}, k), `Insomnia missing env var: ${k}`);
  }
  assert.equal(baseEnv.data.BASE_URL, 'https://api.dexmond.com');
  for (const k of EXPECTED_ENV_VARS.filter((x) => x !== 'BASE_URL')) {
    assert.equal(baseEnv.data[k], '', `Insomnia secret env var ${k} must be empty by default`);
  }

  const paths = new Set();
  const operations = new Set();
  const executeServices = new Set();

  for (const req of requests) {
    assert.ok(req.method && req.url, `Invalid Insomnia request: ${req.name}`);
    const p = normalizePathFromUrl(req.url);
    paths.add(p);
    operations.add(`${req.method.toUpperCase()} ${p}`);

    for (const h of req.headers || []) {
      if (String(h.name).toLowerCase() === 'x-dexmond-confirm-action') {
        assert.equal(h.disabled, true, `Insomnia confirm header MUST be disabled on ${req.name}`);
        assert.notEqual(
          String(h.value).toLowerCase(),
          'true',
          `Insomnia confirm header value MUST NOT default to true on ${req.name}`
        );
      }
    }

    if (req.body?.mimeType === 'application/json' && req.body.text) {
      const parsedBody = JSON.parse(req.body.text);
      if (p === '/v1/execute' && parsedBody.service) {
        executeServices.add(parsedBody.service);
      }
    }
  }

  assert.ok(paths.size >= 66, `Insomnia covers only ${paths.size} paths (expected >= 66)`);
  assert.ok(operations.size >= 77, `Insomnia covers only ${operations.size} operations (expected >= 77)`);
  assert.ok(executeServices.size >= 43, `Insomnia covers only ${executeServices.size} /v1/execute services (expected >= 43)`);
  assertProviderCoverage('Insomnia', paths, executeServices);

  return {
    totalRequests: requests.length,
    uniquePaths: paths.size,
    uniqueOperations: operations.size,
    executeServices: executeServices.size,
    paths,
    operations,
  };
}

function parseBrunoBlock(content, blockName) {
  const re = new RegExp(`^${blockName.replace(':', '\\:')}\\s*\\{\\n([\\s\\S]*?)\\n\\}`, 'm');
  const m = content.match(re);
  return m ? m[1] : null;
}

function verifyBruno() {
  const brunoJsonPath = path.join(BRUNO_DIR, 'bruno.json');
  const prodEnvPath = path.join(BRUNO_DIR, 'environments', 'Production.bru');
  assert.ok(fs.existsSync(brunoJsonPath), 'Missing collections/bruno/bruno.json');
  assert.ok(fs.existsSync(prodEnvPath), 'Missing collections/bruno/environments/Production.bru');

  const brunoMeta = JSON.parse(fs.readFileSync(brunoJsonPath, 'utf8'));
  assert.equal(brunoMeta.version, '1');
  assert.equal(brunoMeta.type, 'collection');

  const prodEnvText = fs.readFileSync(prodEnvPath, 'utf8');
  assert.ok(prodEnvText.includes('BASE_URL: https://api.dexmond.com'), 'Bruno Production.bru missing BASE_URL');
  for (const k of EXPECTED_ENV_VARS.filter((x) => x !== 'BASE_URL')) {
    assert.ok(prodEnvText.includes(k), `Bruno Production.bru missing secret var ${k}`);
  }

  const allFiles = walkFiles(BRUNO_DIR).filter(
    (f) => f.endsWith('.bru') && !f.endsWith('collection.bru') && !f.endsWith('folder.bru') && !f.includes(`${path.sep}environments${path.sep}`)
  );
  assert.ok(allFiles.length >= 77, `Expected >= 77 Bruno request files, got ${allFiles.length}`);

  const paths = new Set();
  const operations = new Set();
  const spacexsiServices = new Set();

  for (const file of allFiles) {
    const rel = path.relative(BRUNO_DIR, file);
    const text = fs.readFileSync(file, 'utf8');

    const metaBlock = parseBrunoBlock(text, 'meta');
    assert.ok(metaBlock && /name:\s*.+/.test(metaBlock) && /type:\s*http/.test(metaBlock), `Invalid meta block in ${rel}`);

    const methodMatch = text.match(/^(get|post|put|patch|delete|head|options)\s*\{\n([\s\S]*?)\n\}/m);
    assert.ok(methodMatch, `Missing HTTP method block in ${rel}`);
    const method = methodMatch[1].toUpperCase();
    const urlMatch = methodMatch[2].match(/^\s*url:\s*(.+)$/m);
    assert.ok(urlMatch, `Missing url in ${rel}`);

    const p = normalizePathFromUrl(urlMatch[1]);
    paths.add(p);
    operations.add(`${method} ${p}`);

    // Verify disabled confirm header in Bruno (~ prefix)
    const headersBlock = parseBrunoBlock(text, 'headers');
    if (headersBlock) {
      for (const line of headersBlock.split('\n')) {
        const trimmed = line.trim();
        if (/^x-dexmond-confirm-action\s*:/i.test(trimmed)) {
          assert.fail(`Bruno confirm header MUST be disabled (~prefix) in ${rel}`);
        }
      }
    }

    const bodyJsonBlock = parseBrunoBlock(text, 'body:json');
    if (bodyJsonBlock !== null) {
      const parsed = JSON.parse(bodyJsonBlock);
      if (p === '/v1/execute' && parsed.service) {
        spacexsiServices.add(parsed.service);
      }
    }
  }

  assert.ok(paths.size >= 66, `Bruno covers only ${paths.size} paths (expected >= 66)`);
  assert.ok(operations.size >= 77, `Bruno covers only ${operations.size} operations (expected >= 77)`);
  assertProviderCoverage('Bruno', paths, spacexsiServices);

  return {
    totalRequests: allFiles.length,
    uniquePaths: paths.size,
    uniqueOperations: operations.size,
    spacexsiServices: spacexsiServices.size,
    paths,
    operations,
  };
}

function assertProviderCoverage(label, paths, executeServices) {
  assert.ok([...paths].some((p) => p.startsWith('/v1/openai/')), `${label} missing /v1/openai/*`);
  assert.ok(paths.has('/v1/openai/responses'), `${label} missing /v1/openai/responses`);
  assert.ok(paths.has('/v1/shield/responses'), `${label} missing /v1/shield/responses`);
  assert.ok(paths.has('/v1/anthropic/messages'), `${label} missing /v1/anthropic/messages`);
  assert.ok(paths.has('/v1/anthropic/messages/count_tokens'), `${label} missing /v1/anthropic/messages/count_tokens`);
  assert.ok(paths.has('/v1/gemini/generate'), `${label} missing /v1/gemini/generate`);
  assert.ok(paths.has('/v1/gemini/embeddings'), `${label} missing /v1/gemini/embeddings`);
  assert.ok(paths.has('/mcp'), `${label} missing /mcp`);
  for (const id of SPACEXSI_IDS) {
    assert.ok(executeServices.has(id), `${label} missing SpaceXSI Grok service ${id}`);
  }
}

async function verifyAgainstLiveSpec(postman, insomnia, bruno) {
  const res = await fetch('https://api.dexmond.com/v1/openapi.json');
  assert.equal(res.status, 200, 'Live /v1/openapi.json returned non-200');
  const openapi = await res.json();
  const livePaths = Object.keys(openapi.paths || {});
  for (const lp of livePaths) {
    assert.ok(postman.paths.has(lp), `Postman missing live OpenAPI path: ${lp}`);
    assert.ok(insomnia.paths.has(lp), `Insomnia missing live OpenAPI path: ${lp}`);
    assert.ok(bruno.paths.has(lp), `Bruno missing live OpenAPI path: ${lp}`);
  }
  return livePaths.length;
}

async function main() {
  assert.ok(fs.existsSync(README_FILE), 'Missing collections/README.md');
  const allCollectionFiles = walkFiles(COLLECTIONS_DIR);
  checkSecurityScan(allCollectionFiles);

  const postman = verifyPostman();
  const insomnia = verifyInsomnia();
  const bruno = verifyBruno();

  let liveVerifiedPaths = null;
  if (process.argv.includes('--live')) {
    liveVerifiedPaths = await verifyAgainstLiveSpec(postman, insomnia, bruno);
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        security_scan_files: allCollectionFiles.length,
        postman: {
          requests: postman.totalRequests,
          unique_paths: postman.uniquePaths,
          unique_operations: postman.uniqueOperations,
          execute_services: postman.executeServices,
        },
        insomnia: {
          requests: insomnia.totalRequests,
          unique_paths: insomnia.uniquePaths,
          unique_operations: insomnia.uniqueOperations,
          execute_services: insomnia.executeServices,
        },
        bruno: {
          request_files: bruno.totalRequests,
          unique_paths: bruno.uniquePaths,
          unique_operations: bruno.uniqueOperations,
          spacexsi_services: bruno.spacexsiServices,
        },
        ...(liveVerifiedPaths !== null ? { live_openapi_paths_matched: liveVerifiedPaths } : {}),
      },
      null,
      2
    )
  );
  console.log('\nALL COLLECTION CHECKS PASSED.');
}

main().catch((err) => {
  console.error('Collection verification FAILED:', err);
  process.exit(1);
});
