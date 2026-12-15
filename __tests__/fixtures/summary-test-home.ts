import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export function isolateSummaryTestHome(): () => void {
  const originalHome = process.env.HOME;
  const originalSync = process.env.ASHLR_STATS_SYNC;
  const home = mkdtempSync(join(tmpdir(), "ashlr-summary-test-"));
  process.env.HOME = home;
  // Flush stats before cleanup so a delayed write can't reach another test's home.
  process.env.ASHLR_STATS_SYNC = "1";

  return () => {
    if (originalHome === undefined) delete process.env.HOME;
    else process.env.HOME = originalHome;
    if (originalSync === undefined) delete process.env.ASHLR_STATS_SYNC;
    else process.env.ASHLR_STATS_SYNC = originalSync;
    rmSync(home, { recursive: true, force: true });
  };
}
