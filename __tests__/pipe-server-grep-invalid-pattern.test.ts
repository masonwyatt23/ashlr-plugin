import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ToolResult } from "../servers/_tool-base";

const toolBase = new URL("../servers/_tool-base.ts", import.meta.url).href;
const grepHandler = new URL("../servers/grep-server-handlers.ts", import.meta.url).href;
const pipeHandler = new URL("../servers/pipe-server-handlers.ts", import.meta.url).href;

test("ctx.grep reports an invalid regex as a tool error and accepts a corrected pattern", async () => {
  const root = await mkdtemp(join(tmpdir(), "pipe-grep-invalid-pattern-"));
  const project = join(root, "project");
  const home = join(root, "home");
  try {
    await mkdir(project);
    await mkdir(home);
    await writeFile(join(project, "fixture.txt"), "literal ( marker\nunrelated line\n");

    // Isolate the import-time pipe flag and tool registry from other tests.
    const script = `
      const { getTool } = await import(${JSON.stringify(toolBase)});
      await import(${JSON.stringify(grepHandler)});
      await import(${JSON.stringify(pipeHandler)});
      const pipe = getTool("ashlr__pipe");
      if (!pipe) throw new Error("ashlr__pipe was not registered");
      const ctx = { sessionId: "pipe-grep-invalid-pattern", env: process.env };
      const search = (pattern) => pipe.handler({
        expr: "return await ctx.grep(" + JSON.stringify({ pattern, cwd: ".", bypassSummary: true }) + ");",
        timeout_ms: 5000,
      }, ctx);
      const invalid = await search("(");
      const corrected = await search(${JSON.stringify("\\(")});
      console.log(JSON.stringify({ invalid, corrected }));
    `;
    const proc = Bun.spawn({
      cmd: [process.execPath, "-e", script],
      cwd: project,
      env: {
        ...process.env,
        HOME: home,
        ASHLR_HOME_OVERRIDE: home,
        CLAUDE_PROJECT_DIR: project,
        ASHLR_ALLOW_PROJECT_PATHS: "",
        ASHLR_PIPE_ENABLE: "1",
        ASHLR_GENOME_RETRIEVAL: "off",
        ASHLR_DISABLE_CLOUD_LLM: "1",
        ASHLR_CONTEXT_DB_DISABLE: "1",
        ASHLR_STATS_SYNC: "1",
        ASHLR_SESSION_LOG: "0",
        RIPGREP_CONFIG_PATH: "",
      },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    expect(exitCode).toBe(0);
    expect(stderr).toBe("");
    const { invalid, corrected } = JSON.parse(stdout) as {
      invalid: ToolResult;
      corrected: ToolResult;
    };

    expect(invalid.isError).toBe(true);
    expect(invalid.content).toHaveLength(1);
    expect(invalid.content[0].type).toBe("text");
    const message = invalid.content[0].text;
    expect(message).toStartWith("ashlr__pipe: ripgrep exited 2");
    expect(message).toContain("regex parse error");
    expect(message).toContain("\n  fix: rewrite it in Rust regex syntax");
    expect(message).not.toContain("[no matches]");
    expect(message).not.toContain("literal ( marker");
    expect(message).not.toMatch(/fixture\.txt:\d+:/);

    // Escaping the same character gives a real match in the same fixture.
    expect(corrected.isError).not.toBe(true);
    expect(corrected.content).toHaveLength(1);
    const match = JSON.parse(corrected.content[0].text) as string;
    expect(match).toContain("fixture.txt:1:literal ( marker");
    expect(match).not.toContain("unrelated line");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 30_000);
