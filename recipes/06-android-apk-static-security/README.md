# 06 — Android APK Static Security Audit & Batch Artifact Hashing

Inspect Android APK files purely in memory (zero disk persistence) with `prolab.apk_inspect` and compute multi-artifact SHA-256/SHA-512/BLAKE2b hashes in a single batch call with `mie.hash_batch`.

```bash
export DEXMOND_API_KEY="dx_live_YOUR_KEY"
node recipes/06-android-apk-static-security/hash_and_inspect.mjs ./app-release.apk
```
