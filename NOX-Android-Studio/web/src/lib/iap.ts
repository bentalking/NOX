/**
 * In-App-Kauf (Google Play Billing / Apple StoreKit) über RevenueCat.
 * Produkt: Non-Consumable "nox_lifetime_unlock" (≈5 €), Entitlement "lifetime".
 */
import { APP_CONFIG } from "@/config/app-config";
import { isNative, platform } from "@/lib/platform";

type RC = typeof import("@revenuecat/purchases-capacitor").Purchases;
let rc: RC | null = null;
let configured = false;

function apiKey() {
  return platform() === "ios" ? APP_CONFIG.iap.revenueCatIosKey : APP_CONFIG.iap.revenueCatAndroidKey;
}

export function iapAvailable() {
  return isNative() && Boolean(apiKey());
}

async function ensure(appUserID: string): Promise<RC | null> {
  if (!iapAvailable()) return null;
  if (!rc) rc = (await import("@revenuecat/purchases-capacitor")).Purchases;
  if (!configured) {
    await rc.configure({ apiKey: apiKey(), appUserID });
    configured = true;
  }
  return rc;
}

export async function hasLifetimeEntitlement(appUserID: string): Promise<boolean> {
  const p = await ensure(appUserID);
  if (!p) return false;
  const { customerInfo } = await p.getCustomerInfo();
  return Boolean(customerInfo.entitlements.active[APP_CONFIG.iap.entitlementId]);
}

export type LifetimeProduct = { priceString: string; title: string };

export async function getLifetimeProduct(appUserID: string): Promise<LifetimeProduct | null> {
  const p = await ensure(appUserID);
  if (!p) return null;
  const { products } = await p.getProducts({
    productIdentifiers: [APP_CONFIG.iap.lifetimeProductId],
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    type: "NON_SUBSCRIPTION" as any,
  });
  const prod = products[0];
  return prod ? { priceString: prod.priceString, title: prod.title } : null;
}

export async function purchaseLifetime(appUserID: string): Promise<boolean> {
  const p = await ensure(appUserID);
  if (!p) throw new Error("In-App-Kauf ist auf diesem Gerät nicht verfügbar.");
  const { products } = await p.getProducts({
    productIdentifiers: [APP_CONFIG.iap.lifetimeProductId],
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    type: "NON_SUBSCRIPTION" as any,
  });
  if (!products[0]) throw new Error("Produkt nicht gefunden. Store-Konfiguration prüfen.");
  const res = await p.purchaseStoreProduct({ product: products[0] });
  return Boolean(res.customerInfo.entitlements.active[APP_CONFIG.iap.entitlementId]);
}

export async function restorePurchases(appUserID: string): Promise<boolean> {
  const p = await ensure(appUserID);
  if (!p) return false;
  const { customerInfo } = await p.restorePurchases();
  return Boolean(customerInfo.entitlements.active[APP_CONFIG.iap.entitlementId]);
}
