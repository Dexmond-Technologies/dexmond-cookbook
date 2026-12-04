# Recipe 11 — Express, Next.js & Vercel AI SDK Drop-In Middleware (`@dexmond/sdk@3.3.0+`)

Protect `/api/chat`, Next.js App Router routes, and Vercel AI SDK `wrapLanguageModel` calls with zero extra dependencies.

## Production Usage (`npm install @dexmond/sdk`)

```js
import express from 'express';
import { DexmondClient } from '@dexmond/sdk';
import { createExpressGuard, createVercelAiMiddleware } from '@dexmond/sdk/middleware';

const app = express();
app.use(express.json());
const dx = new DexmondClient({ apiKey: process.env.DEXMOND_API_KEY });

// 1. Express middleware (blocks prompt injection with HTTP 400, redacts PII)
app.use('/api/chat', createExpressGuard(dx, { mode: 'block', redactPii: true }));

// 2. Vercel AI SDK middleware (guards input prompt & redacts leaked secrets from model output)
const middleware = createVercelAiMiddleware(dx, { mode: 'block', redactOutput: true });
```

## Run Zero-Signup Demo

```bash
node recipes/11-express-nextjs-vercel-ai-middleware/middleware_demo.mjs --demo
```
