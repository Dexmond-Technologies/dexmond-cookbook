# Recipe 12 — FastAPI ASGI Middleware & `@dexmond_shield` Decorator (`dexmond-sdk==3.3.0+`)

Drop zero-dependency prompt-injection & DLP protection onto FastAPI/Starlette routes or LangChain/OpenAI Python agent tools.

## Production Usage (`pip install dexmond-sdk`)

```python
from fastapi import FastAPI
from dexmond import DexmondClient, DexmondASGIMiddleware, dexmond_shield

dx = DexmondClient()  # reads DEXMOND_API_KEY
app = FastAPI()
app.add_middleware(DexmondASGIMiddleware, client=dx, mode="block", paths=["/api/chat"])

@dexmond_shield(dx, mode="redact")
async def run_agent_tool(prompt: str) -> str:
    return f"Safe prompt received: {prompt}"
```

## Run Zero-Signup Demo

```bash
python3 recipes/12-fastapi-asgi-langchain-shield/asgi_shield_demo.py --demo
```
