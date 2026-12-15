#!/usr/bin/env node
/**
 * Recipe 22.2 (Node.js): Anthropic Claude Messages API (Sync + SSE Streaming + count_tokens)
 *
 * Uses @dexmond/sdk >= 3.9.0 against the live Dexmond Unified API (https://api.dexmond.com).
 * Strictly BYOK-only: your key travels in the X-Anthropic-Key header (zero key retention).
 *
 * Required environment variables:
 *   DEXMOND_API_KEY    - Dexmond Unified API key (dx_live_...)
 *   ANTHROPIC_API_KEY  - Your BYOK Anthropic key (omitted in --dry-run)
 *
 * Optional:
 *   DEXMOND_UNIFIED_URL - Override API base URL (default: https://api.dexmond.com)
 *   ANTHROPIC_MODEL     - Override model (default: claude-sonnet-5-5; fast alt: claude-haiku-4-5-20251001)
 *   --dry-run           - Estimate credits without calling Anthropic upstream
 */
import { DexmondUnifiedClient } from '@dexmond/sdk/unified';

const dryRun = process.argv.includes('--dry-run');
const baseUrl = (process.env.DEXMOND_UNIFIED_URL || 'https://api.dexmond.com').replace(/\/+$/, '');
const model = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';

function requireEnv(name) {
  const value = (process.env[name] || '').trim();
  if (!value) {
    console.error(`Error: ${name} environment variable is required. Export ${name} and re-run.`);
    process.exit(1);
  }
  return value;
}

const dexmondKey = requireEnv('DEXMOND_API_KEY');
const anthropicKey = dryRun ? (process.env.ANTHROPIC_API_KEY || '').trim() : requireEnv('ANTHROPIC_API_KEY');

const client = new DexmondUnifiedClient({ apiKey: dexmondKey, baseUrl });

async function main() {
  const messages = [
    {
      role: 'user',
      content:
        'Summarize GDPR Article 49 explicit consent in two bullet points for customer alice@acme.eu (IBAN IE29AIBK93115212345678).',
    },
  ];

  // 1. Pre-flight token count (I-28: POST /v1/anthropic/messages/count_tokens)
  const tokenCount = await client.anthropicCountTokens(
    {
      model,
      transfer_consent: ['anthropic'],
      system: 'You are a concise EU compliance engineering assistant.',
      messages,
    },
    { anthropicKey, dryRun }
  );

  console.log('=== 1. Anthropic count_tokens (I-28) ===');
  console.log(
    JSON.stringify(
      {
        dry_run: Boolean(tokenCount.dry_run),
        model: tokenCount.output?.model || model,
        input_tokens: tokenCount.output?.input_tokens ?? null,
        credits_charged: tokenCount.credits_charged ?? tokenCount.credits_required ?? null,
      },
      null,
      2
    )
  );

  // 2. Synchronous Claude Messages call (I-27: POST /v1/anthropic/messages) with EU DLP redaction + restoration
  const syncRes = await client.anthropicMessages(
    {
      model,
      transfer_consent: ['anthropic'],
      max_tokens: 256,
      system: 'You are a concise EU compliance engineering assistant.',
      messages,
      dlp_mode: 'redact',
      restore_pii: true,
    },
    { anthropicKey, signReceipt: true, dryRun }
  );

  console.log('\n=== 2. Anthropic Messages Sync (I-27) ===');
  console.log(
    JSON.stringify(
      {
        dry_run: Boolean(syncRes.dry_run),
        model: syncRes.output?.model || model,
        output_text: syncRes.output?.output_text ?? null,
        usage: syncRes.output?.usage ?? null,
        dlp_redactions: syncRes.output?.privacy?.dlp?.total_redactions ?? null,
        receipt_signed: Boolean(syncRes.proof_receipt),
      },
      null,
      2
    )
  );

  if (dryRun) {
    console.log('\n[dry-run] Skipping live Anthropic SSE streaming call.');
    return;
  }

  // 3. Streaming Claude Messages SSE (fast model example: claude-haiku-4-5-20251001)
  const streamModel = process.env.ANTHROPIC_STREAM_MODEL || 'claude-haiku-4-5-20251001';
  console.log(`\n=== 3. Anthropic Messages SSE Stream (${streamModel}) ===`);
  for await (const event of client.anthropicMessagesStream(
    {
      model: streamModel,
      transfer_consent: ['anthropic'],
      max_tokens: 180,
      messages: [
        {
          role: 'user',
          content: 'List 3 zero-retention security best practices for BYOK LLM gateways in one line each.',
        },
      ],
      dlp_mode: 'redact',
      restore_pii: true,
    },
    { anthropicKey }
  )) {
    if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta' && typeof event.delta.text === 'string') {
      process.stdout.write(event.delta.text);
    }
  }
  process.stdout.write('\n');
}

main().catch((err) => {
  console.error(`Anthropic Claude quickstart failed: ${err.message}`);
  process.exit(1);
});
