#!/usr/bin/env node
import { callDexmond } from '../../shared/dexmond.mjs';

const demo = process.argv.includes('--demo');
const policy = {
  default_inbound: 'deny',
  rules: [
    { action: 'allow', protocol: 'tcp', port: 443, source_cidr: '0.0.0.0/0', comment: 'HTTPS Ingress' },
    { action: 'allow', protocol: 'tcp', port: 22, source_cidr: '100.64.0.0/10', comment: 'Tailnet Admin SSH' },
  ],
  waf_block_countries: ['KP'],
};

const res = await callDexmond('sentinel', 'policy_compile', policy, { demo });
console.log(JSON.stringify(res.data, null, 2));
