#!/usr/bin/env node
/**
 * Recipe 17: Unified API v1.4 Operational Modules & TeslaForge RF Physics Demo
 *
 * Usage:
 *   node recipes/17-unified-api-v14-pq-autodrone-remediation/unified_v14_demo.mjs --demo
 *   DEXMOND_UNIFIED_API_URL=http://127.0.0.1:8790 DEXMOND_API_KEY=dx_live_... node recipes/17-unified-api-v14-pq-autodrone-remediation/unified_v14_demo.mjs
 */
import assert from 'node:assert/strict';

const isDemo = process.argv.includes('--demo');
const DEMO_URL = process.env.DEXMOND_DEMO_URL || 'https://dexmond.com/api/demo.php';
const UNIFIED_URL = (process.env.DEXMOND_UNIFIED_API_URL || 'https://api.dexmond.com').replace(/\/+$/, '');
const API_KEY = process.env.DEXMOND_API_KEY || '';

async function main() {
  if (isDemo) {
    // 1. Live TeslaForge RF / LC resonance calculation (Wheeler + Medhurst + Toroid)
    const tcRes = await fetch(DEMO_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        demo: 'teslacoil.design_calc',
        input: {
          secondary_radius_m: 0.055,
          secondary_height_m: 0.50,
          secondary_turns: 950,
          toroid_major_dia_m: 0.35,
          toroid_minor_dia_m: 0.10,
          primary_capacitance_nf: 30.0,
          primary_inner_radius_m: 0.09,
          primary_outer_radius_m: 0.22,
          primary_turns: 9,
        },
      }),
    });
    if (tcRes.status === 429) {
      console.log(JSON.stringify({ recipe: '17-unified-api-v14', mode: 'demo', rate_limited_429: true }, null, 2));
      return;
    }
    const tc = await tcRes.json();
    assert.equal(tcRes.status, 200, `Expected HTTP 200, got ${tcRes.status}: ${JSON.stringify(tc)}`);
    assert.equal(tc.ok, true);
    assert.ok(tc.data?.secondary?.loaded_freq_khz > 50);

    // 2. Live Unified API health check
    const healthRes = await fetch(`${UNIFIED_URL}/v1/health`);
    const health = await healthRes.json();

    console.log(JSON.stringify({
      recipe: '17-unified-api-v14-pq-autodrone-remediation',
      mode: 'demo',
      teslacoil_physics: {
        inductance_mh: tc.data.secondary.inductance_mh,
        loaded_freq_khz: tc.data.secondary.loaded_freq_khz,
        required_primary_uh: tc.data.primary_tuning.required_inductance_uh,
        detune_pct: tc.data.primary_tuning.measured_primary.detune_pct,
      },
      unified_api_health: {
        url: `${UNIFIED_URL}/v1/health`,
        status: healthRes.status,
        version: health.version || health.api_version || null,
      },
    }, null, 2));
    return;
  }

  if (!API_KEY) {
    console.error('Set DEXMOND_API_KEY or pass --demo.');
    process.exit(1);
  }

  // Live Unified API v1.4: discover tools in Claude format + execute B-12 Pilot Release Gate
  const tools = await (await fetch(`${UNIFIED_URL}/v1/tools?format=claude`)).json();
  const gateRes = await fetch(`${UNIFIED_URL}/v1/execute`, {
    method: 'POST',
    headers: { 'X-API-Key': API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      service_id: 'B-12',
      input: {
        manifest: { pilot_name: 'sim-demo', version: '1.0.0', stage: 'simulation', artifact_sha256: '0'.repeat(64) },
        target_environment: 'simulation',
      },
    }),
  });
  const gate = await gateRes.json();
  console.log(JSON.stringify({
    recipe: '17-unified-api-v14-pq-autodrone-remediation',
    mode: 'live_unified_v14',
    claude_tool_count: tools.tools?.length ?? 0,
    b12_gate_status: gateRes.status,
    b12_result: gate,
  }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
