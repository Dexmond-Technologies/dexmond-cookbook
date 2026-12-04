#!/usr/bin/env node
import { callDexmond } from '../../shared/dexmond.mjs';

const demo = process.argv.includes('--demo');
const chunks = [
  { id: 'doc-1', text: 'Contact alice@acme.eu with AWS key AKIAIOSFODNN7EXAMPLE for staging.' },
  { id: 'doc-2', text: 'Wire refund to IE29AIBK93115212345678 before Friday.' },
  { id: 'doc-3', text: 'Clean public architecture overview with zero secrets.' },
];

if (demo) {
  const results = [];
  for (const item of chunks) {
    const r = await callDexmond('shield', 'dlp_scan', { text: item.text, redact: true }, { demo: true });
    results.push({ id: item.id, finding_count: r.data?.finding_count ?? 0, redacted_text: r.data?.redacted_text });
  }
  console.log(JSON.stringify({ mode: 'demo_sequential', results }, null, 2));
} else {
  const batch = await callDexmond('shield', 'dlp_batch', { items: chunks, redact: true });
  console.log(JSON.stringify(batch.data, null, 2));
}
