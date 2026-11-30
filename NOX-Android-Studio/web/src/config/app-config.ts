/**
 * Zentrale App-Konfiguration für NOX.
 *
 * KEINE Secrets hier eintragen! Alles in dieser Datei landet im App-Bundle
 * und ist für jeden auslesbar. Werte kommen aus Vite-Env-Variablen
 * (`.env.production`, siehe `.env.example`) mit sicheren Defaults.
 */

const env = import.meta.env;

export type Distribution = "store" | "direct";

export const APP_CONFIG = {
  appName: "NOX",
  /**
   * "store"  = Google Play / App Store Build → Freischaltung NUR über In-App-Kauf
   *            (Pflicht laut Google Play Payments Policy & Apple Guideline 3.1.1).
   * "direct" = Web / Sideload-APK → Krypto-Zahlung (SOL/USDC) direkt in der App.
   */
  distribution: ((env.VITE_DISTRIBUTION as Distribution) || "store") as Distribution,

  /** Backend (siehe /server). Produktion: Chiefs Server hinter Caddy (HTTPS). */
  apiBaseUrl: ((env.VITE_API_BASE_URL as string) || "https://nox.34-46-254-155.sslip.io").replace(/^off$/, ""),

  /** Öffentliche Webseite für Krypto-Zahlung & Rechtstexte */
  websiteUrl: (env.VITE_WEBSITE_URL as string) || "https://nox.34-46-254-155.sslip.io",
  /** Web-Bezahlseite (Krypto → Lizenz-Key) */
  payPageUrl: (env.VITE_PAY_PAGE_URL as string) || "https://nox.34-46-254-155.sslip.io/pay",
  privacyPolicyUrl: (env.VITE_PRIVACY_URL as string) || "https://nox-app.example/datenschutz",
  termsUrl: (env.VITE_TERMS_URL as string) || "https://nox-app.example/agb",
  imprintUrl: (env.VITE_IMPRINT_URL as string) || "https://nox-app.example/impressum",
  supportEmail: (env.VITE_SUPPORT_EMAIL as string) || "support@nox-app.example",

  trial: {
    days: 14,
  },

  pricing: {
    /** Einmalzahlung, permanente Freischaltung */
    lifetimeEur: 5,
  },

  iap: {
    /** RevenueCat Public SDK Keys (public, dürfen in die App) */
    revenueCatAndroidKey: (env.VITE_RC_ANDROID_KEY as string) || "",
    revenueCatIosKey: (env.VITE_RC_IOS_KEY as string) || "",
    /** RevenueCat Entitlement-ID */
    entitlementId: "lifetime",
    /** Produkt-ID in Play Console & App Store Connect (Non-Consumable, 4,99 €/5 € Preisstufe) */
    lifetimeProductId: "nox_lifetime_unlock",
  },

  crypto: {
    /**
     * Empfangsadresse (Solana) für SOL und USDC (SPL).
     * Öffentliche Adresse – kein Secret. Vor Release von Albert bestätigen lassen!
     */
    solanaReceiver:
      (env.VITE_SOLANA_RECEIVER as string) || "A1UDwBZppAHXU7bZvtxiuE1wYC49d8GADjCizBSjzTgs",
    /** USDC Mint auf Solana Mainnet */
    usdcMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    assets: ["SOL", "USDC"] as const,
  },

  license: {
    /**
     * Ed25519 Public Key (Base64) des Lizenz-Servers. Die App prüft damit
     * signierte Freischaltungen offline. Der Private Key bleibt NUR auf dem Server.
     */
    publicKeyB64: (env.VITE_LICENSE_PUBLIC_KEY as string) || "5N1OW28LDtPVlEC0VhZ83/x8fD3oTBtAXxVIFbht+Pc=",
  },

  food: {
    /** USDA FoodData Central – kostenloser Key: https://fdc.nal.usda.gov/api-key-signup */
    usdaApiKey: (env.VITE_USDA_API_KEY as string) || "DEMO_KEY",
    offUserAgent: "NOX-Fitness/1.0 (support@nox-app.example)",
  },
} as const;

export const isStoreBuild = APP_CONFIG.distribution === "store";
