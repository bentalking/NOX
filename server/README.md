# NOX Server

Kleiner Node-Server (≥ 20, keine Abhängigkeiten) für:

| Endpoint | Zweck |
|----------|-------|
| `POST /v1/trial/register` | Erststart je Geräte-Schlüssel speichern → Trial überlebt Neuinstallation |
| `POST /v1/vision/food` | Foto-Erkennung (Proxy zu OpenAI; Key bleibt auf dem Server) |
| `POST /v1/pay/quote` | Solana-Pay-Angebot (SOL/USDC, EUR-Kurs via CoinGecko, eindeutige Referenz) |
| `GET /v1/pay/status?ref=…` | Zahlung on-chain prüfen → signierter Lizenz-Token + Code |
| `POST /v1/license/redeem` | Lizenz-Code (`NOX-XXXX-XXXX-XXXX`) auf ein Gerät einlösen |
| `GET /pay` | Web-Bezahlseite (für Webseite / Direkt-Version) |
| `GET /health` | Healthcheck |

## Start
```bash
cp .env.example .env      # ausfüllen
npm run keygen            # Ed25519-Schlüsselpaar → privat in .env, public in App (VITE_LICENSE_PUBLIC_KEY)
node --env-file=.env index.mjs
npm test
```
Hinter einem HTTPS-Reverse-Proxy (Caddy/nginx) betreiben. Daten liegen in `DATA_FILE` (JSON) – regelmäßig sichern.

## Sicherheit
- Private Keys / API-Keys nur als Umgebungsvariablen, nie committen (`.env` ist in `.gitignore`).
- Empfangsadresse `SOLANA_RECEIVER` vor Livegang bestätigen. Der Server braucht **keinen** Wallet-Private-Key –
  er liest nur öffentliche Transaktionen.
- TODO: Play Integrity / App Attest für `/v1/trial/register` ergänzen (zusätzlicher Missbrauchsschutz).
