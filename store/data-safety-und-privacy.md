# Google Play „Datensicherheit“ & Apple „App-Datenschutz“ – Ausfüllhilfe

Stand 1.2.2: Store-Build mit NOX-Server (Trial/Lizenz), RevenueCat; Foto-Erkennung **direkt vom Gerät an den vom Nutzer
gewählten KI-Anbieter (Groq [Standard], OpenRouter oder OpenAI) mit seinem eigenen KI-Key** (Key nur auf dem Gerät, nie an NOX). Kein Tracking, keine Werbung.

## Google Play Console → App-Inhalte → Datensicherheit
- Erhebt/teilt die App Nutzerdaten? **Ja**
- Werden alle Daten bei der Übertragung verschlüsselt? **Ja (HTTPS)**
- Können Nutzer die Löschung beantragen? **Ja** (per E-Mail; lokale Daten in der App löschbar)

| Datentyp (Play) | Erhoben | Geteilt | Optional | Zweck |
|-----------------|---------|---------|----------|-------|
| Geräte- oder andere IDs | Ja | Nein | Nein | App-Funktionalität, Betrugsprävention (Trial) |
| Fotos | Ja (nur bei Foto-Erkennung, nicht gespeichert, nur an den gewählten KI-Anbieter) | Nein** | Ja | App-Funktionalität |
| Kaufverlauf | Ja | Nein* | Nein | App-Funktionalität |
| Gesundheit & Fitness | **Nein** (bleibt lokal auf dem Gerät) | – | – | – |

\* Übermittlung an Auftragsverarbeiter (Service Provider) gilt laut Google nicht als „Teilen“.
\*\* Das Foto wird nur auf ausdrückliche Aktion des Nutzers („Foto“) und mit seinem eigenen Konto/Key an den von ihm gewählten KI-Anbieter (Groq/OpenRouter/OpenAI)
gesendet; Google zählt vom Nutzer initiierte Übermittlungen, die er erwartet, nicht als „Teilen“. Wer vorsichtig sein will,
kreuzt bei Fotos „Geteilt: Ja (App-Funktionalität)“ an – beides ist mit der App vereinbar.
Der KI-Key selbst verlässt das Gerät nur Richtung des gewählten Anbieters (Authentifizierung), wird nicht an NOX übertragen
und fällt damit unter keine Play-Datenkategorie.

Weitere Angaben: Zielgruppe 16+ · keine Werbung (Anzeigen: Nein) · Gesundheits-Apps-Erklärung: „Fitness/Ernährung,
keine medizinische Funktion“ · Finanzfunktionen: keine.

## Apple App Store Connect → App-Datenschutz
- Tracking: **Nein**
- „Daten, die nicht mit dir verknüpft sind“:
  - **Kennungen → Geräte-ID** (App-Funktionalität)
  - **Käufe → Kaufverlauf** (App-Funktionalität)
  - **Nutzerinhalte → Fotos oder Videos** (App-Funktionalität; nur bei Foto-Erkennung)
- Gesundheit & Fitness: **nicht erhoben** (nur lokal)

Privacy Manifest: `NOX-Android-Studio/web/ios/App/App/PrivacyInfo.xcprivacy` (in Xcode dem Target „App“ hinzufügen).
Export-Compliance: `ITSAppUsesNonExemptEncryption = false` ist gesetzt (nur Standard-HTTPS).
