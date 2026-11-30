// node --test tests/ (Node ≥ 22.6 mit Type-Stripping)
import { test } from "node:test";
import assert from "node:assert/strict";
import { extractJson, parseFoodAnswer, stripThinking } from "../src/lib/ai-json.ts";
import { chatCompletion, MissingAiKeyError } from "../src/lib/ai-client.ts";
import { AI_KEY_RE, AI_PROVIDERS } from "../src/lib/ai-providers.ts";

const ITEMS = '{"items":[{"name":"Reis","grams":150,"kcal":195,"protein":4,"carbs":42,"fat":0.5}]}';

test("Thinking-Ausgabe: <think>-Block wird entfernt, JSON dahinter erkannt", () => {
  const out = `<think>Ich sehe Reis {"name":"falsch"} und überlege…</think>\n${ITEMS}`;
  assert.equal(parseFoodAnswer(out)[0].name, "Reis");
  assert.equal(parseFoodAnswer(out).length, 1);
});

test("Thinking: nur schließender Tag, ```json-Fence, Text drumherum", () => {
  assert.equal(parseFoodAnswer(`blabla </think> Hier: \`\`\`json\n${ITEMS}\n\`\`\` fertig`)[0].grams, 150);
  assert.equal(parseFoodAnswer(`Klar! Das Ergebnis ist ${ITEMS}. Guten Appetit {kein json}`)[0].kcal, 195);
  assert.equal(stripThinking("<thinking>x</thinking>ok"), "ok");
  assert.equal(stripThinking("vorher <think>abgeschnitten ohne Ende"), "vorher");
});

test("JSON-Varianten: Array, {foods}, Komma-Zahlen, Strings mit Klammern", () => {
  assert.equal(parseFoodAnswer('[{"name":"Ei","grams":"60 g","kcal":"90,5"}]')[0].kcal, 91);
  assert.equal(parseFoodAnswer('{"foods":[{"name":"Apfel","grams":180}]}')[0].name, "Apfel");
  assert.deepEqual(extractJson('Text {"a":"}{[","b":[1,2]} mehr'), { a: "}{[", b: [1, 2] });
  assert.equal(parseFoodAnswer("leider nichts erkannt").length, 0);
  assert.equal(parseFoodAnswer('{"items":[]}').length, 0);
});

test("Key-Prüfung generisch (20–200 Zeichen A–Z a–z 0–9 _ - .)", () => {
  for (const k of ["gsk_" + "a".repeat(52), "sk-or-v1-" + "b".repeat(64), "sk-proj-" + "C1._-".repeat(10)]) assert.ok(AI_KEY_RE.test(k), k);
  for (const k of ["", "kurz", "mit leerzeichen 12345678901234567890", "ä".repeat(30), "x".repeat(201)]) assert.ok(!AI_KEY_RE.test(k), k);
});

type Call = { url: string; auth: string; body: Record<string, unknown> };
function mockFetch(handler: (c: Call, n: number) => { status: number; json?: unknown }) {
  const calls: Call[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const c = { url, auth: String((init.headers as Record<string, string>).Authorization), body: JSON.parse(String(init.body)) };
    calls.push(c);
    const r = handler(c, calls.length);
    return new Response(JSON.stringify(r.json ?? { error: { message: "Incorrect key gsk_SECRETSECRETSECRET" } }), { status: r.status });
  }) as typeof fetch;
  return calls;
}
const groq = (key = "gsk_" + "k".repeat(40)) => ({ provider: "groq" as const, url: AI_PROVIDERS.groq.url, model: AI_PROVIDERS.groq.model, key, extra: AI_PROVIDERS.groq.extra });

test("ohne Key → klare Fehlermeldung, kein Netzwerkaufruf", async () => {
  const calls = mockFetch(() => ({ status: 200 }));
  await assert.rejects(chatCompletion(groq(""), []), (e: Error) => e instanceof MissingAiKeyError && /KI-Key/.test(e.message) && /Groq ist kostenlos/.test(e.message));
  assert.equal(calls.length, 0);
});

test("Groq: Key nur an Groq-URL, JSON-Modus + reasoning_effort=none, Antwort mit Thinking wird gelesen", async () => {
  const calls = mockFetch(() => ({ status: 200, json: { choices: [{ message: { content: `<think>hmm</think>${ITEMS}` } }] } }));
  const content = await chatCompletion(groq(), [{ role: "user", content: "x" }]);
  assert.equal(parseFoodAnswer(content)[0].name, "Reis");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.groq.com/openai/v1/chat/completions");
  assert.equal(calls[0].auth, "Bearer gsk_" + "k".repeat(40));
  assert.deepEqual(calls[0].body.response_format, { type: "json_object" });
  assert.equal(calls[0].body.reasoning_effort, "none");
  assert.equal(calls[0].body.model, "qwen/qwen3.8-27b");
});

test("JSON-Modus nicht unterstützt (400) → einmal ohne response_format/Extras wiederholen", async () => {
  const calls = mockFetch((c) => (c.body.response_format ? { status: 400 } : { status: 200, json: { choices: [{ message: { content: ITEMS } }] } }));
  const content = await chatCompletion(groq(), [{ role: "user", content: "x" }]);
  assert.equal(parseFoodAnswer(content).length, 1);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].body.response_format, undefined);
  assert.equal(calls[1].body.reasoning_effort, undefined);
});

test("Fehler: Anbieter-Text (mit Key) wird nie angezeigt; 401/429 neutral", async () => {
  mockFetch(() => ({ status: 401 }));
  await assert.rejects(chatCompletion(groq(), []), (e: Error) => /abgelehnt/.test(e.message) && !/SECRET/.test(e.message));
  mockFetch(() => ({ status: 429 }));
  await assert.rejects(chatCompletion(groq(), []), (e: Error) => /Limit/.test(e.message) && !/SECRET/.test(e.message));
});
