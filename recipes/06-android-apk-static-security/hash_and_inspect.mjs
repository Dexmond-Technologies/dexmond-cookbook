#!/usr/bin/env node
import fs from 'node:fs';
import { callDexmond } from '../../shared/dexmond.mjs';

const apkPath = process.argv[2];
if (apkPath && fs.existsSync(apkPath)) {
  const apkB64 = fs.readFileSync(apkPath).toString('base64');
  const res = await callDexmond('prolab', 'apk_inspect', { filename: apkPath, content_base64: apkB64 });
  console.log(JSON.stringify(res.data, null, 2));
} else {
  // Demonstrates batch multi-artifact cryptographic hashing (up to 50 items per request)
  const res = await callDexmond('mie', 'hash_batch', {
    items: [
      { id: 'release-manifest', data: 'AndroidManifest.xml build v3.2.0' },
      { id: 'checksum-sbom', data: 'sha256-verified-artifact-bundle' },
    ],
  });
  console.log(JSON.stringify(res.data, null, 2));
}
