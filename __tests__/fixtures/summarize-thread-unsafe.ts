import assert from "node:assert/strict";
import { PROMPTS, summarizeIfLarge } from "../../servers/_summarize";

const source = [
  "export function invalidate(key: string) {",
  "  // THREAD-UNSAFE",
  "  // Caller must hold the cache mutex during eviction.",
  "  return sharedCache.delete(key);",
  "}",
].join("\n");
const preservationClause =
  /Preserve VERBATIM with line numbers:\s*(?:[^;]*;\s*)?every (?:[A-Z-]+\|)*THREAD-UNSAFE(?:\|[A-Z-]+)* marker;/;
const endpoint = "http://127.0.0.1:1234/v1";
type Message = { role: string; content: string };
const requests: Array<{ url: string; messages: Message[] }> = [];

globalThis.fetch = Object.assign(
  async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const { messages } = JSON.parse(String(init?.body)) as { messages: Message[] };
    requests.push({ url: String(input), messages });
    // Model a provider that retains the annotation only when instructed to do so.
    const lines = messages[1].content.split("\n");
    const markerIndex = lines.findIndex((line) => line.trim() === "// THREAD-UNSAFE");
    const kept = preservationClause.test(messages[0].content) && markerIndex >= 0
      ? lines.slice(markerIndex, markerIndex + 3).map((line, index) => `${markerIndex + index + 1}: ${line}`)
      : [];
    return Response.json({
      choices: [{ message: { content: ["Evicts a cached entry.", ...kept].join("\n") } }],
    });
  },
  { preconnect: fetch.preconnect },
);

const options = {
  toolName: "ashlr__read",
  systemPrompt: PROMPTS.read,
  thresholdBytes: 1,
  endpointOverride: endpoint,
};
const fresh = await summarizeIfLarge(source, options);
assert.deepEqual(requests, [{
  url: `${endpoint}/chat/completions`,
  messages: [
    { role: "system", content: PROMPTS.read },
    { role: "user", content: source },
  ],
}]);
assert.equal(fresh.wasCached, false);
assert.equal(fresh.summarized, true);
assert.equal(fresh.fellBack, false);
assert.deepEqual(fresh.text.split("\n").slice(0, 4), [
  "Evicts a cached entry.",
  "2:   // THREAD-UNSAFE",
  "3:   // Caller must hold the cache mutex during eviction.",
  "4:   return sharedCache.delete(key);",
]);

const cached = await summarizeIfLarge(source, options);
assert.deepEqual(cached, { ...fresh, wasCached: true });
assert.equal(requests.length, 1);
