# 02 — RAG Batch Secret & PII Redactor (Up to 50 Chunks/Call)

Sanitize vector-store documents and customer support tickets before indexing or LLM context injection using `shield.dlp_batch` (up to 50 items per request in production) or single-item `--demo` mode.

```bash
node recipes/02-rag-batch-pii-redactor/redact_batch.mjs --demo
```
