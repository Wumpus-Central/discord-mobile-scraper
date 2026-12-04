import { readFile } from "node:fs/promises";

import type { ExperimentRecord } from "#src/utils/experiments.js";
import { mergeCandidate } from "./candidate-selection.js";
import { EXPERIMENT_ID_RE, isLikelyExperimentId } from "./experiment-id.js";
import type { DetectedExperiment } from "./types.js";

const LABEL_LOOKBEHIND = 240;

function extractLabel(text: string, position: number): string | null {
  const context = text.slice(Math.max(0, position - LABEL_LOOKBEHIND), position);
  const parts = context
    .split(/[^\x20-\x7E]+/)
    .map((part) => part.trim())
    .filter(Boolean);

  const candidate = parts
    .at(-1)
    ?.replace(/[#*]+$/g, "")
    .trim();
  if (!candidate || candidate.length < 4 || candidate.length > 80) return null;

  return candidate;
}

export async function detectSettingsExperiments(filePath: string, relativeFile: string): Promise<DetectedExperiment[]> {
  const text = await readFile(filePath, "latin1");
  const detected = new Map<string, DetectedExperiment>();

  for (const match of text.matchAll(EXPERIMENT_ID_RE)) {
    const id = match[0];
    if (!isLikelyExperimentId(id)) continue;

    const record: ExperimentRecord = { name: id, source: "settings", file: relativeFile };
    const label = extractLabel(text, match.index ?? 0);
    if (label) record.label = label;

    mergeCandidate(detected, { id, category: "settings", source: "settings", record }, "file");
  }

  return [...detected.values()];
}
