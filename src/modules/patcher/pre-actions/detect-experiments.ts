import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

import { logger } from "#src/logger.js";
import { detectExperiments as runExperimentDetection } from "#src/modules/experiment-detector/index.js";
import { readGist } from "#src/modules/opengist/index.js";
import { computeExperimentsDiff, type ExperimentsFile } from "#src/utils/experiments.js";
import type { PreAction } from "./index.js";

const log = logger.child({ module: "patcher" });

function settingsSearchPath(sourceDir: string, state: Record<string, unknown>): string {
  const unpackedPath = state["unpackedPath"];
  if (typeof unpackedPath === "string") {
    return join(unpackedPath, "assets", "data", "settings-search.bin");
  }

  return join(dirname(sourceDir), "apk", "assets", "data", "settings-search.bin");
}

export const detectExperiments: PreAction = async (sourceDir, state) => {
  const settingsPath = settingsSearchPath(sourceDir, state);
  const options = existsSync(settingsPath) ? { sourceDir, settingsSearchPath: settingsPath } : { sourceDir };

  const result = await runExperimentDetection(options);

  state["experimentsFile"] = result.file;
  state["experimentsCount"] = result.counts;

  const previous = await readGist<Partial<ExperimentsFile>>("experiments.json").catch((err: unknown) => {
    log.warn(err, "No previous experiments.json in gist - diff unavailable");
    return null;
  });

  if (previous) {
    const diff = computeExperimentsDiff(previous, result.file);
    state["experimentsDiff"] = diff;
    log.info({ added: diff.added.length, removed: diff.removed.length }, "Experiments diff computed");
  }
};
