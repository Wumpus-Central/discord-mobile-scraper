import { buildDetectedExperiment, experimentRecordScore } from "./build.js";
import { EXPERIMENT_ID_RE, findEnclosingExperimentObject } from "./object-literal.js";
import type { DetectedExperiment } from "./types.js";

export function detectStructuralExperiments(text: string, file: string): DetectedExperiment[] {
  const detected = new Map<string, DetectedExperiment>();

  for (const match of text.matchAll(EXPERIMENT_ID_RE)) {
    const position = match.index ?? 0;
    const found = findEnclosingExperimentObject(text, position);
    if (!found) continue;

    const candidate = buildDetectedExperiment(found.literal, found.parsed, file, "structural");
    if (!candidate) continue;

    const existing = detected.get(candidate.id);
    if (!existing || experimentRecordScore(candidate.record) > experimentRecordScore(existing.record)) {
      detected.set(candidate.id, candidate);
    }
  }

  return [...detected.values()];
}
