import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

// Offline test for the methodology text shipped inside docs/benchmarks-v2.json.
// The JSON is canonical benchmark output (scripts/run-benchmark.ts); this test
// guards that its methodology identifies the read measurement and the units
// used for the ratios, so a regeneration cannot silently drop or obscure them.
const data: unknown = JSON.parse(
  readFileSync(new URL("../docs/benchmarks-v2.json", import.meta.url), "utf8"),
);

interface BenchmarkV2 {
  methodology?: unknown;
  samples?: { ashlr__read?: unknown };
}

const v2 = data as BenchmarkV2;
const methodology = v2.methodology;

describe("benchmarks-v2 methodology text", () => {
  test("methodology is a non-empty string", () => {
    expect(typeof methodology).toBe("string");
    expect((methodology as string).trim().length).toBeGreaterThan(0);
  });

  test("methodology identifies the ashlr__read measurement", () => {
    const text = methodology as string;
    expect(text).toContain("**ashlr__read**");
    expect(text).toContain("snipCompact");
    expect(text).toContain("tool_result");
  });

  test("methodology states the read ratio and its units", () => {
    const text = methodology as string;
    // Ratio definition: ashlrTokens / rawTokens (lower = more savings).
    expect(text).toContain("ashlrTokens / rawTokens");
    // Token units come from the chars/4 heuristic, matching the runtime estimator.
    expect(text).toContain("chars/4");
    // Byte units are explicit: raw file bytes vs resulting byte/token count.
    expect(text).toContain("raw file bytes");
    expect(text).toContain("byte/token count");
  });

  test("read samples agree with the units the methodology declares", () => {
    const samples = v2.samples?.ashlr__read;
    expect(Array.isArray(samples)).toBe(true);
    expect((samples as unknown[]).length).toBeGreaterThan(0);
    for (const sample of samples as Record<string, number>[]) {
      for (const field of ["rawBytes", "rawTokens", "ashlrBytes", "ashlrTokens", "ratio"]) {
        expect(typeof sample[field], field).toBe("number");
        expect(Number.isFinite(sample[field]), field).toBe(true);
      }
      expect(sample.ratio).toBeCloseTo(sample.ashlrTokens / sample.rawTokens, 12);
    }
  });
});
