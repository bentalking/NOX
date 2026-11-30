import React from "react";
import ReactDOM from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";
import { getRouter } from "./router";
import "./styles.css";

import { prepareDurableStorage, startDurableMirror } from "./lib/durable-storage";
import { useAppStore } from "./lib/store";

const router = getRouter();

async function boot() {
  // 1) ggf. Daten aus dem nativen Spiegel zurückholen + Rohstand vor Migration sichern
  await prepareDurableStorage();
  // 2) Store laden (inkl. Migrationskette alter Datenstände)
  try {
    await useAppStore.persist.rehydrate();
  } catch {
    // Laden fehlgeschlagen: Rohstand sichern, bevor irgendetwas neu gespeichert wird
    try {
      const raw = localStorage.getItem("nox-app-v1");
      if (raw) localStorage.setItem(`nox-app-v1.backup-failed-${Date.now()}`, raw);
    } catch {
      /* ignore */
    }
  }
  // 3) ab jetzt jede Änderung nativ spiegeln
  startDurableMirror((cb) => useAppStore.subscribe(cb));
  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      <RouterProvider router={router} />
    </React.StrictMode>,
  );
}
void boot();

import { Capacitor } from "@capacitor/core";

// Service Worker nur im Browser/PWA – in den nativen Apps liefert Capacitor die Dateien lokal aus
if ("serviceWorker" in navigator && !Capacitor.isNativePlatform()) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => undefined);
  });
}
