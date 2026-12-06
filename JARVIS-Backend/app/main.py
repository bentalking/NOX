import os
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field
import httpx

app = FastAPI(title="JARVIS API", version="0.1.0")
API_KEY = os.getenv("JARVIS_API_KEY", "")
OLLAMA_URL = os.getenv("OLLAMA_URL", "http://ollama:11434").rstrip("/")

class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=12000)
    model: str = Field(default="llama3.2", max_length=100)

@app.get("/health")
async def health():
    return {"status": "ok", "service": "jarvis-api"}

@app.post("/api/v1/chat")
async def chat(body: ChatRequest, x_api_key: str = Header(default="")):
    if not API_KEY or x_api_key != API_KEY:
        raise HTTPException(status_code=401, detail="Invalid API key")
    try:
        async with httpx.AsyncClient(timeout=120) as client:
            response = await client.post(
                f"{OLLAMA_URL}/api/generate",
                json={"model": body.model, "prompt": body.message, "stream": False},
            )
            response.raise_for_status()
            payload = response.json()
        return {"response": payload.get("response", ""), "model": body.model}
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"AI provider unavailable: {exc.__class__.__name__}")

