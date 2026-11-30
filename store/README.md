# NOX – Release-Checkliste (Google Play & App Store)

Branch `store-release`. Store-App = Capacitor-Projekt in `NOX-Android-Studio/web/` (`android/`, `ios/`).
Der alte WebView-Wrapper `NOX-Android-Studio/app/` bleibt unverändert im Repo (Legacy), wird für die Stores aber nicht
mehr verwendet.

## 1. Was Albert selbst besorgen/entscheiden muss
| # | Was | Kosten | Wofür |
|---|-----|--------|-------|
| 1 | **Google Play Console** Entwicklerkonto (Identitätsprüfung, bei Privatkonten: 12 Tester × 14 Tage geschlossener Test vor Produktion) | 25 $ einmalig | Android-Veröffentlichung |
| 2 | **Apple Developer Program** + ein **Mac mit Xcode** (oder Mac-Build-Dienst wie Codemagic/EAS) | 99 $/Jahr | iOS-Build & Veröffentlichung |
| 3 | **Bundle-/Paket-ID** final festlegen (aktuell `com.bentalking.nox`) | – | danach nicht mehr änderbar |
| 4 | **Upload-Keystore** Android erzeugen und sicher verwahren (`android/keystore.properties.example`) + Apple-Zertifikate (macht Xcode automatisch) | – | Signierung |
| 5 | **RevenueCat**-Konto (kostenlos bis 2.500 $ Umsatz/Monat), Play- & App-Store-Anbindung, Public SDK Keys | – | In-App-Kauf |
| 6 | IAP-Produkt **`nox_lifetime_unlock`** (Nicht-Verbrauchsartikel, 4,99 €/5 € Preisstufe) in Play Console + App Store Connect, Entitlement **`lifetime`** in RevenueCat | – | 5-€-Freischaltung |
| 7 | **Server** hosten (`/server`, Node ≥20; z. B. Hetzner, Fly.io, Railway, Render) + Domain mit HTTPS | ab ~5 €/Monat | Trial-Bindung, Foto-KI, Krypto-Zahlung |
| 8 | ~~OpenAI-Key auf dem Server~~ – **nicht mehr nötig** (ab 1.2.2 trägt jeder Kunde seinen eigenen KI-Key in der App ein – Standard Groq, kostenlos) | 0 € für dich | Foto-Erkennung |
| 9 | **USDA API-Key** (kostenlos) | – | Lebensmittel-Suche (DEMO_KEY ist stark limitiert) |
| 10 | **Solana-RPC** (z. B. Helius Free Tier) | kostenlos/gering | Zahlungsprüfung |
| 11 | **Wallet-Adresse** bestätigen: `A1UDwBZppAHXU7bZvtxiuE1wYC49d8GADjCizBSjzTgs` (SOL + USDC) | – | Krypto-Empfang |
| 12 | **Rechtstexte** veröffentlichen: Datenschutz, AGB, Impressum (Vorlagen hier im Ordner) | – | Pflicht in beiden Stores + DE-Recht |
| 13 | **Support-E-Mail** | – | Store-Pflichtangabe |
| 14 | Steuer: Krypto-Einnahmen sind Betriebseinnahmen (USt. 19 % auf digitale Leistungen an EU-Verbraucher → ggf. OSS); Gewerbe anmelden | – | – |

## 2. Konfiguration
1. `cd server && npm run keygen` → `LICENSE_PRIVATE_KEY` in die Server-Umgebung, `VITE_LICENSE_PUBLIC_KEY` in die App.
2. `NOX-Android-Studio/web/.env.example` → `.env.production` kopieren und ausfüllen (API-URL, RevenueCat-Keys, URLs).
3. `server/.env.example` → Server-Umgebung (SOLANA_RPC_URL, ALLOWED_ORIGINS …; OPENAI_API_KEY optional/leer).

## 3. Builds
```bash
cd NOX-Android-Studio/web
npm ci
npm run assets            # Icons + Splash aus assets/ neu erzeugen (optional)

# Android
npm run android:debug     # → android/app/build/outputs/apk/debug/app-debug.apk
npm run android:release   # → android/app/build/outputs/bundle/release/app-release.aab (signiert, wenn keystore.properties existiert)

# iOS (auf dem Mac)
npm run cap:sync && cd ios/App && pod install && open App.xcworkspace
# Xcode: Team wählen → PrivacyInfo.xcprivacy zum Target hinzufügen → Capability "In-App Purchase" → Product → Archive
```
`versionCode` (android/app/build.gradle) bzw. `CURRENT_PROJECT_VERSION` (Xcode) bei jedem Upload erhöhen.

## 4. Store-Formulare
- Texte: `listing-de.md`, `listing-en.md`
- Datensicherheit / App-Datenschutz: `data-safety-und-privacy.md`
- Berechtigungen: `berechtigungen.md`
- Grafiken: `store-icon-1024.png`, `play-store-icon-512.png`, `play-feature-graphic-1024x500.png`
- Screenshots: `screenshots-plan.md` (Entwürfe lokal in `screenshots-draft/`, nicht im Repo)
- App-Review-Hinweis (Apple/Google): „Die App hat eine 14-tägige kostenlose Testphase ohne Konto. Danach wird die
  dauerhafte Freischaltung als Einmalkauf (Nicht-Verbrauchsartikel) über In-App-Kauf angeboten. Es gibt keine
  Lootboxen, Zufallsbelohnungen oder Echtgeld-Gewinne; XP/Abzeichen sind rein motivierend.“

## 5. Zahlungs-Richtlinien (wichtig!)
- **Store-Builds** (`VITE_DISTRIBUTION=store`): digitale Freischaltung NUR per In-App-Kauf. Kein Krypto-Button, kein
  Link zur Bezahlseite (Google Play Payments Policy, Apple Guideline 3.1.1).
  - Android: Lizenz-Code-Einlösung ist sichtbar (für Käufer von der Webseite), ohne Hinweis auf externe Zahlung.
  - iOS: Lizenz-Code-Einlösung ist ausgeblendet (Apple 3.1.1 verbietet eigene Freischaltcodes).
- **Direct/Web-Build** (`VITE_DISTRIBUTION=direct`, z. B. APK auf der Webseite oder PWA): Krypto-Checkout (SOL/USDC
  per Solana Pay) direkt in der App.
- **Webseite**: `https://<server>/pay` – Krypto-Zahlung → Lizenz-Code.
- Apple: Für eine „Testphase“ bei Einmalkäufen empfiehlt Apple zusätzlich einen 0-€-Nicht-Verbrauchsartikel
  „14 Tage Test“ (Guideline 3.1.1). Optional – aktuelle Lösung zeigt die Testdauer transparent im Onboarding & Paywall.

## 6. Trial-Schutz („HWID“) – was technisch erlaubt ist
Echte Hardware-IDs (IMEI, Seriennummer, MAC) sind auf Android 10+/iOS gesperrt und laut Richtlinien verboten.
Umgesetzt:
- Android: ANDROID_ID (bleibt bei Neuinstallation gleich, ändert sich nur bei Werksreset) → gehasht.
- iOS: zufällige ID im Schlüsselbund (überlebt Neuinstallation) → gehasht.
- Server speichert den ersten Start je Gerät; Neuinstallation setzt die Trial nicht zurück. Uhr-Zurückdrehen wird
  ignoriert (späteste gesehene Zeit zählt).
- Empfohlene Ausbaustufe: Play Integrity API / Apple App Attest serverseitig prüfen (TODO im Server markiert).
Restrisiko: Werksreset bzw. gerootete Geräte – bei 5 € Preis vertretbar.

## 7. Wie bekommt der Kunde seine Freischaltung? (Stand 1.2.0)
| Weg | Build | Ablauf | Key nötig? |
|-----|-------|--------|-----------|
| In-App-Kauf | Play/App Store | „Für 5 € freischalten“ → Google/Apple-Bezahldialog → sofort frei; „Kauf wiederherstellen“ bei Neuinstallation | nein |
| Krypto in der App | Direct-APK (`npm run apk:direct`) | Freischalten → SOL oder USDC (Live-Kurs) → QR-Code scannen bzw. Adresse kopieren → App prüft automatisch → frei | nein |
| Krypto auf der Webseite | `https://nox.34-46-254-155.sslip.io/pay` | Zahlung → Key wird groß angezeigt (Kopieren-Button) → in der App „Key eingeben“ | ja |
| Giveaway | alle außer iOS-Store | Admin erzeugt Keys unter `/admin` oder per CLI → Gewinner tippt „Key eingeben“ | ja |
| Admin (Albert) | alle außer iOS-Store | Profil → NOX Lifetime → „Admin-Login“ | nein |

„Key eingeben“ steht im Freischalten-Fenster (auch auf dem Testphase-vorbei-Bildschirm) und unter Profil → NOX Lifetime.
In iOS-Store-Builds sind Key-Eingabe und Admin-Login ausgeblendet (Apple-Richtlinie 3.1.1 verbietet eigene Freischaltcodes);
zum Testen auf dem iPhone TestFlight/Sandbox-Käufe nutzen (kostenlos).

Builds: `npm run apk:direct` (Sideload, Krypto in der App) · `npm run apk:store` / `android:release` (Play, nur IAP).
Beide verwenden dieselbe App-ID `com.bentalking.nox` – eine Sideload-Version und die Play-Version lassen sich daher nicht
gleichzeitig installieren (Signatur-Konflikt). Bei Bedarf eigene ID für die Direct-Version vergeben.

## 8. Pläne/Splits überleben Updates (ab 1.2.3)
- Speicher: localStorage-Schlüssel `nox-app-v1` (WebView-Origin `https://localhost`), jetzt **versioniert** (v2) mit Migrationskette
  (`web/src/lib/plan-migrate.ts`). Alte Stände (v0, jede frühere Web-Version) werden migriert, nie gelöscht; vor jeder Migration
  wird der Rohstand als `nox-app-v1.backup-v<alt>` gesichert.
- Spiegel in Capacitor Preferences (nativ). Ist localStorage leer, wird beim Start daraus wiederhergestellt.
- „Meine Splits“ (Plan-Tab): gespeicherte Pläne mit Namen; beim Update automatisch aus aktuellem Plan + benannten Backups
  befüllt (Name des Nutzers gewinnt), entdoppelt per Fingerabdruck. Export/Import als Datei (`nox-plaene-JJJJ-MM-TT.json`),
  Import akzeptiert auch alte Backups/Rohdaten.
- **NIE ändern**: `appId` (com.bentalking.nox), `server.androidScheme/hostname` in `capacitor.config.ts`, Signaturschlüssel.
  Direkt-APKs werden mit `android/nox-direct-debug.keystore` (oder `NOX_DIRECT_KEYSTORE`) signiert – nicht im Repo,
  sicher aufbewahren (Kopie: `/workspace/nox-artifacts/signing/`). Ohne denselben Schlüssel kein Update über die alte Version.
- Alte WebView-App (`com.nox.app.debug`, file://): anderes Paket + zufällige CI-Debug-Signatur → Android lässt keinen Zugriff
  auf deren Speicher zu. Weg: in der alten App exportieren (falls vorhanden „Daten exportieren“) → in NOX „Datei importieren“
  oder „Text einfügen“.
