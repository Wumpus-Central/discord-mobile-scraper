import type { DetectedExperiment, ExperimentSource } from "./types.js";

const SOURCE_PRIORITY: Record<ExperimentSource, number> = {
  structural: 4,
  call: 3,
  native: 2,
  settings: 1,
};

function scoreCandidate({ source, record }: DetectedExperiment): number {
  const completenessBonus = record["partial"] === true ? 0 : 10;
  return SOURCE_PRIORITY[source] * 1_000 + completenessBonus + Object.keys(record).length;
}

export function mergeCandidate(
  detected: Map<string, DetectedExperiment>,
  candidate: DetectedExperiment,
  scope: "file" | "bundle",
): void {
  // Asset scans keep the last occurrence in a file. Scored merges keep the first on a tie.
  const preferLastInFile = scope === "file" && (candidate.source === "native" || candidate.source === "settings");
  const existing = detected.get(candidate.id);
  if (preferLastInFile || !existing || scoreCandidate(candidate) > scoreCandidate(existing)) {
    detected.set(candidate.id, candidate);
  }
}
