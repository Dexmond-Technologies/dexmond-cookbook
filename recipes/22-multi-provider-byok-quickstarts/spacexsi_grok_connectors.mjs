#!/usr/bin/env node
/**
 * Recipe 22.4 (Node.js): SpaceXSI Grok BYOK Connectors — I-11 (Text & Tools) & I-12 (Live X Search)
 *
 * Uses @dexmond/sdk >= 3.9.0 against the live Dexmond Unified API (https://api.dexmond.com).
 * Strictly BYOK-only: your key travels in the X-XAI-Key header; store is always false server-side.
 *
 * Required environment variables:
 *   DEXMOND_API_KEY   - Dexmond Unified API key (dx_live_...)
 *   XAI_API_KEY       - Your BYOK SpaceXSI / xAI key (omitted in --dry-run)
 *
 * Optional:
 *   DEXMOND_UNIFIED_URL - Override API base URL (default: https://api.dexmond.com)
 *   XAI_MODEL           - Override model (default: grok-4.7)
 *   --dry-run           - Estimate credits without calling SpaceXSI upstream
 */
import { DexmondUnifiedClient } from '@dexmond/sdk/unified';

const dryRun = process.argv.includes('--dry-run');
const baseUrl = (process.env.DEXMOND_UNIFIED_URL || 'https://api.dexmond.com').replace(/\/+$/, '');
const model = process.env.XAI_MODEL || 'grok-4.7';

function requireEnv(name) {
  const value = (process.env[name] || '').trim();
  if (!value) {
    console.error(`Error: ${name} environment variable is required. Export ${name} and re-run.`);
    process.exit(1);
  }
  return value;
}

const dexmondKey = requireEnv('DEXMOND_API_KEY');
const xaiKey = dryRun ? (process.env.XAI_API_KEY || '').trim() : requireEnv('XAI_API_KEY');

const client = new DexmondUnifiedClient({ apiKey: dexmondKey, baseUrl });

async function main() {
  // 1. SpaceXSI I-11 (spacexsi-text): Text & Web Search Responses (grok-4.7, store: false)
  const textRes = await client.spacexsiText(
    {
      model,
      transfer_consent: ['grok'],
      system: 'You are a concise engineering analyst. Reply in 2 sentences.',
      prompt: 'What are the key benefits of stateless Streamable-HTTP MCP for enterprise AI agents?',
      web_search: true,
    },
    { xaiKey, signReceipt: true, dryRun }
  );

  console.log('=== 1. SpaceXSI I-11 Text & Tools (grok-4.7) ===');
  console.log(
    JSON.stringify(
      {
        dry_run: Boolean(textRes.dry_run),
        service_id: textRes.service_id || 'I-11',
        credits_charged: textRes.credits_charged ?? textRes.credits_required ?? null,
        output_text: textRes.output?.text ?? textRes.output?.output_text ?? null,
        receipt_signed: Boolean(textRes.proof_receipt),
      },
      null,
      2
    )
  );

  // 2. SpaceXSI I-12 (spacexsi-x-search): Live X Search
  const xSearchRes = await client.spacexsiXSearch(
    {
      model,
      transfer_consent: ['grok'],
      prompt: 'Summarize recent developer discussions on X about Model Context Protocol (MCP) security and tool pinning.',
      x_search: true,
    },
    { xaiKey, signReceipt: true, dryRun }
  );

  console.log('\n=== 2. SpaceXSI I-12 Live X Search ===');
  console.log(
    JSON.stringify(
      {
        dry_run: Boolean(xSearchRes.dry_run),
        service_id: xSearchRes.service_id || 'I-12',
        credits_charged: xSearchRes.credits_charged ?? xSearchRes.credits_required ?? null,
        output_text: xSearchRes.output?.text ?? xSearchRes.output?.output_text ?? null,
        citations: xSearchRes.output?.citations ?? null,
        receipt_signed: Boolean(xSearchRes.proof_receipt),
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(`SpaceXSI Grok quickstart failed: ${err.message}`);
  process.exit(1);
});
