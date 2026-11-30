/// <reference types="vite/client" />

declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  readonly VITE_DISTRIBUTION?: "store" | "direct";
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_WEBSITE_URL?: string;
  readonly VITE_PRIVACY_URL?: string;
  readonly VITE_TERMS_URL?: string;
  readonly VITE_IMPRINT_URL?: string;
  readonly VITE_SUPPORT_EMAIL?: string;
  readonly VITE_RC_ANDROID_KEY?: string;
  readonly VITE_RC_IOS_KEY?: string;
  readonly VITE_SOLANA_RECEIVER?: string;
  readonly VITE_LICENSE_PUBLIC_KEY?: string;
  readonly VITE_USDA_API_KEY?: string;
}
