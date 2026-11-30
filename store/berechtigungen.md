# Berechtigungen & Begründungen

| Plattform | Berechtigung | Wofür | Text für Store-Review |
|-----------|-------------|-------|------------------------|
| Android | `INTERNET` | Lebensmittelsuche, Barcode-Abfrage, Foto-Erkennung, Trial/Kauf-Prüfung | – |
| Android | (keine CAMERA-Berechtigung) | Barcode über Google Code Scanner (Play Services, braucht keine App-Berechtigung); Fotos über System-Kamera/Fotoauswahl | – |
| Android | `com.android.vending.BILLING` (automatisch durch RevenueCat/Play Billing) | Einmalkauf „NOX Lifetime“ | – |
| iOS | `NSCameraUsageDescription` | Barcode-Scan & Foto der Mahlzeit | „NOX nutzt die Kamera, um Barcodes von Lebensmitteln zu scannen und Fotos deiner Mahlzeit zu erkennen.“ |
| iOS | `NSPhotoLibraryUsageDescription` | Foto aus Galerie zur Erkennung wählen | „NOX greift auf deine Fotos zu, wenn du ein Bild deiner Mahlzeit zur Nährwert-Erkennung auswählst.“ |
| iOS | `NSPhotoLibraryAddUsageDescription` | (vom Kamera-Plugin verlangt, wird nicht genutzt) | „NOX speichert keine Fotos in deiner Mediathek, außer du wählst dies ausdrücklich.“ |

Kein Standort, keine Kontakte, kein Mikrofon, keine Benachrichtigungen, kein HealthKit/Health Connect.
