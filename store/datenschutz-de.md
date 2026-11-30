# Datenschutzerklärung – NOX (Vorlage)

> ⚠️ Vorlage, keine Rechtsberatung. Bitte Platzhalter `[…]` ausfüllen und vor Veröffentlichung juristisch prüfen
> lassen (z. B. mit einem Datenschutz-Generator wie e-recht24 / Datenschutz-Generator.de oder Anwalt).
> Diese Seite muss öffentlich erreichbar sein (URL in Play Console + App Store Connect + `VITE_PRIVACY_URL`).

**Stand:** [Datum]

## 1. Verantwortlicher
[Vor- und Nachname / Firma], [Anschrift], [E-Mail], [Telefon optional]

## 2. Grundsatz
NOX speichert deine Trainings-, Ernährungs- und Profildaten **ausschließlich lokal auf deinem Gerät**. Es gibt kein
Nutzerkonto. Wir setzen **kein Tracking, keine Werbung und keine Analyse-SDKs** ein.

## 3. Welche Daten verarbeitet werden

| Zweck | Daten | Empfänger | Rechtsgrundlage |
|-------|-------|-----------|-----------------|
| Testphase (14 Tage) & Schutz vor Missbrauch | pseudonymer Geräte-Schlüssel (SHA-256-Hash einer App-spezifischen Geräte-ID, z. B. Android-ID bzw. zufällige ID im iOS-Schlüsselbund), Plattform, Zeitpunkt des Erststarts | NOX-Server ([Hoster, Standort]) | Art. 6 Abs. 1 lit. b DSGVO (Vertrag), lit. f (Missbrauchsschutz) |
| Lebensmittelsuche | eingegebener Suchbegriff / Barcode | Open Food Facts (Frankreich), USDA FoodData Central (USA) | Art. 6 Abs. 1 lit. b DSGVO |
| Foto-Erkennung (nur wenn du sie nutzt) | das von dir ausgewählte Foto (komprimiert) | NOX-Server → KI-Anbieter [OpenAI, L.L.C., USA] zur Analyse; keine Speicherung auf dem NOX-Server | Art. 6 Abs. 1 lit. b DSGVO; Drittlandübermittlung auf Basis von EU-Standardvertragsklauseln / EU-US Data Privacy Framework |
| In-App-Kauf | Kaufbeleg, pseudonyme App-User-ID (= Geräte-Schlüssel) | Google (Play Billing) bzw. Apple (StoreKit), RevenueCat Inc. (USA) zur Kaufvalidierung | Art. 6 Abs. 1 lit. b DSGVO |
| Krypto-Zahlung (nur Web/Direkt-Version) | Zahlungsreferenz, Betrag, öffentliche Wallet-Adresse/Transaktion (öffentlich auf der Solana-Blockchain) | NOX-Server, Solana-RPC-Anbieter [Name], CoinGecko (Kursabfrage, ohne personenbezogene Daten) | Art. 6 Abs. 1 lit. b DSGVO |
| Server-Logs | IP-Adresse, Zeitpunkt, Anfrage (max. [7] Tage) | Hoster | Art. 6 Abs. 1 lit. f DSGVO (Betriebssicherheit) |

Kamera und Fotos werden nur nach deiner Zustimmung und nur zum Scannen von Barcodes bzw. zur Foto-Erkennung genutzt.

## 4. Speicherdauer
Lokale Daten: bis du sie in der App löschst oder die App deinstallierst. Geräte-Schlüssel und Lizenzstatus auf dem
Server: solange die App genutzt wird, höchstens [3 Jahre] nach letzter Nutzung bzw. gemäß gesetzlicher
Aufbewahrungspflichten für Zahlungsbelege (bis zu 10 Jahre, § 147 AO).

## 5. Deine Rechte
Auskunft, Berichtigung, Löschung, Einschränkung, Datenübertragbarkeit, Widerspruch (Art. 15–21 DSGVO) sowie
Beschwerde bei einer Aufsichtsbehörde. Anfrage an [E-Mail] – bitte deinen Geräte-Code aus „Profil“ angeben.

## 6. Kinder
NOX richtet sich an Personen ab 16 Jahren.

## 7. Änderungen
Wir passen diese Erklärung an, wenn sich die App ändert. Es gilt die jeweils aktuelle Version unter [URL].
