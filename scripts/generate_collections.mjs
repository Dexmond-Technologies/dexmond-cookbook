#!/usr/bin/env node
/**
 * scripts/generate_collections.mjs
 *
 * Pure Node stdlib generator (Node 20+ / Node 24+, zero npm dependencies) that reads the
 * live Dexmond Unified API OpenAPI 3.1 spec (/v1/openapi.json) and service catalog (/v1/catalog)
 * — or optional local snapshot files via --openapi / --catalog — and deterministically produces:
 *
 *   1. collections/dexmond-unified-api.postman_collection.json  (Postman Collection v2.1.0)
 *   2. collections/dexmond-unified-api.insomnia.json            (Insomnia v4 export)
 *   3. collections/bruno/                                       (Bruno v1 collection + Production env)
 *   4. collections/README.md                                    (1-click import & BYOK header guide)
 *
 * Security guarantees:
 *   - ZERO hardcoded secrets or API keys (environment template variables only).
 *   - NEVER enables standing approval headers (X-Dexmond-Confirm-Action is always disabled/opt-in).
 *   - Deterministic IDs & timestamps so re-running against an unchanged spec produces clean diffs.
 */
import crypto from 'node:crypto';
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
const BRUNO_DIR = path.join(COLLECTIONS_DIR, 'bruno');
const DEFAULT_BASE_URL = 'https://api.dexmond.com';
const DETERMINISTIC_EXPORT_DATE = '2026-01-01T00:00:00.000Z';
const DETERMINISTIC_EPOCH_MS = 1767225600000;

const ENV_VARS = [
  {
    key: 'BASE_URL',
    value: DEFAULT_BASE_URL,
    secret: false,
    description: 'Dexmond Unified Commercial API base URL (default: https://api.dexmond.com).',
  },
  {
    key: 'DEXMOND_API_KEY',
    value: '',
    secret: true,
    description: 'Your Dexmond Unified API key (sent via X-Dexmond-Key or Authorization: Bearer header).',
  },
  {
    key: 'OPENAI_API_KEY',
    value: '',
    secret: true,
    description: 'Your BYOK OpenAI API key (sent strictly in X-OpenAI-Key / X-Provider-Key header; zero server retention).',
  },
  {
    key: 'ANTHROPIC_API_KEY',
    value: '',
    secret: true,
    description: 'Your BYOK Anthropic Claude API key (sent strictly in X-Anthropic-Key header; zero server retention).',
  },
  {
    key: 'GEMINI_API_KEY',
    value: '',
    secret: true,
    description: 'Your BYOK Google Gemini API key (sent via X-Gemini-Key -> upstream x-goog-api-key header only; never query string).',
  },
  {
    key: 'XAI_API_KEY',
    value: '',
    secret: true,
    description: 'Your BYOK SpaceXSI / xAI API key (sent strictly in X-XAI-Key header; store: false enforced).',
  },
];

const CONFIRM_ACTION_HEADER = {
  key: 'X-Dexmond-Confirm-Action',
  value: 'OPT_IN_AFTER_HUMAN_REVIEW',
  disabled: true,
  description:
    'Disabled by default for safety. Never leave enabled as a standing approval; only enable and set to true for a single explicitly human-approved destructive or high-cost operation.',
};

function parseArgs(argv) {
  const args = { baseUrl: DEFAULT_BASE_URL, openapiPath: null, catalogPath: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--base-url' && argv[i + 1]) args.baseUrl = argv[++i].replace(/\/+$/, '');
    else if (a === '--openapi' && argv[i + 1]) args.openapiPath = argv[++i];
    else if (a === '--catalog' && argv[i + 1]) args.catalogPath = argv[++i];
  }
  return args;
}

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'dexmond-cookbook-collection-generator/1.0' },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  return res.json();
}

function deterministicUuid(seed) {
  const hex = crypto.createHash('sha256').update(seed).digest('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}

function deterministicId(prefix, seed) {
  const hex = crypto.createHash('sha256').update(`${prefix}:${seed}`).digest('hex').slice(0, 16);
  return `${prefix}_${hex}`;
}

function slugifyFileName(str) {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

/**
 * Folder definitions in display order.
 */
const FOLDER_DEFS = [
  {
    id: '01-discovery-health',
    name: '01 - Discovery & Health',
    description:
      'Public discovery, OpenAPI 3.1 spec, operational modules, model-agnostic tool schemas, and Zero-Leak local cluster inference.',
  },
  {
    id: '02-openai-byok',
    name: '02 - OpenAI BYOK (I-21..I-26)',
    description:
      'Native OpenAI Responses, Conversations, Images, Audio, Realtime ephemeral sessions, Embeddings, Moderation, Files, Vector Stores, Batches, Fine-Tuning, Evals, and Containers (BYOK via X-OpenAI-Key).',
  },
  {
    id: '03-anthropic-claude-byok',
    name: '03 - Anthropic Claude BYOK (I-27..I-28)',
    description:
      'Anthropic Claude Messages API (sync & SSE stream) and token counter (BYOK-only via X-Anthropic-Key with GDPR Art. 49 transfer_consent).',
  },
  {
    id: '04-google-gemini-byok',
    name: '04 - Google Gemini BYOK (I-29..I-30)',
    description:
      'Google Gemini GenerateContent (sync & SSE stream) and Vector Embeddings (BYOK-only via X-Gemini-Key -> upstream x-goog-api-key header only).',
  },
  {
    id: '05-spacexsi-grok-byok',
    name: '05 - SpaceXSI Grok BYOK (I-11..I-20)',
    description:
      'All 10 SpaceXSI / xAI Grok BYOK connectors (I-11..I-20) via POST /v1/execute with X-XAI-Key header and store: false enforcement.',
  },
  {
    id: '06-eu-sovereign-shield',
    name: '06 - EU Sovereign Shield',
    description:
      'EU-resident (AWS eu-north-1) zero-retention AI PII-redacting Shield proxies for OpenAI SDK drop-in chat, Responses API, and Transparent MCP Security Gateway.',
  },
  {
    id: '07-streamable-http-mcp',
    name: '07 - Streamable-HTTP MCP',
    description:
      'Zero-install stateless Streamable-HTTP MCP Server (POST /mcp, JSON-RPC 2.0) plus signed MCP security scorecards and SVG trust badges.',
  },
  {
    id: '08-unified-execute-jobs',
    name: '08 - Unified Execute & Jobs',
    description:
      'Unified /v1/execute gateway (with ready-to-run examples for all 43 live services), atomic pipelines, async jobs, signed outbound webhooks, and HTTP 402 x402 deterministic verifiers.',
  },
  {
    id: '09-billing-proof-keys',
    name: '09 - Billing & Proof Keys',
    description:
      'Hybrid Ed25519 + NIST FIPS-204 ML-DSA-65 cryptographic proof receipts, subscription plans, credit usage/analytics, scoped child API keys, and Stripe billing flows.',
  },
];

function classifyPath(apiPath) {
  if (
    apiPath === '/v1/health' ||
    apiPath === '/v1/catalog' ||
    apiPath === '/v1/modules' ||
    apiPath === '/v1/tools' ||
    apiPath === '/v1/openapi.json' ||
    apiPath === '/v1/models' ||
    apiPath === '/v1/chat/completions'
  ) {
    return '01-discovery-health';
  }
  if (apiPath.startsWith('/v1/openai/')) {
    return '02-openai-byok';
  }
  if (apiPath.startsWith('/v1/anthropic/')) {
    return '03-anthropic-claude-byok';
  }
  if (apiPath.startsWith('/v1/gemini/')) {
    return '04-google-gemini-byok';
  }
  if (
    apiPath === '/v1/shield/chat/completions' ||
    apiPath === '/v1/shield/responses' ||
    apiPath === '/v1/shield/mcp' ||
    apiPath === '/v1/proxy/chat/completions'
  ) {
    return '06-eu-sovereign-shield';
  }
  if (apiPath === '/mcp' || apiPath.startsWith('/v1/mcp/')) {
    return '07-streamable-http-mcp';
  }
  if (
    apiPath.startsWith('/v1/execute') ||
    apiPath.startsWith('/v1/jobs') ||
    apiPath.startsWith('/v1/webhooks') ||
    apiPath.startsWith('/v1/x402/')
  ) {
    return '08-unified-execute-jobs';
  }
  if (apiPath.startsWith('/v1/billing/') || apiPath.startsWith('/v1/proof/')) {
    return '09-billing-proof-keys';
  }
  return '08-unified-execute-jobs';
}

/**
 * Curated, realistic, secret-free example payloads for every catalog service (all 43 services).
 */
function buildServiceParams(service) {
  const id = service.id;
  const map = {
    'B-01': {
      text: 'Customer Alice Example (alice@acme.eu), IBAN IE29AIBK93115212345678, requested invoice update.',
      action: 'redact',
    },
    'B-02': {
      operation: 'digest',
      digest_algorithm: 'sha256',
      data: 'dexmond-unified-api-integrity-check',
    },
    'B-03': {
      listing_text: 'README.md 1024\nsrc/index.js 4096\npackage.json 512',
    },
    'B-04': {
      operation: 'create',
      passphrase: 'replace-with-runtime-passphrase',
      files: [{ name: 'notes.txt', content: 'Encrypted portable vault demo payload.' }],
    },
    'B-05': {
      domains: ['api.dexmond.com', 'example.org'],
      flows: [{ src_ip: '198.51.100.10', dst_ip: '203.0.113.5', dst_port: 443, protocol: 'tcp', bytes: 2048 }],
    },
    'B-06': {
      sql: 'SELECT id, created_at, status FROM public.audit_events WHERE tenant_id = $1 LIMIT 25;',
      dialect: 'postgres',
      policy: 'read_only',
    },
    'B-10': {
      text: 'Our EU-hosted security gateway processes payloads strictly in memory and issues signed verification receipts.',
    },
    'B-11': {
      model: 'dexmond-fast',
      dexmond_dlp: 'redact',
      max_tokens: 128,
      messages: [
        { role: 'system', content: 'You are a concise EU security engineer.' },
        { role: 'user', content: 'Summarize why in-memory DLP scanning helps GDPR compliance in two sentences.' },
      ],
    },
    'B-12': {
      target_environment: 'simulation',
      manifest: {
        release_id: 'pilot-sim-2026-01',
        firmware_version: '1.4.0',
        checks_passed: ['geofence', 'failsafe', 'battery_margin'],
      },
    },
    'B-13': {
      filename: 'sample-app.apk',
      apk_b64: 'UEsDBAoAAAAAAIdbWV0YS1pbmY=',
    },
    'B-14': {
      tools: [
        {
          name: 'read_status',
          description: 'Read public platform health status.',
          inputSchema: { type: 'object', properties: {}, additionalProperties: false },
          annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        },
      ],
    },
    'I-01': {
      filename: 'sample.txt',
      encoding: 'utf8',
      content: 'Benign sample file content for MIE static inspection.',
    },
    'I-02': {
      files: [
        {
          path: 'package.json',
          content: '{"name":"demo-service","version":"1.0.0","dependencies":{}}',
        },
      ],
    },
    'I-03': {
      prompt: 'Compare stateless Streamable-HTTP MCP versus stdio MCP for cloud CI pipelines in three bullets.',
      mode: 'concise',
      transfer_consent: ['openai'],
    },
    'I-04': {
      files: [
        { path: 'src/app.mjs', content: 'export function health() { return { ok: true }; }' },
        { path: 'src/index.mjs', content: 'import { health } from "./app.mjs"; console.log(health());' },
      ],
      focal_paths: ['src/app.mjs'],
      token_budget: 2048,
    },
    'I-05': {
      waypoints: [
        { lat: 53.3498, lon: -6.2603, alt_m: 35 },
        { lat: 53.3505, lon: -6.2591, alt_m: 40 },
      ],
      geofence: { max_alt_m: 120, radius_m: 500 },
      battery: { reserve_pct: 25 },
      failsafes: { rtl_enabled: true },
    },
    'I-06': {
      start: { x: 0, y: 0, z: 20 },
      goal: { x: 100, y: 80, z: 30 },
      obstacles: [{ x: 50, y: 40, z: 25, radius_m: 12 }],
      clearance_m: 5,
      resolution_m: 5,
    },
    'I-08': {
      policy_name: 'payments-api-egress',
      namespace: 'production',
      pod_selector: { app: 'payments-api' },
      targets: ['nftables', 'kubernetes'],
      rules: [
        { direction: 'egress', protocol: 'tcp', port: 443, cidr: '10.20.0.0/16', action: 'allow' },
        { direction: 'egress', protocol: 'tcp', port: 5432, cidr: '10.20.1.0/24', action: 'allow' },
      ],
    },
    'I-09': {
      operation: 'compile_storyboard',
      aspect_ratio: '16:9',
      resolution: '1080p',
      fps: 30,
      dlp_mode: 'redact',
      scenes: [
        { title: 'Intro', duration_s: 4, caption: 'EU Sovereign AI Security Gateway' },
        { title: 'Proofs', duration_s: 5, caption: 'Hybrid Ed25519 + FIPS-204 ML-DSA-65 Receipts' },
      ],
    },
    'I-11': {
      model: 'grok-4.7',
      transfer_consent: ['grok'],
      system: 'You are a concise engineering analyst. Reply in two sentences.',
      prompt: 'What are the advantages of stateless Streamable-HTTP MCP for enterprise agents?',
      web_search: true,
    },
    'I-12': {
      model: 'grok-4.7',
      transfer_consent: ['grok'],
      prompt: 'Summarize recent developer discussions on X about Model Context Protocol (MCP) tool pinning.',
      x_search: true,
    },
    'I-13': {
      operation: 'generate',
      model: 'grok-imagine-image-2.0',
      transfer_consent: ['grok'],
      prompt: 'Minimalist architectural blueprint diagram of an EU cloud security shield, clean vector style.',
      aspect_ratio: '16:9',
      n: 1,
    },
    'I-14': {
      operation: 'start',
      model: 'grok-imagine-video-1.5',
      transfer_consent: ['grok'],
      prompt: 'Smooth aerial pan over a modern renewable-powered Nordic data center at dusk.',
      duration: 5,
      aspect_ratio: '16:9',
    },
    'I-15': {
      model: 'grok-voice-transcribe-2.0',
      transfer_consent: ['grok'],
      language: 'en',
      format: 'json',
      audio_base64: 'UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=',
    },
    'I-16': {
      operation: 'list_voices',
      transfer_consent: ['grok'],
    },
    'I-17': {
      model: 'grok-voice-latest',
      transfer_consent: ['grok'],
      expires_seconds: 120,
      instructions: 'You are a concise technical support assistant.',
    },
    'I-18': {
      model: 'grok-voice-transcribe-2.0',
      transfer_consent: ['grok'],
      encoding: 'pcm16',
      sample_rate: 16000,
      language: 'en',
    },
    'I-19': {
      model: 'grok-4.7',
      transfer_consent: ['grok'],
      prompt: 'Compute the first 10 Fibonacci numbers and verify their sum using sandboxed code execution.',
    },
    'I-20': {
      model: 'grok-4.7',
      transfer_consent: ['grok'],
      prompt: 'Search the indexed security policy collection for key rotation intervals.',
      file_search: { collection_ids: ['collection_example_id'] },
    },
    'I-21': {
      operation: 'create',
      model: 'gpt-6-luna',
      transfer_consent: ['openai'],
      store: false,
      dlp_mode: 'redact',
      restore_pii: true,
      prompt: 'Explain EU-resident zero-retention DLP redaction for AI prompts in two sentences.',
    },
    'I-22': {
      operation: 'generate',
      model: 'gpt-image-2.6-flare',
      transfer_consent: ['openai'],
      prompt: 'Clean technical isometric diagram of a zero-trust API gateway in Dublin and Stockholm.',
      size: '1024x1024',
      quality: 'medium',
      n: 1,
    },
    'I-23': {
      operation: 'speech',
      model: 'gpt-4o-mini-tts',
      transfer_consent: ['openai'],
      voice: 'alloy',
      response_format: 'mp3',
      input: 'Dexmond Unified API status is operational.',
    },
    'I-24': {
      model: 'text-embedding-3-small',
      transfer_consent: ['openai'],
      input: ['EU sovereign runtime PII redaction', 'Hybrid ML-DSA-65 cryptographic receipts'],
      dimensions: 512,
    },
    'I-25': {
      model: 'omni-moderation-latest',
      transfer_consent: ['openai'],
      input: 'Quarterly security review summary for our EU cloud deployment.',
    },
    'I-26': {
      resource: 'vector_stores',
      action: 'list',
      transfer_consent: ['openai'],
    },
    'I-27': {
      model: 'claude-sonnet-5-5',
      transfer_consent: ['anthropic'],
      max_tokens: 256,
      dlp_mode: 'redact',
      restore_pii: true,
      system: 'You are a concise EU compliance engineering assistant.',
      messages: [
        {
          role: 'user',
          content: 'Summarize GDPR Article 49 explicit consent in two bullet points for customer alice@acme.eu.',
        },
      ],
    },
    'I-28': {
      model: 'claude-sonnet-5-5',
      transfer_consent: ['anthropic'],
      system: 'You are a concise EU compliance engineering assistant.',
      messages: [{ role: 'user', content: 'Count the input tokens for this compliance request.' }],
    },
    'I-29': {
      model: 'gemini-3.5-flash-lite',
      transfer_consent: ['gemini'],
      maxOutputTokens: 256,
      dlp_mode: 'redact',
      restore_pii: true,
      system: 'You are a concise EU cloud security architect.',
      prompt: 'Explain in two sentences why header-only API key transport prevents key leakage in access logs.',
    },
    'I-30': {
      model: 'gemini-embedding-001',
      transfer_consent: ['gemini'],
      texts: ['EU sovereign runtime PII redaction', 'Header-only BYOK transport with zero key retention'],
      taskType: 'RETRIEVAL_DOCUMENT',
      outputDimensionality: 768,
    },
    'E-01': {
      prompt: 'Evaluate architectural trade-offs between hybrid Ed25519+ML-DSA-65 receipts and classical-only signatures.',
      rounds: 2,
      mode: 'brief',
      transfer_consent: ['openai'],
    },
    'E-02': {
      operation: 'attack_paths',
      tenant_id: 'tenant-demo',
      payload: { scope: 'production-vpc' },
    },
    'E-03': {
      operation: 'what_if',
      tenant_id: 'tenant-demo',
      payload: { traffic_multiplier: 2.0, region: 'eu-north-1' },
    },
    'E-04': {
      nodes: [
        { id: 'internet', type: 'external' },
        { id: 'api-gw', type: 'gateway' },
        { id: 'db-primary', type: 'database' },
      ],
      edges: [
        { from: 'internet', to: 'api-gw', cost: 1 },
        { from: 'api-gw', to: 'db-primary', cost: 2 },
      ],
      entry_points: ['internet'],
      crown_jewels: ['db-primary'],
      max_budget: 100,
    },
  };

  if (map[id]) return map[id];
  // Fallback for any newly added catalog service
  const fallback = {};
  for (const reqKey of service.params_schema?.required || []) {
    fallback[reqKey] = reqKey === 'transfer_consent' ? ['openai'] : `<${reqKey}>`;
  }
  return fallback;
}

function getServiceByokHeaders(serviceId) {
  if (/^I-1[1-9]$|^I-20$/.test(serviceId)) {
    return [
      {
        key: 'X-XAI-Key',
        value: '{{XAI_API_KEY}}',
        description: 'BYOK SpaceXSI / xAI API key (zero server-side key retention).',
      },
    ];
  }
  if (/^I-2[1-6]$/.test(serviceId)) {
    return [
      {
        key: 'X-OpenAI-Key',
        value: '{{OPENAI_API_KEY}}',
        description: 'BYOK OpenAI API key (zero server-side key retention).',
      },
    ];
  }
  if (serviceId === 'I-27' || serviceId === 'I-28') {
    return [
      {
        key: 'X-Anthropic-Key',
        value: '{{ANTHROPIC_API_KEY}}',
        description: 'BYOK Anthropic Claude API key (zero server-side key retention).',
      },
    ];
  }
  if (serviceId === 'I-29' || serviceId === 'I-30') {
    return [
      {
        key: 'X-Gemini-Key',
        value: '{{GEMINI_API_KEY}}',
        description: 'BYOK Google Gemini API key (transmitted upstream strictly via x-goog-api-key header).',
      },
    ];
  }
  return [];
}

/**
 * Curated request bodies for OpenAPI operations.
 */
function buildOperationBody(method, apiPath) {
  if (method === 'GET' || method === 'DELETE' || method === 'HEAD') {
    return null;
  }

  const bodies = {
    'POST /mcp': {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/list',
      params: {},
    },
    'POST /v1/proof/verify': {
      receipt: {
        schema: 'dexmond-proof-v1',
        payload_sha256: '0000000000000000000000000000000000000000000000000000000000000000',
        ed25519_signature_b64: '<replace-with-ed25519-signature-b64>',
        mldsa65_signature_b64: '<replace-with-mldsa65-signature-b64>',
      },
    },
    'POST /v1/x402/execute/{serviceId}': {
      params: {
        text: 'Scan customer alice@acme.eu IBAN IE29AIBK93115212345678 for PII.',
        action: 'redact',
      },
    },
    'POST /v1/proxy/chat/completions': {
      provider: 'openai',
      model: 'gpt-6-luna',
      stream: false,
      transfer_consent: ['openai'],
      dlp_mode: 'redact',
      restore_pii: true,
      messages: [
        { role: 'system', content: 'You are a concise EU enterprise assistant.' },
        { role: 'user', content: 'Draft a short confirmation email for alice@acme.eu.' },
      ],
    },
    'POST /v1/shield/chat/completions': {
      model: 'gpt-6-luna',
      stream: false,
      transfer_consent: ['openai'],
      dlp_mode: 'redact',
      restore_pii: true,
      messages: [
        { role: 'system', content: 'You are a concise EU compliance assistant.' },
        {
          role: 'user',
          content: 'Draft a one-sentence confirmation for customer alice@acme.eu regarding IBAN IE29AIBK93115212345678.',
        },
      ],
    },
    'POST /v1/shield/mcp': {
      upstream_url: 'https://api.dexmond.com/mcp',
      policy: {
        dlp_mode: 'redact',
        allow_tools: ['dexmond_discover_modules', 'dexmond_dlp_scan'],
      },
      request: {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/list',
        params: {},
      },
    },
    'POST /v1/shield/responses': {
      model: 'gpt-6-luna',
      transfer_consent: ['openai'],
      store: false,
      dlp_mode: 'redact',
      restore_pii: true,
      input: 'Draft a one-sentence confirmation for customer alice@acme.eu regarding invoice payout to IBAN IE29AIBK93115212345678.',
    },
    'POST /v1/mcp/scorecard': {
      server_name: 'example-mcp-server',
      tools: [
        {
          name: 'list_projects',
          description: 'List project metadata in read-only mode.',
          inputSchema: { type: 'object', properties: {}, additionalProperties: false },
          annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        },
      ],
    },
    'POST /v1/execute': {
      service: 'B-01',
      dry_run: true,
      sign_receipt: true,
      params: {
        text: 'Customer Alice Example (alice@acme.eu), IBAN IE29AIBK93115212345678.',
        action: 'redact',
      },
    },
    'POST /v1/execute/pipeline': {
      sign_receipt: true,
      steps: [
        {
          service: 'B-01',
          params: { text: 'Contact alice@acme.eu regarding SQL migration.', action: 'redact' },
        },
        {
          service: 'B-06',
          params: { sql: 'SELECT id, status FROM public.orders LIMIT 10;', dialect: 'postgres', policy: 'read_only' },
        },
      ],
    },
    'POST /v1/jobs': {
      service: 'B-01',
      params: {
        text: 'Async DLP inspection payload for customer alice@acme.eu.',
        action: 'redact',
      },
    },
    'POST /v1/jobs/{id}/cancel': {},
    'POST /v1/webhooks': {
      url: 'https://example.com/webhooks/dexmond',
      events: ['job.completed', 'job.failed'],
      description: 'Dexmond async job completion notifications',
    },
    'POST /v1/chat/completions': {
      model: 'dexmond-fast',
      max_tokens: 128,
      dexmond_dlp: 'redact',
      messages: [
        { role: 'system', content: 'You are a concise EU security assistant.' },
        { role: 'user', content: 'Explain zero-leak local AI inference in two sentences.' },
      ],
    },
    'POST /v1/billing/checkout': {
      plan: 'basic',
      success_url: 'https://example.com/billing/success',
      cancel_url: 'https://example.com/billing/cancel',
    },
    'POST /v1/billing/keys': {
      label: 'ci-readonly-runner',
      scopes: ['B-01', 'B-06', 'B-14'],
    },
    'POST /v1/billing/keys/rotate': {
      reason: 'scheduled-quarterly-rotation',
    },
    'POST /v1/billing/webhook': {
      id: 'evt_example_stripe_webhook',
      type: 'checkout.session.completed',
    },
    'POST /v1/openai/responses': {
      model: 'gpt-6-luna',
      transfer_consent: ['openai'],
      store: false,
      dlp_mode: 'redact',
      restore_pii: true,
      input: 'Classify the security severity of a PostgreSQL table with Row-Level Security disabled in two sentences.',
    },
    'POST /v1/openai/responses/{id}/cancel': {
      transfer_consent: ['openai'],
    },
    'POST /v1/openai/conversations': {
      transfer_consent: ['openai'],
      retention_consent: true,
      metadata: { purpose: 'compliance-review-session' },
    },
    'POST /v1/openai/images/generations': {
      model: 'gpt-image-2.6-flare',
      transfer_consent: ['openai'],
      prompt: 'Clean minimalist architectural diagram of an EU-resident AI security proxy.',
      size: '1024x1024',
      quality: 'medium',
      n: 1,
    },
    'POST /v1/openai/images/edits': {
      model: 'gpt-image-2.6-flare',
      transfer_consent: ['openai'],
      prompt: 'Add a subtle Nordic blue border and clean grid lines.',
      image_b64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      image_mime: 'image/png',
      size: '1024x1024',
    },
    'POST /v1/openai/audio/transcriptions': {
      model: 'gpt-4o-transcribe',
      transfer_consent: ['openai'],
      filename: 'sample.wav',
      mime_type: 'audio/wav',
      language: 'en',
      audio_b64: 'UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=',
    },
    'POST /v1/openai/audio/translations': {
      model: 'whisper-1',
      transfer_consent: ['openai'],
      filename: 'sample.wav',
      mime_type: 'audio/wav',
      audio_b64: 'UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=',
    },
    'POST /v1/openai/audio/speech': {
      model: 'gpt-4o-mini-tts',
      transfer_consent: ['openai'],
      voice: 'alloy',
      response_format: 'mp3',
      input: 'Dexmond Unified API EU Sovereign Shield is active.',
    },
    'POST /v1/openai/realtime/sessions': {
      transfer_consent: ['openai'],
      session_type: 'realtime',
      expires_after_seconds: 120,
      instructions: 'You are a concise voice assistant for technical onboarding.',
    },
    'POST /v1/openai/embeddings': {
      model: 'text-embedding-3-small',
      transfer_consent: ['openai'],
      input: ['EU sovereign runtime PII redaction', 'Hybrid Ed25519 + ML-DSA-65 receipts'],
      dimensions: 512,
    },
    'POST /v1/openai/moderations': {
      model: 'omni-moderation-latest',
      transfer_consent: ['openai'],
      input: 'Monthly compliance audit summary for our European cloud region.',
    },
    'POST /v1/openai/files': {
      transfer_consent: ['openai'],
      purpose: 'assistants',
      filename: 'policy-notes.txt',
      content_text: 'Zero-retention DLP policy reference document.',
    },
    'POST /v1/openai/vector-stores': {
      transfer_consent: ['openai'],
      name: 'eu-compliance-kb',
    },
    'POST /v1/openai/batches': {
      transfer_consent: ['openai'],
      input_file_id: 'file_example_id',
      endpoint: '/v1/responses',
    },
    'POST /v1/openai/fine-tuning/jobs': {
      transfer_consent: ['openai'],
      model: 'gpt-5.4-mini',
      training_file: 'file_example_training_id',
    },
    'POST /v1/openai/evals': {
      transfer_consent: ['openai'],
      name: 'dlp-redaction-eval',
      data_source_config: { type: 'custom', item_schema: { type: 'object', properties: { prompt: { type: 'string' } } } },
      testing_criteria: [],
    },
    'POST /v1/openai/containers': {
      transfer_consent: ['openai'],
      name: 'dexmond-code-interpreter-sandbox',
    },
    'POST /v1/anthropic/messages': {
      model: 'claude-sonnet-5-5',
      transfer_consent: ['anthropic'],
      max_tokens: 256,
      dlp_mode: 'redact',
      restore_pii: true,
      system: 'You are a concise EU compliance engineering assistant.',
      messages: [
        {
          role: 'user',
          content:
            'Summarize GDPR Article 49 explicit consent in two bullet points for customer alice@acme.eu (IBAN IE29AIBK93115212345678).',
        },
      ],
    },
    'POST /v1/anthropic/messages/count_tokens': {
      model: 'claude-sonnet-5-5',
      transfer_consent: ['anthropic'],
      system: 'You are a concise EU compliance engineering assistant.',
      messages: [
        {
          role: 'user',
          content: 'Summarize GDPR Article 49 explicit consent in two bullet points.',
        },
      ],
    },
    'POST /v1/gemini/generate': {
      model: 'gemini-3.5-flash-lite',
      transfer_consent: ['gemini'],
      maxOutputTokens: 256,
      dlp_mode: 'redact',
      restore_pii: true,
      system: 'You are a concise EU cloud security architect.',
      prompt: 'Explain in two sentences why header-only API key transport prevents key leakage in access logs for alice@acme.eu.',
    },
    'POST /v1/gemini/embeddings': {
      model: 'gemini-embedding-001',
      transfer_consent: ['gemini'],
      texts: [
        'EU sovereign runtime PII redaction before upstream LLM calls',
        'Header-only BYOK transport with zero server-side key retention',
      ],
      taskType: 'RETRIEVAL_DOCUMENT',
      outputDimensionality: 768,
    },
  };

  return bodies[`${method} ${apiPath}`] ?? {};
}

function buildOperationHeaders(method, apiPath, op) {
  const headers = [];
  const hasAuth = Array.isArray(op.security) && op.security.length > 0;

  if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
    headers.push({ key: 'Content-Type', value: 'application/json', description: 'JSON request body.' });
  }

  if (hasAuth) {
    headers.push({
      key: 'X-Dexmond-Key',
      value: '{{DEXMOND_API_KEY}}',
      description: 'Dexmond Unified API key (or use Authorization: Bearer {{DEXMOND_API_KEY}}).',
    });
  }

  // Provider BYOK headers
  if (apiPath.startsWith('/v1/openai/') && !['/v1/openai/capabilities', '/v1/openai/health', '/v1/openai/models'].includes(apiPath)) {
    headers.push({
      key: 'X-OpenAI-Key',
      value: '{{OPENAI_API_KEY}}',
      description: 'BYOK OpenAI API key (zero server-side key retention).',
    });
  } else if (apiPath === '/v1/shield/responses') {
    headers.push({
      key: 'X-OpenAI-Key',
      value: '{{OPENAI_API_KEY}}',
      description: 'BYOK OpenAI API key for EU Sovereign Shield Responses.',
    });
  } else if (apiPath === '/v1/shield/chat/completions') {
    headers.push({
      key: 'X-Provider-Key',
      value: '{{OPENAI_API_KEY}}',
      description: 'BYOK upstream provider key (OpenAI, Anthropic, Gemini, or xAI — inferred from model).',
    });
  } else if (apiPath === '/v1/proxy/chat/completions') {
    headers.push({
      key: 'X-Upstream-Api-Key',
      value: '{{OPENAI_API_KEY}}',
      description: 'BYOK upstream provider API key (OpenAI, Anthropic, Gemini, or xAI).',
    });
  } else if (apiPath === '/v1/shield/mcp') {
    headers.push({
      key: 'X-Upstream-Authorization',
      value: 'Bearer {{DEXMOND_API_KEY}}',
      disabled: true,
      description: 'Optional Authorization header forwarded to the upstream HTTPS MCP server.',
    });
  } else if (apiPath === '/v1/anthropic/messages' || apiPath === '/v1/anthropic/messages/count_tokens') {
    headers.push({
      key: 'X-Anthropic-Key',
      value: '{{ANTHROPIC_API_KEY}}',
      description: 'BYOK Anthropic Claude API key (zero server-side key retention).',
    });
  } else if (apiPath === '/v1/gemini/generate' || apiPath === '/v1/gemini/embeddings') {
    headers.push({
      key: 'X-Gemini-Key',
      value: '{{GEMINI_API_KEY}}',
      description: 'BYOK Google Gemini API key (transmitted upstream strictly via x-goog-api-key header).',
    });
  } else if (apiPath === '/mcp') {
    headers.push({
      key: 'MCP-Protocol-Version',
      value: '2025-06-18',
      description: 'MCP Streamable-HTTP protocol version.',
    });
    headers.push({
      key: 'X-Dexmond-Key',
      value: '{{DEXMOND_API_KEY}}',
      disabled: true,
      description: 'Optional for zero-auth discovery (initialize, tools/list); enable for metered tools/call.',
    });
    headers.push({
      key: 'X-Dexmond-Sign-Receipt',
      value: 'true',
      disabled: true,
      description: 'Optional: request hybrid Ed25519 + ML-DSA-65 receipt signature.',
    });
  } else if (apiPath === '/v1/x402/execute/{serviceId}') {
    headers.push({
      key: 'PAYMENT-SIGNATURE',
      value: '<x402-usdc-base-payment-signature>',
      disabled: true,
      description: 'x402 USDC on Base payment signature (omit first to receive HTTP 402 payment requirements).',
    });
  } else if (apiPath === '/v1/billing/webhook') {
    headers.push({
      key: 'Stripe-Signature',
      value: '<stripe-hmac-sha256-signature>',
      description: 'Stripe HMAC-SHA256 webhook signature (Authorization header is rejected on this endpoint).',
    });
  }

  // Optional receipt signing header on authenticated POST endpoints
  if (
    hasAuth &&
    method === 'POST' &&
    !apiPath.startsWith('/v1/billing/') &&
    !apiPath.endsWith('/cancel')
  ) {
    headers.push({
      key: 'X-Dexmond-Sign-Receipt',
      value: 'true',
      disabled: true,
      description: 'Optional: attach hybrid Ed25519 + NIST FIPS-204 ML-DSA-65 proof receipt.',
    });
  }

  // Destructive / high-cost confirmation header — ALWAYS disabled by default!
  const summaryAndDesc = `${op.summary || ''} ${op.description || ''}`;
  if (/X-Dexmond-Confirm-Action/i.test(summaryAndDesc)) {
    headers.push({ ...CONFIRM_ACTION_HEADER });
  }

  return headers;
}

function buildQueryParams(apiPath, op) {
  const params = [];
  for (const p of op.parameters || []) {
    if (p.in !== 'query') continue;
    let defaultVal = '';
    if (p.name === 'format') defaultVal = 'openai';
    else if (p.name === 'token') defaultVal = '<signed-mcp-badge-token>';
    else if (p.name === 'session_id') defaultVal = '<stripe-checkout-session-id>';
    params.push({
      key: p.name,
      value: defaultVal,
      disabled: !p.required && p.name !== 'format',
      description: p.description || '',
    });
  }
  if (apiPath === '/v1/openai/health' || apiPath === '/v1/openai/models') {
    params.push({
      key: 'live',
      value: 'true',
      disabled: true,
      description: 'Optional live upstream probe.',
    });
  }
  if (apiPath === '/v1/openai/audio/speech') {
    params.push({
      key: 'raw',
      value: 'true',
      disabled: true,
      description: 'Return raw audio bytes instead of base64 JSON.',
    });
  }
  return params;
}

function buildPathParams(apiPath, op) {
  const matches = [...apiPath.matchAll(/\{([^}]+)\}/g)];
  const paramDesc = new Map(
    (op.parameters || []).filter((p) => p.in === 'path').map((p) => [p.name, p.description || ''])
  );
  return matches.map((m) => {
    const key = m[1];
    let value = `example_${key}`;
    if (key === 'serviceId') value = 'B-01';
    else if (key === 'id' && apiPath.includes('/jobs/')) value = 'job_example_id';
    else if (key === 'id' && apiPath.includes('/webhooks/')) value = 'wh_example_id';
    else if (key === 'id' && apiPath.includes('/responses/')) value = 'resp_example_id';
    else if (key === 'prefix') value = 'example_key_prefix';
    return {
      key,
      value,
      description: paramDesc.get(key) || `Path parameter: ${key}`,
    };
  });
}

function makeOperationDisplayName(method, apiPath, summary) {
  const cleanSummary = (summary || `${method} ${apiPath}`).replace(/\s+/g, ' ').trim();
  const shortSummary =
    cleanSummary.length > 88 ? `${cleanSummary.slice(0, 85).replace(/\s+\S*$/, '')}...` : cleanSummary;
  return `${method} ${apiPath} — ${shortSummary}`;
}

/**
 * Build the canonical collection tree from live OpenAPI 3.1 + Catalog.
 */
function buildCanonicalTree(openapi, catalog) {
  const foldersById = new Map();
  for (const def of FOLDER_DEFS) {
    foldersById.set(def.id, {
      id: def.id,
      name: def.name,
      description: def.description,
      requests: [],
      subfolders: [],
    });
  }

  let totalPaths = 0;
  let totalOperations = 0;

  for (const [apiPath, pathItem] of Object.entries(openapi.paths || {})) {
    totalPaths++;
    const folderId = classifyPath(apiPath);
    const folder = foldersById.get(folderId);
    const methods = Object.keys(pathItem).filter((k) =>
      ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'].includes(k.toLowerCase())
    );

    for (const m of methods) {
      totalOperations++;
      const method = m.toUpperCase();
      const op = pathItem[m];
      const hasAuth = Array.isArray(op.security) && op.security.length > 0;
      const body = buildOperationBody(method, apiPath);
      const headers = buildOperationHeaders(method, apiPath, op);
      const queryParams = buildQueryParams(apiPath, op);
      const pathParams = buildPathParams(apiPath, op);
      const description = [op.summary, op.description && op.description !== op.summary ? op.description : '']
        .filter(Boolean)
        .join('\n\n');

      folder.requests.push({
        uid: `${method} ${apiPath}`,
        name: makeOperationDisplayName(method, apiPath, op.summary),
        method,
        apiPath,
        hasAuth,
        headers,
        queryParams,
        pathParams,
        body,
        description,
        isOpenApiOp: true,
      });
    }
  }

  // Add extra ready-to-run MCP JSON-RPC 2.0 requests (initialize + authenticated tools/call) to Folder 07
  const mcpFolder = foldersById.get('07-streamable-http-mcp');
  mcpFolder.requests.push(
    {
      uid: 'POST /mcp#initialize',
      name: 'POST /mcp — MCP initialize handshake (Zero-Auth)',
      method: 'POST',
      apiPath: '/mcp',
      hasAuth: false,
      headers: [
        { key: 'Content-Type', value: 'application/json', description: 'JSON-RPC 2.0 request body.' },
        { key: 'MCP-Protocol-Version', value: '2025-06-18', description: 'MCP protocol version.' },
      ],
      queryParams: [],
      pathParams: [],
      body: {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-06-18',
          capabilities: {},
          clientInfo: { name: 'dexmond-api-collection', version: '1.0.0' },
        },
      },
      description: 'Zero-auth Streamable-HTTP MCP initialize handshake against https://api.dexmond.com/mcp.',
      isOpenApiOp: false,
    },
    {
      uid: 'POST /mcp#tools-call-dlp',
      name: 'POST /mcp — MCP tools/call (dexmond_dlp_scan)',
      method: 'POST',
      apiPath: '/mcp',
      hasAuth: true,
      headers: [
        { key: 'Content-Type', value: 'application/json', description: 'JSON-RPC 2.0 request body.' },
        { key: 'MCP-Protocol-Version', value: '2025-06-18', description: 'MCP protocol version.' },
        { key: 'X-Dexmond-Key', value: '{{DEXMOND_API_KEY}}', description: 'Dexmond Unified API key for metered tool call.' },
        {
          key: 'X-Dexmond-Sign-Receipt',
          value: 'true',
          disabled: true,
          description: 'Optional hybrid Ed25519 + ML-DSA-65 receipt signature.',
        },
      ],
      queryParams: [],
      pathParams: [],
      body: {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'dexmond_dlp_scan',
          arguments: {
            text: 'Customer alice@acme.eu IBAN IE29AIBK93115212345678',
            action: 'redact',
          },
        },
      },
      description: 'Invoke the authenticated dexmond_dlp_scan MCP tool over Streamable-HTTP JSON-RPC 2.0.',
      isOpenApiOp: false,
    }
  );

  // Add SpaceXSI Grok BYOK (I-11..I-20) requests to Folder 05
  const services = Array.isArray(catalog.services) ? catalog.services : [];
  const spacexsiFolder = foldersById.get('05-spacexsi-grok-byok');
  for (const svc of services) {
    if (!/^I-1[1-9]$|^I-20$/.test(svc.id)) continue;
    spacexsiFolder.requests.push({
      uid: `SPACEXSI ${svc.id}`,
      name: `${svc.id} (${svc.slug}) — ${svc.name}`,
      method: 'POST',
      apiPath: '/v1/execute',
      hasAuth: true,
      headers: [
        { key: 'Content-Type', value: 'application/json', description: 'JSON request body.' },
        { key: 'X-Dexmond-Key', value: '{{DEXMOND_API_KEY}}', description: 'Dexmond Unified API key.' },
        ...getServiceByokHeaders(svc.id),
        {
          key: 'X-Dexmond-Sign-Receipt',
          value: 'true',
          disabled: true,
          description: 'Optional hybrid Ed25519 + ML-DSA-65 receipt signature.',
        },
      ],
      queryParams: [],
      pathParams: [],
      body: {
        service: svc.id,
        dry_run: true,
        params: buildServiceParams(svc),
      },
      description: `${svc.description || svc.name}\n\nTier: ${svc.tier} | Credits: ${svc.credits} | Slug: ${svc.slug}\nNote: dry_run is true by default so you can verify payloads and credits before live upstream execution.`,
      isOpenApiOp: false,
      serviceId: svc.id,
      serviceSlug: svc.slug,
    });
  }

  // Add subfolder in Folder 08 with ready-to-run /v1/execute examples for ALL 43 catalog services
  const executeFolder = foldersById.get('08-unified-execute-jobs');
  const allServicesSubfolder = {
    id: '08a-all-43-services-execute',
    name: `All ${services.length} Services (/v1/execute Examples)`,
    description: `Ready-to-run POST /v1/execute request templates for all ${services.length} live Dexmond catalog services (dry_run: true by default).`,
    requests: services.map((svc) => ({
      uid: `EXEC ${svc.id}`,
      name: `${svc.id} (${svc.slug}) — ${svc.name}`,
      method: 'POST',
      apiPath: '/v1/execute',
      hasAuth: true,
      headers: [
        { key: 'Content-Type', value: 'application/json', description: 'JSON request body.' },
        { key: 'X-Dexmond-Key', value: '{{DEXMOND_API_KEY}}', description: 'Dexmond Unified API key.' },
        ...getServiceByokHeaders(svc.id),
      ],
      queryParams: [],
      pathParams: [],
      body: {
        service: svc.id,
        dry_run: true,
        params: buildServiceParams(svc),
      },
      description: `${svc.description || svc.name}\n\nService ID: ${svc.id} | Slug: ${svc.slug} | Tier: ${svc.tier} | Credits: ${svc.credits}`,
      isOpenApiOp: false,
      serviceId: svc.id,
      serviceSlug: svc.slug,
    })),
    subfolders: [],
  };
  executeFolder.subfolders.push(allServicesSubfolder);

  return {
    info: openapi.info || { title: 'Dexmond Unified Commercial API', version: '1.4.0-commercial' },
    folders: [...foldersById.values()],
    stats: {
      totalPaths,
      totalOperations,
      totalServices: services.length,
    },
  };
}

/**
 * 1. Generate Postman Collection v2.1.0 JSON
 */
function toPostmanUrl(req) {
  const pathWithColon = req.apiPath.replace(/\{([^}]+)\}/g, ':$1');
  const pathSegments = pathWithColon.replace(/^\/+/, '').split('/').filter(Boolean);
  const enabledQuery = (req.queryParams || []).filter((q) => !q.disabled);
  const querySuffix = enabledQuery.length
    ? `?${enabledQuery.map((q) => `${encodeURIComponent(q.key)}=${encodeURIComponent(q.value)}`).join('&')}`
    : '';
  const url = {
    raw: `{{BASE_URL}}${pathWithColon}${querySuffix}`,
    host: ['{{BASE_URL}}'],
    path: pathSegments,
  };
  if (req.queryParams?.length) {
    url.query = req.queryParams.map((q) => ({
      key: q.key,
      value: q.value,
      description: q.description,
      ...(q.disabled ? { disabled: true } : {}),
    }));
  }
  if (req.pathParams?.length) {
    url.variable = req.pathParams.map((p) => ({
      key: p.key,
      value: p.value,
      description: p.description,
    }));
  }
  return url;
}

function toPostmanItem(req) {
  const headers = (req.headers || []).map((h) => ({
    key: h.key,
    value: h.value,
    type: 'text',
    ...(h.disabled ? { disabled: true } : {}),
    ...(h.description ? { description: h.description } : {}),
  }));

  const requestObj = {
    method: req.method,
    header: headers,
    url: toPostmanUrl(req),
    description: req.description,
  };

  if (!req.hasAuth) {
    requestObj.auth = { type: 'noauth' };
  }

  if (req.body !== null && req.body !== undefined) {
    requestObj.body = {
      mode: 'raw',
      raw: JSON.stringify(req.body, null, 2),
      options: { raw: { language: 'json' } },
    };
  }

  return {
    name: req.name,
    request: requestObj,
    response: [],
  };
}

function toPostmanFolder(folder) {
  return {
    name: folder.name,
    description: folder.description,
    item: [
      ...folder.requests.map(toPostmanItem),
      ...(folder.subfolders || []).map(toPostmanFolder),
    ],
  };
}

function generatePostman(tree) {
  return {
    info: {
      _postman_id: deterministicUuid('dexmond-unified-api-postman-v2.1'),
      name: `Dexmond Unified API (${tree.stats.totalServices} Services / ${tree.stats.totalPaths} Paths)`,
      description: [
        `${tree.info.title} (${tree.info.version}).`,
        '',
        `Covers all ${tree.stats.totalPaths} OpenAPI 3.1 paths (${tree.stats.totalOperations} HTTP operations) and all ${tree.stats.totalServices} live services including OpenAI (I-21..I-26), Anthropic Claude (I-27..I-28), Google Gemini (I-29..I-30), SpaceXSI Grok (I-11..I-20), EU Sovereign Shield, and Streamable-HTTP MCP.`,
        '',
        'Security: Set collection/environment variables (DEXMOND_API_KEY, OPENAI_API_KEY, ANTHROPIC_API_KEY, GEMINI_API_KEY, XAI_API_KEY) locally. Zero secrets are hardcoded.',
      ].join('\n'),
      schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
    },
    auth: {
      type: 'apikey',
      apikey: [
        { key: 'key', value: 'X-Dexmond-Key', type: 'string' },
        { key: 'value', value: '{{DEXMOND_API_KEY}}', type: 'string' },
        { key: 'in', value: 'header', type: 'string' },
      ],
    },
    variable: ENV_VARS.map((v) => ({
      key: v.key,
      value: v.value,
      type: 'string',
      description: v.description,
    })),
    item: tree.folders.map(toPostmanFolder),
  };
}

/**
 * 2. Generate Insomnia v4 Export JSON
 */
function toInsomniaTemplate(val) {
  return String(val).replace(/\{\{([A-Z0-9_]+)\}\}/g, '{{ _.$1 }}');
}

function generateInsomnia(tree) {
  const workspaceId = deterministicId('wrk', 'dexmond-unified-api');
  const baseEnvId = deterministicId('env', 'dexmond-base-env');
  const prodEnvId = deterministicId('env', 'dexmond-prod-env');

  const resources = [
    {
      _id: workspaceId,
      parentId: null,
      modified: DETERMINISTIC_EPOCH_MS,
      created: DETERMINISTIC_EPOCH_MS,
      name: `Dexmond Unified API (${tree.stats.totalServices} Services / ${tree.stats.totalPaths} Paths)`,
      description: `${tree.info.title} (${tree.info.version}) — EU Sovereign Shield, 4 Native BYOK AI Providers, Streamable-HTTP MCP & all ${tree.stats.totalServices} services.`,
      scope: 'collection',
      _type: 'workspace',
    },
    {
      _id: baseEnvId,
      parentId: workspaceId,
      modified: DETERMINISTIC_EPOCH_MS,
      created: DETERMINISTIC_EPOCH_MS,
      name: 'Base Environment',
      data: Object.fromEntries(ENV_VARS.map((v) => [v.key, v.value])),
      dataPropertyOrder: { '&': ENV_VARS.map((v) => v.key) },
      color: null,
      isPrivate: false,
      metaSortKey: 1,
      _type: 'environment',
    },
    {
      _id: prodEnvId,
      parentId: baseEnvId,
      modified: DETERMINISTIC_EPOCH_MS,
      created: DETERMINISTIC_EPOCH_MS,
      name: 'Production (api.dexmond.com)',
      data: { BASE_URL: DEFAULT_BASE_URL },
      dataPropertyOrder: { '&': ['BASE_URL'] },
      color: '#00b8cc',
      isPrivate: false,
      metaSortKey: 2,
      _type: 'environment',
    },
  ];

  let sortCounter = 0;

  function emitFolder(folder, parentId) {
    const fldId = deterministicId('fld', folder.id);
    resources.push({
      _id: fldId,
      parentId,
      modified: DETERMINISTIC_EPOCH_MS,
      created: DETERMINISTIC_EPOCH_MS,
      name: folder.name,
      description: folder.description,
      environment: {},
      environmentPropertyOrder: null,
      metaSortKey: ++sortCounter,
      _type: 'request_group',
    });

    for (const req of folder.requests) {
      const reqId = deterministicId('req', `${folder.id}:${req.uid}`);
      const pathWithColon = req.apiPath.replace(/\{([^}]+)\}/g, ':$1');
      resources.push({
        _id: reqId,
        parentId: fldId,
        modified: DETERMINISTIC_EPOCH_MS,
        created: DETERMINISTIC_EPOCH_MS,
        url: `{{ _.BASE_URL }}${pathWithColon}`,
        name: req.name,
        description: req.description,
        method: req.method,
        body:
          req.body !== null && req.body !== undefined
            ? { mimeType: 'application/json', text: JSON.stringify(req.body, null, 2) }
            : {},
        parameters: (req.queryParams || []).map((q) => ({
          name: q.key,
          value: q.value,
          description: q.description,
          disabled: Boolean(q.disabled),
        })),
        pathParameters: (req.pathParams || []).map((p) => ({
          name: p.key,
          value: p.value,
        })),
        headers: (req.headers || []).map((h) => ({
          name: h.key,
          value: toInsomniaTemplate(h.value),
          description: h.description || '',
          disabled: Boolean(h.disabled),
        })),
        authentication: {},
        metaSortKey: ++sortCounter,
        isPrivate: false,
        settingStoreCookies: false,
        settingSendCookies: false,
        settingDisableRenderRequestBody: false,
        settingEncodeUrl: true,
        settingRebuildPath: true,
        settingFollowRedirects: 'global',
        _type: 'request',
      });
    }

    for (const sub of folder.subfolders || []) {
      emitFolder(sub, fldId);
    }
  }

  for (const folder of tree.folders) {
    emitFolder(folder, workspaceId);
  }

  return {
    _type: 'export',
    __export_format: 4,
    __export_date: DETERMINISTIC_EXPORT_DATE,
    __export_source: 'dexmond-cookbook.generate_collections',
    resources,
  };
}

/**
 * 3. Generate Bruno Collection (collections/bruno/)
 */
function indentBlock(text, spaces = 2) {
  const pad = ' '.repeat(spaces);
  return text
    .split('\n')
    .map((line) => (line.length ? `${pad}${line}` : ''))
    .join('\n');
}

function renderBrunoRequest(req, seq) {
  const methodLower = req.method.toLowerCase();
  const pathWithColon = req.apiPath.replace(/\{([^}]+)\}/g, ':$1');
  const enabledQuery = (req.queryParams || []).filter((q) => !q.disabled);
  const querySuffix = enabledQuery.length
    ? `?${enabledQuery.map((q) => `${q.key}=${q.value}`).join('&')}`
    : '';
  const hasBody = req.body !== null && req.body !== undefined;

  const lines = [
    'meta {',
    `  name: ${req.name.replace(/\r?\n/g, ' ')}`,
    '  type: http',
    `  seq: ${seq}`,
    '}',
    '',
    `${methodLower} {`,
    `  url: {{BASE_URL}}${pathWithColon}${querySuffix}`,
    `  body: ${hasBody ? 'json' : 'none'}`,
    '  auth: none',
    '}',
  ];

  if (req.queryParams?.length) {
    lines.push('', 'params:query {');
    for (const q of req.queryParams) {
      const prefix = q.disabled ? '~' : '';
      lines.push(`  ${prefix}${q.key}: ${q.value}`);
    }
    lines.push('}');
  }

  if (req.pathParams?.length) {
    lines.push('', 'params:path {');
    for (const p of req.pathParams) {
      lines.push(`  ${p.key}: ${p.value}`);
    }
    lines.push('}');
  }

  if (req.headers?.length) {
    lines.push('', 'headers {');
    for (const h of req.headers) {
      const prefix = h.disabled ? '~' : '';
      lines.push(`  ${prefix}${h.key}: ${h.value}`);
    }
    lines.push('}');
  }

  if (hasBody) {
    lines.push('', 'body:json {');
    lines.push(indentBlock(JSON.stringify(req.body, null, 2), 2));
    lines.push('}');
  }

  if (req.description) {
    lines.push('', 'docs {');
    lines.push(indentBlock(req.description.trim(), 2));
    lines.push('}');
  }

  return `${lines.join('\n')}\n`;
}

function generateBruno(tree) {
  fs.rmSync(BRUNO_DIR, { recursive: true, force: true });
  fs.mkdirSync(path.join(BRUNO_DIR, 'environments'), { recursive: true });

  fs.writeFileSync(
    path.join(BRUNO_DIR, 'bruno.json'),
    `${JSON.stringify(
      {
        version: '1',
        name: 'Dexmond Unified API',
        type: 'collection',
        ignore: ['node_modules', '.git'],
      },
      null,
      2
    )}\n`
  );

  fs.writeFileSync(
    path.join(BRUNO_DIR, 'collection.bru'),
    [
      'meta {',
      '  name: Dexmond Unified API',
      '  type: collection',
      '}',
      '',
      'docs {',
      `  ${tree.info.title} (${tree.info.version})`,
      `  Covers all ${tree.stats.totalPaths} OpenAPI 3.1 paths (${tree.stats.totalOperations} HTTP operations), all 4 native BYOK AI providers (OpenAI, Anthropic Claude, Google Gemini, SpaceXSI Grok I-11..I-20), EU Sovereign Shield, and Streamable-HTTP MCP.`,
      '  Configure secrets locally in the Production environment (vars:secret) — zero keys are stored in Git.',
      '}',
      '',
    ].join('\n')
  );

  const secretVarNames = ENV_VARS.filter((v) => v.secret).map((v) => v.key);
  fs.writeFileSync(
    path.join(BRUNO_DIR, 'environments', 'Production.bru'),
    [
      'vars {',
      `  BASE_URL: ${DEFAULT_BASE_URL}`,
      '}',
      'vars:secret [',
      ...secretVarNames.map((k, idx) => `  ${k}${idx < secretVarNames.length - 1 ? ',' : ''}`),
      ']',
      '',
    ].join('\n')
  );

  let bruCount = 0;

  for (let fi = 0; fi < tree.folders.length; fi++) {
    const folder = tree.folders[fi];
    const folderDir = path.join(BRUNO_DIR, folder.id);
    fs.mkdirSync(folderDir, { recursive: true });

    fs.writeFileSync(
      path.join(folderDir, 'folder.bru'),
      [
        'meta {',
        `  name: ${folder.name}`,
        `  seq: ${fi + 1}`,
        '}',
        '',
      ].join('\n')
    );

    const usedNames = new Set();
    for (let ri = 0; ri < folder.requests.length; ri++) {
      const req = folder.requests[ri];
      const seq = ri + 1;
      const baseSlug = slugifyFileName(
        req.serviceId
          ? `${req.serviceId}-${req.serviceSlug || 'service'}`
          : `${req.method}-${req.apiPath.replace(/[{}]/g, '')}-${req.uid.includes('#') ? req.uid.split('#')[1] : ''}`
      );
      let fileName = `${String(seq).padStart(2, '0')}-${baseSlug}.bru`;
      while (usedNames.has(fileName)) {
        fileName = `${String(seq).padStart(2, '0')}-${baseSlug}-${usedNames.size}.bru`;
      }
      usedNames.add(fileName);
      fs.writeFileSync(path.join(folderDir, fileName), renderBrunoRequest(req, seq));
      bruCount++;
    }
  }

  return bruCount;
}

/**
 * 4. Generate collections/README.md
 */
function generateReadme(tree, bruCount) {
  return `# Dexmond Unified API Collections (Postman, Insomnia & Bruno)

Ready-to-import API collections covering **all ${tree.stats.totalServices} live Dexmond Unified API services** and **all ${tree.stats.totalPaths} OpenAPI 3.1 paths (${tree.stats.totalOperations} HTTP operations)** at \`https://api.dexmond.com\`.

| Client | Artifact | Coverage | Format |
|---|---|---|---|
| **Postman** | [\`dexmond-unified-api.postman_collection.json\`](dexmond-unified-api.postman_collection.json) | All ${tree.stats.totalPaths} OpenAPI paths (${tree.stats.totalOperations} ops) + all ${tree.stats.totalServices} \`/v1/execute\` services + 10 SpaceXSI Grok BYOK connectors + MCP | Postman Collection v2.1.0 |
| **Insomnia** | [\`dexmond-unified-api.insomnia.json\`](dexmond-unified-api.insomnia.json) | All ${tree.stats.totalPaths} OpenAPI paths (${tree.stats.totalOperations} ops) + all ${tree.stats.totalServices} \`/v1/execute\` services + Production environment | Insomnia v4 Export |
| **Bruno** | [\`bruno/\`](bruno/) | ${bruCount} native \`.bru\` requests across all ${tree.stats.totalPaths} OpenAPI paths (${tree.stats.totalOperations} ops) + all 4 native BYOK AI providers + MCP + \`Production\` secret env | Bruno v1 (Git-friendly) |

---

## 1-Click Import Instructions

### Postman (v2.1)
1. Open **Postman** and click **Import** (top-left).
2. Drag and drop \`collections/dexmond-unified-api.postman_collection.json\` (or import via raw GitHub URL).
3. Open the collection's **Variables** tab and populate \`DEXMOND_API_KEY\` (plus any BYOK provider keys you plan to call) in the **Current Value** column — never commit secrets.
4. Start with **01 - Discovery & Health → GET /v1/health** or **07 - Streamable-HTTP MCP → POST /mcp** (both work with zero API key!).

### Insomnia (v4)
1. Open **Insomnia** → **Import** → **From File**.
2. Select \`collections/dexmond-unified-api.insomnia.json\`.
3. Click the **Environment** selector (top-left), choose **Base Environment** / **Production (api.dexmond.com)**, and enter your local keys.
4. Send **GET /v1/health** or **POST /mcp** to verify connectivity immediately.

### Bruno (Git-Native, Local-First)
1. Open **Bruno** → **Open Collection**.
2. Select the \`collections/bruno\` directory directly.
3. Select the **Production** environment (top-right) and fill in the \`vars:secret\` fields (\`DEXMOND_API_KEY\`, \`OPENAI_API_KEY\`, \`ANTHROPIC_API_KEY\`, \`GEMINI_API_KEY\`, \`XAI_API_KEY\`) — Bruno keeps secret values strictly out of Git.

---

## Folder Organization

1. **01 - Discovery & Health** — \`/v1/health\`, \`/v1/catalog\`, \`/v1/modules\`, \`/v1/tools\`, \`/v1/openapi.json\`, \`/v1/models\`, \`/v1/chat/completions\`
2. **02 - OpenAI BYOK (I-21..I-26)** — Responses, Conversations, Images, Audio (STT/TTS/Translation), Realtime ephemeral sessions, Embeddings, Moderations, Files, Vector Stores, Batches, Fine-Tuning, Evals, Containers
3. **03 - Anthropic Claude BYOK (I-27..I-28)** — Capabilities, Models, Health, \`/v1/anthropic/messages\`, \`/v1/anthropic/messages/count_tokens\`
4. **04 - Google Gemini BYOK (I-29..I-30)** — Capabilities, Models, Health, \`/v1/gemini/generate\`, \`/v1/gemini/embeddings\`
5. **05 - SpaceXSI Grok BYOK (I-11..I-20)** — Dedicated \`/v1/execute\` templates for all 10 Grok connectors (\`I-11\` Text & Tools through \`I-20\` Collections Search)
6. **06 - EU Sovereign Shield** — \`/v1/shield/chat/completions\`, \`/v1/shield/responses\`, \`/v1/shield/mcp\`, \`/v1/proxy/chat/completions\`
7. **07 - Streamable-HTTP MCP** — \`POST /mcp\` (\`initialize\`, \`tools/list\`, \`tools/call\`), signed \`/v1/mcp/scorecard\`, and \`/v1/mcp/badge.svg\`
8. **08 - Unified Execute & Jobs** — \`/v1/execute\` (plus a subfolder with ready-to-run templates for **all ${tree.stats.totalServices} services**), \`/v1/execute/pipeline\`, \`/v1/jobs\`, \`/v1/webhooks\`, and HTTP 402 \`/v1/x402/*\`
9. **09 - Billing & Proof Keys** — Hybrid Ed25519 + NIST FIPS-204 ML-DSA-65 proof public key & verification, plans, unit economics, usage, analytics, and scoped child key management

---

## Environment Variables & BYOK Header Reference

| Variable | Header Sent | Used By | Notes |
|---|---|---|---|
| \`{{BASE_URL}}\` | *(Request URL)* | All requests | Defaults to \`https://api.dexmond.com\` |
| \`{{DEXMOND_API_KEY}}\` | \`X-Dexmond-Key\` (or \`Authorization: Bearer\`) | Authenticated endpoints | Public discovery (\`/v1/health\`, \`/v1/catalog\`, \`/v1/modules\`, \`/v1/tools\`, \`POST /mcp\` discovery) needs no key |
| \`{{OPENAI_API_KEY}}\` | \`X-OpenAI-Key\` / \`X-Provider-Key\` / \`X-Upstream-Api-Key\` | OpenAI \`I-21..I-26\`, EU Shield | BYOK-only; zero server-side key retention |
| \`{{ANTHROPIC_API_KEY}}\` | \`X-Anthropic-Key\` | Anthropic Claude \`I-27..I-28\` | BYOK-only; requires \`transfer_consent: ["anthropic"]\` |
| \`{{GEMINI_API_KEY}}\` | \`X-Gemini-Key\` | Google Gemini \`I-29..I-30\` | Forwarded upstream strictly via \`x-goog-api-key\` header (never URL query param); requires \`transfer_consent: ["gemini"]\` |
| \`{{XAI_API_KEY}}\` | \`X-XAI-Key\` | SpaceXSI Grok \`I-11..I-20\` | BYOK-only; \`store: false\` enforced; requires \`transfer_consent: ["grok"]\` |

### Safety & Governance Defaults
- **Zero hardcoded secrets:** Every collection uses template placeholders only.
- **Dry-run by default on service examples:** \`/v1/execute\` templates include \`"dry_run": true\` so you can inspect schemas and credit estimates before spending credits.
- **Explicit human confirmation for destructive/high-cost calls:** Operations gated by \`X-Dexmond-Confirm-Action\` (deleting stored OpenAI responses, creating 24h batches, or starting fine-tuning jobs) ship with that header **disabled by default** — never configure it as a standing approval header; enable it only per individual human-reviewed request.

---

## Regenerating & Verifying Locally

Both scripts use **pure Node.js stdlib** (zero \`npm install\` required):

\`\`\`bash
# Regenerate all three collections from live https://api.dexmond.com/v1/openapi.json + /v1/catalog
node scripts/generate_collections.mjs

# Validate JSON/Bruno syntax, 100% OpenAPI path coverage, zero secrets & safety defaults
node scripts/verify_collections.mjs
\`\`\`
`;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const openapi = args.openapiPath
    ? JSON.parse(fs.readFileSync(args.openapiPath, 'utf8'))
    : await fetchJson(`${args.baseUrl}/v1/openapi.json`);
  const catalog = args.catalogPath
    ? JSON.parse(fs.readFileSync(args.catalogPath, 'utf8'))
    : await fetchJson(`${args.baseUrl}/v1/catalog`);

  const tree = buildCanonicalTree(openapi, catalog);
  fs.mkdirSync(COLLECTIONS_DIR, { recursive: true });

  const postman = generatePostman(tree);
  fs.writeFileSync(
    path.join(COLLECTIONS_DIR, 'dexmond-unified-api.postman_collection.json'),
    `${JSON.stringify(postman, null, 2)}\n`
  );

  const insomnia = generateInsomnia(tree);
  fs.writeFileSync(
    path.join(COLLECTIONS_DIR, 'dexmond-unified-api.insomnia.json'),
    `${JSON.stringify(insomnia, null, 2)}\n`
  );

  const bruCount = generateBruno(tree);

  const readme = generateReadme(tree, bruCount);
  fs.writeFileSync(path.join(COLLECTIONS_DIR, 'README.md'), readme);

  console.log(
    JSON.stringify(
      {
        ok: true,
        openapi_version: openapi.openapi,
        api_version: openapi.info?.version,
        paths_covered: tree.stats.totalPaths,
        operations_covered: tree.stats.totalOperations,
        catalog_services_covered: tree.stats.totalServices,
        bruno_request_files: bruCount,
        outputs: [
          'collections/dexmond-unified-api.postman_collection.json',
          'collections/dexmond-unified-api.insomnia.json',
          'collections/bruno/',
          'collections/README.md',
        ],
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error('Collection generation failed:', err);
  process.exit(1);
});
