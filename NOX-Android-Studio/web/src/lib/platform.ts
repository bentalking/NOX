import { Capacitor } from "@capacitor/core";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";

export const isNative = () => Capacitor.isNativePlatform();
export const platform = () => Capacitor.getPlatform() as "android" | "ios" | "web";

export async function hapticTap() {
  if (!isNative()) return;
  try {
    await Haptics.impact({ style: ImpactStyle.Light });
  } catch {
    /* ignore */
  }
}

export async function hapticSuccess() {
  if (!isNative()) {
    try {
      navigator.vibrate?.(30);
    } catch {
      /* ignore */
    }
    return;
  }
  try {
    await Haptics.notification({ type: NotificationType.Success });
  } catch {
    /* ignore */
  }
}

export function openExternal(url: string) {
  window.open(url, "_blank", "noopener,noreferrer");
}
