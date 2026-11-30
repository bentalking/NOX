# NOX Server

Node ≥ 20 (getestet mit 22/24), **keine npm-Abhängigkeiten**, ~40 MB RAM. Daten in einer JSON-Datei (`DATA_FILE`).

| Endpoint | Zweck |
|----------|-------|
| `POST /v1/trial/register` | Erststart je Geräte-Schlüssel → Trial überlebt Neuinstallation |
| `POST /v1/vision/food` | Optionaler Foto-Proxy. Kunden-Key pro Anfrage im Header `X-AI-Key` (kompatibel: `X-OpenAI-Key`), Anbieter per `X-AI-Provider` (`groq`/`openrouter`/`openai`, sonst am Key-Präfix erkannt) – der Key geht nur an die feste URL dieses Anbieters, nie gespeichert/geloggt. Ohne Kunden-Key: Server-Konfiguration `VISION_API_URL`/`VISION_API_KEY`/`VISION_MODEL` (optional); ohne beides → 401. Die App nutzt ihn **nicht** – sie ruft den gewählten Anbieter direkt auf. |
| `GET /v1/pay/price` | Live-Preis: 5 € in SOL / USDC |
| `POST /v1/pay/quote` | Solana-Pay-Angebot mit **eindeutiger reference** |
| `GET /v1/pay/status?reference=…` | Zahlung on-chain prüfen → Lizenz-Key + signiertes Token |
| `POST /v1/license/redeem` | Lizenz-Key (`NOX-XXXX-XXXX-XXXX`) auf ein Gerät einlösen |
| `POST /v1/admin/unlock` | Admin-Login in der App → dieses Gerät dauerhaft frei |
| `GET /pay` | Web-Bezahlseite (zeigt Key groß + Kopieren-Button) |
| `GET /admin` | Admin-Bereich: Login, Key-Generator, Keys auflisten/deaktivieren, Zahlungen |
| `GET /download` | Neueste Direkt-APK (`DOWNLOAD_APK_PATH`, Standard `data/nox-direct.apk`), `application/vnd.android.package-archive`, 404 wenn nicht vorhanden |
| `GET /health` | Healthcheck |

## Einrichtung
```bash
cp .env.example .env
npm run keygen                         # LICENSE_PRIVATE_KEY → .env, VITE_LICENSE_PUBLIC_KEY → App-Build
node admin.mjs hash-password --generate  # ADMIN_PASSWORD_HASH + ADMIN_SESSION_SECRET → .env
node --env-file=.env index.mjs         # lauscht auf HOST:PORT (Standard 127.0.0.1:8787)
npm test                               # Unit-/HTTP-Tests (RPC gemockt)
npm run test:live                      # Prüfung gegen echte Mainnet-Transaktionen (Netzwerk nötig)
```

systemd (Beispiel):
```ini
[Service]
WorkingDirectory=/opt/nox/server
EnvironmentFile=/opt/nox/server/.env
ExecStart=/usr/bin/node index.mjs
MemoryMax=150M
Restart=always
User=nox
```
Caddy: `nox.34-46-254-155.sslip.io { reverse_proxy 127.0.0.1:8787 }`

## Admin
- **Login:** `https://<server>/admin` mit `ADMIN_USER` + Passwort. Im Repo/Code steht nur der scrypt-Hash-Mechanismus,
  Hash und Passwort liegen ausschließlich in der Server-`.env`. Sitzung = HttpOnly/SameSite=Strict/Secure-Cookie (12 h),
  POSTs brauchen den Header `X-NOX-Admin: 1` (CSRF-Schutz), Login-Versuche sind gedrosselt (8 / 15 min pro IP).
- **In der App:** Profil → NOX Lifetime → „Admin-Login“ → gleiche Zugangsdaten → Gerät ist dauerhaft freigeschaltet.
- **Key-Generator (Web):** /admin → Anzahl + Notiz → „Keys erzeugen“ → kopieren / CSV.
- **Key-Generator (CLI, auf dem Server):**
  ```bash
  NOX_ADMIN_USER=albert node admin.mjs keys create 20 --note "TikTok Giveaway" --csv giveaway.csv
  node admin.mjs keys list --status unused
  node admin.mjs keys revoke NOX-ABCD-EFGH-JKLM
  node admin.mjs device unlock <geräte-id>
  ```
  (`NOX_SERVER_URL` Standard `http://127.0.0.1:8787`; Passwort wird abgefragt oder aus `NOX_ADMIN_PASSWORD` gelesen.)
- Keys sind einmalig: ein Key → ein Gerät. Gleiches Gerät darf erneut einlösen (Neuinstallation).
  Deaktivierte Keys können nicht mehr eingelöst werden; ein bereits freigeschaltetes Gerät verliert die Freischaltung beim
  nächsten Online-Start.

## Zahlungsprüfung (SOL / USDC)
Eine Zahlung gilt nur als bestätigt, wenn **alle** Bedingungen erfüllt sind:
1. Transaktion enthält die **eindeutige reference** des Checkouts (32 Zufallsbytes je Angebot).
2. Commitment **finalized**, `meta.err = null`.
3. **Empfänger** = `SOLANA_RECEIVER`; bei USDC nur Token-Konten mit owner = Empfänger **und** Mint
   `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v` (gefälschte Tokens zählen nicht).
4. **Betrag** in Basiseinheiten (Lamports / 10⁻⁶ USDC) ≥ Angebot – ganzzahlig, keine Rundungsfehler. Weniger → Status `underpaid`.
5. Blockzeit nicht vor Erstellung des Angebots.
6. **Eine Signatur bezahlt nur ein Angebot** (`usedSignatures`).
7. Angebot 30 min gültig; Zahlungen werden noch **7 Tage** nach Ablauf erkannt (Betrag ist im QR-Code fixiert).

Admin-Übersicht der Zahlungen mit Solscan-Link unter /admin.

## Sicherheit
- Keine Secrets im Repo (`.env` ist in `.gitignore`). Der Server braucht **keinen** Wallet-Private-Key.
- TODO: Play Integrity / App Attest für `/v1/trial/register`.

## Foto-Erkennung mit eigenem KI-Key (ab 1.2.2: Anbieter wählbar, Standard kostenlos)

**Entscheidung: Die App ruft den gewählten KI-Anbieter direkt auf, nicht über den NOX-Server.**
- Der Key des Kunden geht nur an seinen Anbieter – der NOX-Server sieht ihn nie (kein Log-/Leak-Risiko).
- Keine 1–6 MB Bild-Uploads über den kleinen Server (150 MB RAM-Limit); weniger Latenz.
- Kosten/Limits laufen über das Konto des Kunden; ein Proxy brächte keinen Mehrwert.

| Anbieter (App: Profil → KI-Anbieter) | URL | Standard-Modell | Kosten |
|---|---|---|---|
| **Groq** (Standard) | `https://api.groq.com/openai/v1/chat/completions` | `qwen/qwen3.8-27b` (Vision, JSON-Modus; `reasoning_effort: "none"`) | kostenlos (lt. Groq-Doku 30/min, 1.000/Tag, 8K Tokens/min ≈ 3 Fotos/min) |
| OpenRouter | `https://openrouter.ai/api/v1/chat/completions` | `google/gemma-4-31b-it:free` | kostenlos (50/Tag, 20/min) |
| OpenAI | `https://api.openai.com/v1/chat/completions` | `gpt-4o-mini` | kostenpflichtig |

URL & Modell sind in der App unter „Erweitert“ änderbar. Reasoning-Ausgaben (`<think>…</think>`), ```json-Fences
und Text um das JSON werden robust entfernt (`ai-json.mjs`, erzeugt aus `web/src/lib/ai-json.ts`); unterstützt ein
Modell den JSON-Modus nicht (400/422), wird einmal ohne `response_format`/Extras wiederholt.

Server-Proxy: Header `X-AI-Key` (+ `X-AI-Provider`), Format-Check (20–200 Zeichen `A–Z a–z 0–9 _ - .`), Key nur im
Upstream-`Authorization`-Header an die Allowlist-URL des Anbieters (nur per Server-Env `GROQ_API_URL`/`OPENROUTER_API_URL`/
`OPENAI_API_URL` überschreibbar), Upstream-Fehlertexte werden nicht durchgereicht, Keys werden aus Logs/Fehlern
entfernt (`scrubSecrets`). Tests: `test/vision.test.mjs` (Server), `web/tests/ai.test.ts` (App, `npm test`).
Gemini wird bewusst nicht als Standard genutzt (kostenlose Stufe: Nutzung der Daten durch Google, EU-Einschränkungen).

## Update auf 1.2.2 (Deploy)

```bash
# 1) Code aktualisieren (Branch store-release)
cd /opt/nox && git fetch origin && git checkout store-release && git pull --ff-only
# 2) Direkt-APK für /download ablegen
install -m 644 nox-1.2.2-direct-debug.apk /opt/nox/server/data/nox-direct.apk
# 3) optional in die .env: DOWNLOAD_APK_PATH=/opt/nox/server/data/nox-direct.apk  (ist ohnehin der Standard)
# 4) Neustart + Test
sudo systemctl restart nox
curl -fsS https://nox.34-46-254-155.sslip.io/health
curl -sI https://nox.34-46-254-155.sslip.io/download | grep -i -E "^HTTP|content-type|content-disposition"
```
Keine Änderungen an bestehenden Env-Werten nötig; `OPENAI_API_KEY` darf leer bleiben. `ADMIN_COOKIE_SECURE` akzeptiert jetzt
`1/true/yes/on`; Leerzeichen in `ALLOWED_ORIGINS`/`SOLANA_RECEIVER` werden ignoriert.
