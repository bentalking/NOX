# NOX Server

Node ≥ 20 (getestet mit 22/24), **keine npm-Abhängigkeiten**, ~40 MB RAM. Daten in einer JSON-Datei (`DATA_FILE`).

| Endpoint | Zweck |
|----------|-------|
| `POST /v1/trial/register` | Erststart je Geräte-Schlüssel → Trial überlebt Neuinstallation |
| `POST /v1/vision/food` | Foto-Erkennung (Proxy zu OpenAI; Key bleibt auf dem Server) |
| `GET /v1/pay/price` | Live-Preis: 5 € in SOL / USDC |
| `POST /v1/pay/quote` | Solana-Pay-Angebot mit **eindeutiger reference** |
| `GET /v1/pay/status?reference=…` | Zahlung on-chain prüfen → Lizenz-Key + signiertes Token |
| `POST /v1/license/redeem` | Lizenz-Key (`NOX-XXXX-XXXX-XXXX`) auf ein Gerät einlösen |
| `POST /v1/admin/unlock` | Admin-Login in der App → dieses Gerät dauerhaft frei |
| `GET /pay` | Web-Bezahlseite (zeigt Key groß + Kopieren-Button) |
| `GET /admin` | Admin-Bereich: Login, Key-Generator, Keys auflisten/deaktivieren, Zahlungen |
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
