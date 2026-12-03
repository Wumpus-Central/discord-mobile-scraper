import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { logger } from "#src/logger.js";
import type { ExperimentCounts, ExperimentRecord, ExperimentsFile } from "#src/utils/experiments.js";
import { experimentRecordScore } from "./build.js";
import { detectCallExperiments } from "./calls.js";
import { detectNativeExperiments } from "./native.js";
import { EXPERIMENT_ID_RE, isLikelyExperimentId } from "./object-literal.js";
import { detectSettingsExperiments } from "./settings.js";
import { listSourceFiles } from "./source-files.js";
import { detectStructuralExperiments } from "./structural.js";
import type { DetectedExperiment, DetectionOptions, DetectionResult, ExperimentSource } from "./types.js";

export type { DetectedExperiment, DetectionOptions, DetectionResult, ExperimentSource } from "./types.js";

/**
 * Multi-strategy experiment detector for decompiled Discord bundles.
 *
 * Strategies, in merge priority order:
 * 1. structural object scan: experiment-shaped objects, independent of call syntax;
 * 2. call-site scan: direct/aliased createExperiment / ApexExperiment calls;
 * 3. native scan: libdiscore experiment registry IDs;
 * 4. settings scan: experiment gates embedded in settings-search.bin.
 *
 * Experiment-like IDs that no strategy classifies are logged for review but
 * never persisted. This keeps experiments.json deterministic and avoids the
 * false-positive noise of a raw bundle-wide string search.
 */

const log = logger.child({ module: "experiment-detector" });

const MAX_DETECTED_EXPERIMENTS = 5_000;

const SOURCE_PRIORITY: Record<ExperimentSource, number> = {
  structural: 4,
  call: 3,
  native: 2,
  settings: 1,
};

function candidateScore(candidate: DetectedExperiment): number {
  return SOURCE_PRIORITY[candidate.source] * 1_000 + experimentRecordScore(candidate.record);
}

function mergeCandidate(detected: Map<string, DetectedExperiment>, candidate: DetectedExperiment): void {
  const existing = detected.get(candidate.id);
  if (!existing || candidateScore(candidate) > candidateScore(existing)) {
    detected.set(candidate.id, candidate);
  }
}

function buildFile(detected: Map<string, DetectedExperiment>): ExperimentsFile {
  const legacy: Record<string, ExperimentRecord> = {};
  const apex: Record<string, ExperimentRecord> = {};
  const native: Record<string, ExperimentRecord> = {};
  const settings: Record<string, ExperimentRecord> = {};

  const ordered = [...detected.values()].sort((left, right) => left.id.localeCompare(right.id));

  for (const experiment of ordered) {
    if (experiment.category === "legacy") legacy[experiment.id] = experiment.record;
    else if (experiment.category === "apex") apex[experiment.id] = experiment.record;
    else if (experiment.category === "native") native[experiment.id] = experiment.record;
    else settings[experiment.id] = experiment.record;
  }

  return {
    schemaVersion: 2,
    experiments: legacy,
    "apex-experiments": apex,
    "native-experiments": native,
    "settings-experiments": settings,
  };
}

function countFile(file: ExperimentsFile): ExperimentCounts {
  const legacy = Object.keys(file.experiments).length;
  const apex = Object.keys(file["apex-experiments"]).length;
  const native = Object.keys(file["native-experiments"] ?? {}).length;
  const settings = Object.keys(file["settings-experiments"] ?? {}).length;

  return { legacy, apex, native, settings, total: legacy + apex + native + settings };
}

export async function detectExperiments(options: DetectionOptions): Promise<DetectionResult> {
  const files = await listSourceFiles(options.sourceDir);
  const detected = new Map<string, DetectedExperiment>();
  const allIds = new Set<string>();
  let readableFiles = 0;

  for (const relativePath of files) {
    let text: string;
    try {
      text = await readFile(join(options.sourceDir, relativePath), "utf8");
    } catch (err) {
      log.warn(err, "Skipping unreadable source file");
      continue;
    }

    readableFiles++;

    for (const match of text.matchAll(EXPERIMENT_ID_RE)) {
      allIds.add(match[0]);
    }

    for (const experiment of detectStructuralExperiments(text, relativePath)) mergeCandidate(detected, experiment);
    for (const experiment of detectCallExperiments(text, relativePath)) mergeCandidate(detected, experiment);
    for (const experiment of detectNativeExperiments(text, relativePath)) mergeCandidate(detected, experiment);
  }

  if (options.settingsSearchPath) {
    try {
      const settings = await detectSettingsExperiments(options.settingsSearchPath, "assets/data/settings-search.bin");
      for (const experiment of settings) mergeCandidate(detected, experiment);
    } catch (err) {
      log.warn(err, "Failed to scan settings-search.bin");
    }
  }

  if (detected.size > MAX_DETECTED_EXPERIMENTS) {
    throw new Error(`Experiment count exceeds safety limit (${detected.size} > ${MAX_DETECTED_EXPERIMENTS})`);
  }

  const unclassified = [...allIds]
    .filter((id) => isLikelyExperimentId(id) && !detected.has(id))
    .sort((left, right) => left.localeCompare(right));

  if (unclassified.length > 0) {
    log.warn(
      { count: unclassified.length, sample: unclassified.slice(0, 20) },
      "Unclassified experiment-like IDs (not persisted)",
    );
  }

  const file = buildFile(detected);
  const counts = countFile(file);

  if (counts.total === 0) {
    throw new Error(`No experiments detected in ${options.sourceDir}`);
  }

  log.info({ files: readableFiles, ...counts }, "Experiment detection complete");

  return { file, counts, unclassified };
}
