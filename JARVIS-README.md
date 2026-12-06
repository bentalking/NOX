# JARVIS for Android

JARVIS is being added alongside NOX in this repository. Existing NOX files and workflows are not modified.

## Android APK
GitHub Actions builds a debug APK when files under `JARVIS-Android-Studio/` change or when the workflow is manually dispatched.

Workflow: **Actions → Build JARVIS APK → Run workflow**.

Download the `JARVIS-Android-APK` artifact from the completed run and extract `app-debug.apk`.

## Install
Transfer the APK to your Android device, open it and approve installation from that source if Android asks.

## AI backend
The APK includes a mobile interface and local chat history. To enable AI responses, deploy `JARVIS-Backend` on a private server with Docker Compose. Copy `.env.example` to `.env`, set a long random `JARVIS_API_KEY`, then run:

```sh
docker compose up -d --build
docker compose exec ollama ollama pull llama3.2
```

Expose the API only through HTTPS on a domain you control. The API container listens on port 8000 internally; the compose file binds it to localhost. Configure a reverse proxy with TLS and authentication boundary before remote use.

In the app Settings, enter the HTTPS API base URL and the same API key.

## Scope of v0.1
- Android WebView shell and mobile-first dashboard
- Chat UI with on-device conversation history
- Backend URL, API key and model settings
- FastAPI endpoint backed by Ollama
- Placeholder agent catalogue; autonomous tool execution and persistent semantic memory are future work

This is an early development build, not a fully hardened enterprise release. Review security, test restore procedures and protect the configured API key before using real personal data.
