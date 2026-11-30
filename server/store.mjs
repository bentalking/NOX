// Minimaler JSON-Datei-Speicher. Für mehr Nutzer gegen Postgres/SQLite tauschen.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export function createStore(file) {
  mkdirSync(dirname(file), { recursive: true });
  let db = { devices: {}, quotes: {}, codes: {} };
  try {
    db = { ...db, ...JSON.parse(readFileSync(file, "utf8")) };
  } catch {
    /* neu */
  }
  let timer = null;
  const flush = () => {
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, JSON.stringify(db));
    renameSync(tmp, file);
  };
  return {
    db,
    save() {
      clearTimeout(timer);
      timer = setTimeout(flush, 200);
    },
    flush,
  };
}
