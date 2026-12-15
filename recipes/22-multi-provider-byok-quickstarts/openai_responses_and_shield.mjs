#!/usr/bin/env node
/**
 * Recipe 22.1 (Node.js): OpenAI Responses API, EU Shield PII Redaction + SSE Streaming, Embeddings & Moderation
 *
 * Uses @dexmond/sdk >= 3.9.0 against the live Dexmond Unified API (https://api.dexmond.com).
 *
 * Required environment variables:
 *   DEXMOND_API_KEY   - Dexmond Unified API key (dx_live_...)
 *   OPENAI_API_KEY    - Your BYOK OpenAI key (sent strictly in X-OpenAI-Key header; omitted in --dry-run)
 *
 * Optional:
 *   DEXMOND_UNIFIED_URL - Override API base URL (default: https://api.dexmond.com)
 *   OPENAI_MODEL        - Override model (default: gpt-6-luna)
 *   --dry-run           - Estimate credits without calling OpenAI upstream (no OPENAI_API_KEY required)
 */
import { DexmondUnifiedClient } from '@dexmond/sdk/unified';

const dryRun = process.argv.includes('--dry-run');
const baseUrl = (process.env.DEXMOND_UNIFIED_URL || 'https://api.dexmond.com').replace(/\/+$/, '');
const model = process.env.OPENAI_MODEL || 'gpt-6-luna';

function requireEnv(name) {
  const value = (process.env[name] || '').trim();
  if (!value) {
    console.error(`Error: ${name} environment variable is required. Export ${name} and re-run.`);
    process.exit(1);
  }
  return value;
}

const dexmondKey = requireEnv('DEXMOND_API_KEY');
const openaiKey = dryRun ? (process.env.OPENAI_API_KEY || '').trim() : requireEnv('OPENAI_API_KEY');

const client = new DexmondUnifiedClient({ apiKey: dexmondKey, baseUrl });

async function main() {
  // 1. OpenAI Responses API with strict structured JSON Schema output (gpt-6-luna)
  const structured = await client.openaiResponses(
    {
      model,
      transfer_consent: ['openai'],
      input: 'Classify the security severity of an unauthenticated PostgreSQL table with RLS disabled.',
      text: {
        format: {
          type: 'json_schema',
          name: 'security_triage',
          strict: true,
          schema: {
            type: 'object',
            additionalProperties: false,
            required: ['severity', 'summary', 'remediation'],
            properties: {
              severity: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
              summary: { type: 'string' },
              remediation: { type: 'string' },
            },
          },
        },
      },
    },
    { openaiKey, signReceipt: true, dryRun }
  );

  console.log('=== 1. Structured JSON Response (gpt-6-luna) ===');
  console.log(
    JSON.stringify(
      {
        dry_run: Boolean(structured.dry_run),
        model: structured.output?.model || model,
        structured_output: structured.output?.structured_output ?? null,
        credits_charged: structured.credits_charged ?? structured.credits_required ?? null,
        receipt_signed: Boolean(structured.proof_receipt),
      },
      null,
      2
    )
  );

  // 2. EU Shield Responses: redact EU PII before upstream OpenAI call and restore on return
  const piiPrompt =
    'Draft a one-sentence confirmation for customer alice@acme.eu regarding invoice payout to IBAN IE29AIBK93115212345678.';
  const shielded = await client.shieldResponses(
    {
      model,
      transfer_consent: ['openai'],
      input: piiPrompt,
      dlp_mode: 'redact',
      restore_pii: true,
    },
    { openaiKey, signReceipt: true, dryRun }
  );

  console.log('\n=== 2. EU Shield Responses (PII Redact + Restore) ===');
  console.log(
    JSON.stringify(
      {
        dry_run: Boolean(shielded.dry_run),
        text: shielded.output?.text ?? null,
        dlp_redactions: shielded.output?.privacy?.dlp?.total_redactions ?? null,
        store: shielded.output?.privacy?.store ?? false,
      },
      null,
      2
    )
  );

  if (dryRun) {
    console.log('\n[dry-run] Skipping SSE streaming, embeddings, and moderation live calls.');
    return;
  }

  // 3. EU Shield Responses SSE Streaming with live chunk-boundary PII rehydration
  console.log('\n=== 3. EU Shield Responses SSE Stream ===');
  for await (const event of client.shieldResponsesStream(
    {
      model,
      transfer_consent: ['openai'],
      input: `Repeat this support ticket cleanly in one sentence: ${piiPrompt}`,
      dlp_mode: 'redact',
      restore_pii: true,
    },
    { openaiKey }
  )) {
    if (event.type === 'response.output_text.delta' && typeof event.delta === 'string') {
      process.stdout.write(event.delta);
    }
  }
  process.stdout.write('\n');

  // 4. OpenAI Embeddings (text-embedding-3-small)
  const embeddings = await client.openaiEmbeddings(
    {
      model: 'text-embedding-3-small',
      transfer_consent: ['openai'],
      input: ['EU GDPR Art. 49 explicit transfer consent', 'Zero-retention PII shielding'],
    },
    { openaiKey }
  );

  console.log('\n=== 4. OpenAI Embeddings ===');
  console.log(
    JSON.stringify(
      {
        model: embeddings.output?.model || 'text-embedding-3-small',
        vector_count: embeddings.output?.embeddings?.length ?? embeddings.output?.data?.length ?? null,
        dimensions:
          embeddings.output?.embeddings?.[0]?.dimensions ??
          embeddings.output?.data?.[0]?.embedding?.length ??
          null,
      },
      null,
      2
    )
  );

  // 5. OpenAI Omni Moderation (omni-moderation-latest)
  const moderation = await client.openaiModerations(
    {
      model: 'omni-moderation-latest',
      transfer_consent: ['openai'],
      input: 'Quarterly EU compliance audit passed with zero findings.',
    },
    { openaiKey }
  );

  console.log('\n=== 5. OpenAI Moderation ===');
  console.log(
    JSON.stringify(
      {
        model: moderation.output?.model || 'omni-moderation-latest',
        flagged: moderation.output?.flagged ?? moderation.output?.results?.[0]?.flagged ?? false,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(`OpenAI quickstart failed: ${err.message}`);
  process.exit(1);
});
