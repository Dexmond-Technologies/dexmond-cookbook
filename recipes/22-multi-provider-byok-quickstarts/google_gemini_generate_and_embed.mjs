#!/usr/bin/env node
/**
 * Recipe 22.3 (Node.js): Google Gemini GenerateContent (Sync + SSE Streaming) & Embeddings (Header-Only BYOK)
 *
 * Uses @dexmond/sdk >= 3.9.0 against the live Dexmond Unified API (https://api.dexmond.com).
 * Strictly BYOK-only: your key travels in X-Gemini-Key -> upstream x-goog-api-key header (NEVER URL ?key=).
 *
 * Required environment variables:
 *   DEXMOND_API_KEY   - Dexmond Unified API key (dx_live_...)
 *   GEMINI_API_KEY    - Your BYOK Google Gemini API key (omitted in --dry-run)
 *
 * Optional:
 *   DEXMOND_UNIFIED_URL - Override API base URL (default: https://api.dexmond.com)
 *   GEMINI_MODEL        - Override generate model (default: gemini-3.5-flash-lite; flagship: gemini-3.8-flash)
 *   --dry-run           - Estimate credits without calling Google upstream
 */
import { DexmondUnifiedClient } from '@dexmond/sdk/unified';

const dryRun = process.argv.includes('--dry-run');
const baseUrl = (process.env.DEXMOND_UNIFIED_URL || 'https://api.dexmond.com').replace(/\/+$/, '');
const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

function requireEnv(name) {
  const value = (process.env[name] || '').trim();
  if (!value) {
    console.error(`Error: ${name} environment variable is required. Export ${name} and re-run.`);
    process.exit(1);
  }
  return value;
}

const dexmondKey = requireEnv('DEXMOND_API_KEY');
const geminiKey = dryRun ? (process.env.GEMINI_API_KEY || '').trim() : requireEnv('GEMINI_API_KEY');

const client = new DexmondUnifiedClient({ apiKey: dexmondKey, baseUrl });

async function main() {
  // 1. Synchronous Gemini GenerateContent (I-29: POST /v1/gemini/generate)
  const syncRes = await client.geminiGenerate(
    {
      model,
      transfer_consent: ['gemini'],
      system: 'You are a concise EU cloud security architect.',
      prompt:
        'Explain in two sentences why header-only API key transport prevents key leakage in access logs for customer alice@acme.eu.',
      maxOutputTokens: 256,
      dlp_mode: 'redact',
      restore_pii: true,
    },
    { geminiKey, signReceipt: true, dryRun }
  );

  console.log(`=== 1. Gemini GenerateContent Sync (${model}, I-29) ===`);
  console.log(
    JSON.stringify(
      {
        dry_run: Boolean(syncRes.dry_run),
        model: syncRes.output?.model || model,
        output_text: syncRes.output?.output_text ?? null,
        upstream_key_transport: syncRes.output?.privacy?.upstream_key_transport ?? 'x-goog-api-key_header_only',
        dlp_redactions: syncRes.output?.privacy?.dlp?.total_redactions ?? null,
        receipt_signed: Boolean(syncRes.proof_receipt),
      },
      null,
      2
    )
  );

  // 2. Gemini Vector Embeddings (I-30: POST /v1/gemini/embeddings with gemini-embedding-001)
  const embedRes = await client.geminiEmbeddings(
    {
      model: 'gemini-embedding-001',
      transfer_consent: ['gemini'],
      texts: [
        'EU sovereign runtime PII redaction before upstream LLM calls',
        'Header-only BYOK transport with zero server-side key retention',
      ],
      taskType: 'RETRIEVAL_DOCUMENT',
      outputDimensionality: 768,
    },
    { geminiKey, dryRun }
  );

  console.log('\n=== 2. Gemini Embeddings (gemini-embedding-001, I-30) ===');
  console.log(
    JSON.stringify(
      {
        dry_run: Boolean(embedRes.dry_run),
        model: embedRes.output?.model || 'gemini-embedding-001',
        mode: embedRes.output?.mode ?? null,
        count: embedRes.output?.count ?? null,
        dimensions: embedRes.output?.embeddings?.[0]?.dimensions ?? null,
      },
      null,
      2
    )
  );

  if (dryRun) {
    console.log('\n[dry-run] Skipping live Gemini SSE streaming call.');
    return;
  }

  // 3. Streaming Gemini GenerateContent SSE (I-29: POST /v1/gemini/generate, stream: true)
  console.log(`\n=== 3. Gemini GenerateContent SSE Stream (${model}) ===`);
  for await (const chunk of client.geminiGenerateStream(
    {
      model,
      transfer_consent: ['gemini'],
      prompt: 'Give 3 bullet points on securing multi-provider BYOK AI APIs.',
      maxOutputTokens: 200,
      dlp_mode: 'redact',
      restore_pii: true,
    },
    { geminiKey }
  )) {
    const parts = chunk?.candidates?.[0]?.content?.parts || [];
    for (const part of parts) {
      if (typeof part?.text === 'string' && !part.thought) {
        process.stdout.write(part.text);
      }
    }
  }
  process.stdout.write('\n');
}

main().catch((err) => {
  console.error(`Google Gemini quickstart failed: ${err.message}`);
  process.exit(1);
});
