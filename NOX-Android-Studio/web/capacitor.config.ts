import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Store-Build-Konfiguration (Google Play + Apple App Store).
 * appId = Android applicationId und iOS Bundle Identifier.
 * Vor dem ersten Upload final festlegen – danach NICHT mehr änderbar.
 */
const config: CapacitorConfig = {
  appId: "com.bentalking.nox",
  appName: "NOX",
  webDir: "dist",
  backgroundColor: "#07090f",
  // NIE ändern: Schema + Hostname bestimmen die Herkunft (Origin) der WebView. Eine Änderung würde
  // localStorage/Pläne aller Nutzer „verstecken“ (neue Origin = leerer Speicher).
  server: {
    androidScheme: "https",
    hostname: "localhost",
    iosScheme: "capacitor",
  },
  android: {
    allowMixedContent: false,
  },
  ios: {
    contentInset: "never",
    backgroundColor: "#07090f",
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      launchAutoHide: false,
      backgroundColor: "#07090f",
      showSpinner: false,
      androidScaleType: "CENTER_CROP",
      splashFullScreen: true,
      splashImmersive: false,
    },
    StatusBar: {
      overlaysWebView: true,
      style: "DARK",
      backgroundColor: "#00000000",
    },
  },
};

export default config;
