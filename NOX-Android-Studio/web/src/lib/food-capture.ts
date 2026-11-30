/** Kamera, Barcode-Scan und Foto-Erkennung für den Essen-Tab. */
import { analyzeFoodPhotoWithAI, fileToDataUrl } from "@/lib/food-ai";
import { apiPost, hasBackend } from "@/lib/api";
import type { FoodCandidate } from "@/lib/food-search";
import { localCandidates } from "@/lib/food-search";
import { isNative, platform } from "@/lib/platform";
import { round0, round1 } from "@/lib/utils";

/** Barcode scannen. Gibt EAN/UPC zurück oder null (abgebrochen / nicht verfügbar). */
export async function scanBarcode(): Promise<string | null> {
  if (!isNative()) return null;
  const { BarcodeScanner, BarcodeFormat } = await import("@capacitor-mlkit/barcode-scanning");
  const { supported } = await BarcodeScanner.isSupported();
  if (!supported) throw new Error("Barcode-Scan wird auf diesem Gerät nicht unterstützt.");
  if (platform() === "android") {
    const { available } = await BarcodeScanner.isGoogleBarcodeScannerModuleAvailable();
    if (!available) {
      await BarcodeScanner.installGoogleBarcodeScannerModule();
      throw new Error("Scanner wird installiert – bitte gleich nochmal tippen.");
    }
  } else {
    const perm = await BarcodeScanner.requestPermissions();
    if (perm.camera !== "granted" && perm.camera !== "limited") {
      throw new Error("Kamerazugriff verweigert. In den Einstellungen erlauben.");
    }
  }
  const { barcodes } = await BarcodeScanner.scan({
    formats: [BarcodeFormat.Ean13, BarcodeFormat.Ean8, BarcodeFormat.UpcA, BarcodeFormat.UpcE],
  });
  const code = barcodes[0]?.rawValue ?? barcodes[0]?.displayValue;
  return code ?? null;
}

/** Foto aufnehmen/auswählen (nativ) → Data-URL (komprimiert). */
export async function takeFoodPhoto(): Promise<string | null> {
  if (!isNative()) return null;
  const { Camera, CameraResultType, CameraSource } = await import("@capacitor/camera");
  const photo = await Camera.getPhoto({
    resultType: CameraResultType.DataUrl,
    source: CameraSource.Prompt,
    quality: 70,
    width: 1024,
    correctOrientation: true,
    promptLabelHeader: "Essen erkennen",
    promptLabelPhoto: "Aus Galerie",
    promptLabelPicture: "Foto aufnehmen",
    promptLabelCancel: "Abbrechen",
  });
  return photo.dataUrl ?? null;
}

export async function blobToDataUrl(file: Blob) {
  return fileToDataUrl(file, 1024);
}

type VisionItem = { name: string; grams: number; kcal: number; protein: number; carbs: number; fat: number };

/**
 * Erkennt Lebensmittel auf einem Foto.
 * Bevorzugt den NOX-Server (API-Key liegt sicher auf dem Server),
 * sonst optional eigener OpenAI-Key des Nutzers.
 * Gibt Kandidaten (pro 100 g) + geschätzte Gramm zurück – der Nutzer bestätigt die Menge.
 */
export async function recognizeFoodPhoto(
  dataUrl: string,
  userKey?: string,
): Promise<{ candidate: FoodCandidate; estimatedGrams: number }[]> {
  let items: VisionItem[] = [];
  if (hasBackend()) {
    const res = await apiPost<{ items: VisionItem[] }>("/v1/vision/food", { image: dataUrl }, 45000);
    items = res.items ?? [];
  } else if (userKey?.trim()) {
    items = await analyzeFoodPhotoWithAI(dataUrl, userKey);
  } else {
    throw new Error("Foto-Erkennung benötigt den NOX-Server oder einen eigenen KI-Key (Profil → KI).");
  }
  return items
    .filter((it) => it.name)
    .map((it, i) => {
      const grams = it.grams > 0 ? it.grams : 100;
      // Wenn wir das Lebensmittel offline kennen, nehmen wir unsere genaueren Werte pro 100 g
      const local = localCandidates(it.name, [], 1)[0];
      const useLocal = local && local.name.toLowerCase().includes(it.name.toLowerCase().split(" ")[0]);
      const candidate: FoodCandidate = useLocal
        ? local
        : {
            id: `ai:${i}:${it.name}`,
            source: "ai",
            name: it.name,
            aliases: [],
            kcal: round0((it.kcal / grams) * 100),
            protein: round1((it.protein / grams) * 100),
            carbs: round1((it.carbs / grams) * 100),
            fat: round1((it.fat / grams) * 100),
          };
      return { candidate, estimatedGrams: Math.round(grams) };
    });
}
