import type { ExperimentRecord } from "#src/utils/experiments.js";
import { mergeCandidate } from "./candidate-selection.js";
import { EXPERIMENT_ID_RE, isLikelyExperimentId } from "./experiment-id.js";
import type { DetectedExperiment } from "./types.js";

const LABEL_LOOKAHEAD = 2_000;

export function detectNativeExperiments(text: string, file: string): DetectedExperiment[] {
  if (!file.includes("libdiscore")) return [];

  const detected = new Map<string, DetectedExperiment>();
  const matches = [...text.matchAll(EXPERIMENT_ID_RE)];

  for (let index = 0; index < matches.length; index++) {
    const match = matches[index];
    const id = match?.[0];
    const position = match?.index ?? 0;
    if (!id || !isLikelyExperimentId(id)) continue;

    const nextPosition = matches[index + 1]?.index ?? text.length;
    const segment = text.slice(position, Math.min(nextPosition, position + LABEL_LOOKAHEAD));
    const label = /\.label\s*=\s*["']([^"']+)["']/.exec(segment)?.[1];

    const record: ExperimentRecord = { name: id, source: "native", file };
    if (label) record.label = label;

    mergeCandidate(detected, { id, category: "native", source: "native", record }, "file");
  }

  return [...detected.values()];
}
