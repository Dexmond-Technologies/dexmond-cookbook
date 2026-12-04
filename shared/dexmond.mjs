/**
 * shared/dexmond.mjs
 * Zero-dependency Dexmond Commercial API & Public Demo client for cookbook recipes.
 */
import crypto from 'node:crypto';

export const COMMERCE_URL = process.env.DEXMOND_API_URL || 'https://dexmond.com/api/v1/commerce.php';
export const DEMO_URL = process.env.DEXMOND_DEMO_URL || 'https://dexmond.com/api/demo.php';

export async function callDexmond(service, operation, payload = {}, opts = {}) {
  const apiKey = (opts.apiKey || process.env.DEXMOND_API_KEY || '').trim();
  const useDemo = Boolean(opts.demo) || (!apiKey && opts.allowDemoFallback);

  if (useDemo) {
    const res = await fetch(DEMO_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'dexmond-cookbook/1.0' },
      body: JSON.stringify({ demo: `${service}.${operation}`, input: payload }),
    });
    const json = await res.json();
    if (!res.ok || !json.ok) {
      throw new Error(`Demo API HTTP ${res.status}: ${json.error || 'Unknown error'}`);
    }
    return json;
  }

  if (!apiKey) {
    throw new Error(
      'DEXMOND_API_KEY is not set. Run with --demo for zero-signup preview, or get 250 free starter credits at https://dexmond.com/register.php'
    );
  }

  const idemKey = opts.idempotencyKey || `cb_${crypto.randomBytes(8).toString('hex')}`;
  const res = await fetch(COMMERCE_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      'Idempotency-Key': idemKey,
      'User-Agent': 'dexmond-cookbook/1.0',
    },
    body: JSON.stringify({ service, operation, ...payload }),
  });
  const json = await res.json();
  if (!res.ok || !json.ok) {
    throw new Error(`Dexmond API HTTP ${res.status}: ${json.error || 'Unknown error'}`);
  }
  return json;
}
