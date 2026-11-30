#!/usr/bin/env node
// NOX Admin-CLI
//
//   node admin.mjs hash-password [--generate]   Passwort-Hash + Session-Secret für die .env erzeugen
//   node admin.mjs keys create <anzahl> [--note "TikTok Dez"] [--csv datei.csv]
//   node admin.mjs keys list [--status unused|redeemed|revoked]
//   node admin.mjs keys revoke <NOX-XXXX-XXXX-XXXX>
//   node admin.mjs device unlock <geräte-id> [--note "Alberts Handy"]
//
// Server & Login (für keys/device):  NOX_SERVER_URL (Standard http://127.0.0.1:8787),
// NOX_ADMIN_USER, NOX_ADMIN_PASSWORD – fehlt das Passwort, wird es abgefragt (ohne Echo).
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
import { hashPassword } from "./admin-auth.mjs";

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const has = (name) => args.includes(`--${name}`);

function ask(question, hidden = false) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) rl._writeToOutput = (s) => rl.output.write(s.includes(question) ? s : "");
    rl.question(question, (a) => {
      rl.close();
      if (hidden) process.stdout.write("\n");
      resolve(a);
    });
  });
}

export function generatePassword(len = 24) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789-_!";
  return [...randomBytes(len)].map((b) => alphabet[b % alphabet.length]).join("");
}

async function client() {
  const base = (process.env.NOX_SERVER_URL || "http://127.0.0.1:8787").replace(/\/$/, "");
  const username = process.env.NOX_ADMIN_USER || (await ask("Admin-Benutzer: "));
  const password = process.env.NOX_ADMIN_PASSWORD || (await ask("Admin-Passwort: ", true));
  const r = await fetch(`${base}/admin/api/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-NOX-Admin": "1" },
    body: JSON.stringify({ username, password }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Login fehlgeschlagen (${r.status})`);
  const cookie = (r.headers.get("set-cookie") ?? "").split(";")[0];
  return async (path, body) => {
    const res = await fetch(`${base}/admin/api/${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json", "X-NOX-Admin": "1" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Fehler ${res.status}`);
    return data;
  };
}

async function main() {
  const [cmd, sub, arg] = args;
  if (cmd === "hash-password") {
    let password;
    if (has("generate")) {
      password = generatePassword();
      console.log(`Neues Passwort (sicher aufbewahren, wird nicht gespeichert): ${password}`);
    } else {
      password = await ask("Neues Admin-Passwort (min. 12 Zeichen): ", true);
      if (password.length < 12) throw new Error("Passwort zu kurz (min. 12 Zeichen)");
    }
    console.log("\nIn die Server-Umgebung (.env) eintragen:");
    console.log(`ADMIN_PASSWORD_HASH=${hashPassword(password)}`);
    console.log(`ADMIN_SESSION_SECRET=${randomBytes(32).toString("base64url")}`);
    return;
  }
  if (cmd === "keys" && sub === "create") {
    const api = await client();
    const out = await api("keys", { count: Number(arg), note: flag("note") ?? "" });
    console.log(`${out.codes.length} Keys erzeugt (Batch ${out.batch}${out.note ? `, „${out.note}“` : ""}):`);
    console.log(out.codes.join("\n"));
    const csv = flag("csv");
    if (csv) {
      writeFileSync(csv, "key;notiz;batch\n" + out.codes.map((c) => `${c};"${out.note.replace(/"/g, '""')}";${out.batch}`).join("\n") + "\n");
      console.log(`→ gespeichert in ${csv}`);
    }
    return;
  }
  if (cmd === "keys" && sub === "list") {
    const api = await client();
    const { keys, stats } = await api("keys");
    const st = flag("status");
    for (const k of keys.filter((k) => !st || k.status === st)) {
      console.log([k.code, k.status.padEnd(8), k.source.padEnd(8), k.redeemedAt ? new Date(k.redeemedAt).toISOString() : "-", k.note].join("  "));
    }
    console.log(`\nGesamt ${stats.total} · unbenutzt ${stats.unused} · eingelöst ${stats.redeemed} · deaktiviert ${stats.revoked}`);
    return;
  }
  if (cmd === "keys" && sub === "revoke") {
    const api = await client();
    await api("keys/revoke", { code: arg });
    console.log(`${arg} deaktiviert.`);
    return;
  }
  if (cmd === "device" && sub === "unlock") {
    const api = await client();
    await api("devices/unlock", { deviceKey: String(arg ?? "").toLowerCase(), note: flag("note") ?? "" });
    console.log("Gerät freigeschaltet.");
    return;
  }
  console.log(`Verwendung:
  node admin.mjs hash-password [--generate]
  node admin.mjs keys create <anzahl> [--note "..."] [--csv datei.csv]
  node admin.mjs keys list [--status unused|redeemed|revoked]
  node admin.mjs keys revoke <KEY>
  node admin.mjs device unlock <geräte-id> [--note "..."]`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error("Fehler:", e.message);
    process.exit(1);
  });
}
