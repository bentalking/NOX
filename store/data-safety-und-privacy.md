# Google Play „Datensicherheit“ & Apple „App-Datenschutz“ – Ausfüllhilfe

Stand: Store-Build mit NOX-Server, RevenueCat, Foto-Erkennung über Server. Kein Tracking, keine Werbung.

## Google Play Console → App-Inhalte → Datensicherheit
- Erhebt/teilt die App Nutzerdaten? **Ja**
- Werden alle Daten bei der Übertragung verschlüsselt? **Ja (HTTPS)**
- Können Nutzer die Löschung beantragen? **Ja** (per E-Mail; lokale Daten in der App löschbar)

| Datentyp (Play) | Erhoben | Geteilt | Optional | Zweck |
|-----------------|---------|---------|----------|-------|
| Geräte- oder andere IDs | Ja | Nein | Nein | App-Funktionalität, Betrugsprävention (Trial) |
| Fotos | Ja (nur bei Foto-Erkennung, nicht gespeichert) | Ja (KI-Dienstleister als Auftragsverarbeiter*) | Ja | App-Funktionalität |
| Kaufverlauf | Ja | Nein* | Nein | App-Funktionalität |
| Gesundheit & Fitness | **Nein** (bleibt lokal auf dem Gerät) | – | – | – |

\* Übermittlung an Auftragsverarbeiter (Service Provider) gilt laut Google nicht als „Teilen“.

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
