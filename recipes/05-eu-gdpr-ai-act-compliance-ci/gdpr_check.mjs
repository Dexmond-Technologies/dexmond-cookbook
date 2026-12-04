#!/usr/bin/env node
import { callDexmond } from '../../shared/dexmond.mjs';

const demo = process.argv.includes('--demo');
const spec =
  'Our HR platform scores job applicants using automated biometric emotion analysis and transfers employee records to US cloud servers with indefinite retention and no opt-out mechanism.';

const res = await callDexmond('law', 'gdpr_screen', { text: spec, jurisdiction: 'EU' }, { demo });
console.log(JSON.stringify(res.data, null, 2));
