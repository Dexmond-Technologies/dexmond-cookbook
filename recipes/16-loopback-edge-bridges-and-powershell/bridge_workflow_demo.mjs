#!/usr/bin/env node
/**
 * Recipe 16: Loopback Edge Agent Bridge Workflow (Sentinel 2.0 + Android ProLab)
 *
 * Demonstrates:
 *   1. Read-only capability discovery & inspection (200 OK)
 *   2. Fail-closed mutation gate without X-Dexmond-Confirm-Action (403 Forbidden)
 *   3. Confirmed mutation execution with X-Dexmond-Confirm-Action: true (200 OK)
 *
 * Usage:
 *   node recipes/16-loopback-edge-bridges-and-powershell/bridge_workflow_demo.mjs --demo
 *   PROLAB_BRIDGE_TOKEN=... node recipes/16-loopback-edge-bridges-and-powershell/bridge_workflow_demo.mjs
 */
import http from 'node:http';
import assert from 'node:assert/strict';

const isDemo = process.argv.includes('--demo');

async function startDemoBridge() {
  const token = 'demo_loopback_secret_token';
  const server = http.createServer((req, res) => {
    const auth = req.headers.authorization || '';
    if (req.url === '/v1/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: true, module: 'dexmond-edge-bridge-demo', version: '1.1.0', mutations_enabled: true }));
    }
    if (auth !== `Bearer ${token}`) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: 'Unauthorized' }));
    }
    let raw = '';
    req.on('data', (c) => { raw += c.toString('utf8'); });
    req.on('end', () => {
      const payload = raw ? JSON.parse(raw) : {};
      if (req.url === '/v1/execute' && payload.operation === 'prolab.devices.list') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: true, access_class: 'read_only', devices: [{ serial: 'PIXEL8_DEMO', state: 'device' }] }));
      }
      if (req.url === '/v1/execute' && payload.operation === 'prolab.device.reboot') {
        if (req.headers['x-dexmond-confirm-action'] !== 'true') {
          res.writeHead(403, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ ok: false, code: 'CONFIRMATION_REQUIRED', error: 'Pass X-Dexmond-Confirm-Action: true after human authorization.' }));
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: true, access_class: 'state_mutating', confirmed: true, operation: 'prolab.device.reboot' }));
      }
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Not found' }));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  return { server, url: `http://127.0.0.1:${port}`, token };
}

async function main() {
  let demo = null;
  let baseUrl = (process.env.PROLAB_BRIDGE_URL || 'http://127.0.0.1:18765').replace(/\/+$/, '');
  let token = process.env.PROLAB_BRIDGE_TOKEN || '';

  if (isDemo) {
    demo = await startDemoBridge();
    baseUrl = demo.url;
    token = demo.token;
  } else if (!token) {
    console.error('Set PROLAB_BRIDGE_TOKEN or pass --demo for a self-contained loopback test.');
    process.exit(1);
  }

  try {
    const health = await (await fetch(`${baseUrl}/v1/health`)).json();
    assert.equal(health.ok, true);

    const listRes = await fetch(`${baseUrl}/v1/execute`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ operation: 'prolab.devices.list', input: {} }),
    });
    const listJson = await listRes.json();
    assert.equal(listRes.status, 200);
    assert.equal(listJson.ok, true);

    if (isDemo) {
      // Unconfirmed mutation MUST fail closed with HTTP 403
      const deniedRes = await fetch(`${baseUrl}/v1/execute`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ operation: 'prolab.device.reboot', input: { serial: 'PIXEL8_DEMO', mode: 'normal' } }),
      });
      assert.equal(deniedRes.status, 403);

      // Explicitly confirmed mutation succeeds with HTTP 200
      const confirmedRes = await fetch(`${baseUrl}/v1/execute`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'X-Dexmond-Confirm-Action': 'true',
        },
        body: JSON.stringify({ operation: 'prolab.device.reboot', input: { serial: 'PIXEL8_DEMO', mode: 'normal' } }),
      });
      const confirmedJson = await confirmedRes.json();
      assert.equal(confirmedRes.status, 200);
      assert.equal(confirmedJson.confirmed, true);
    }

    console.log(JSON.stringify({
      recipe: '16-loopback-edge-bridges-and-powershell',
      mode: isDemo ? 'demo_loopback' : 'live_bridge',
      health_ok: health.ok,
      devices_checked: true,
      two_key_mutation_gate_verified: isDemo,
    }, null, 2));
  } finally {
    if (demo) demo.server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
