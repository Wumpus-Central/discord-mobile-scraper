import { mergeCandidate } from "./candidate-selection.js";
import { EXPERIMENT_ID_RE } from "./experiment-id.js";
import { buildJsExperiment } from "./experiment-record.js";
import { extractBalanced, parseObjectLiteral, type ParsedObjectLiteral } from "./object-literal.js";
import type { DetectedExperiment } from "./types.js";

const MAX_ENCLOSING_TRIES = 25;

interface EnclosingExperiment {
  literal: string;
  parsed: ParsedObjectLiteral;
}

function findEnclosingExperimentObject(text: string, position: number): EnclosingExperiment | null {
  let index = text.lastIndexOf("{", position);
  let tries = 0;

  while (index !== -1 && tries < MAX_ENCLOSING_TRIES) {
    const literal = extractBalanced(text, index, "{", "}");
    if (literal && index + literal.length > position) {
      const parsed = parseObjectLiteral(literal);
      const hasConfig =
        parsed.keys.has("defaultConfig") || parsed.keys.has("variations") || parsed.keys.has("treatments");
      if (parsed.keys.has("kind") && hasConfig) return { literal, parsed };
    }

    index = text.lastIndexOf("{", index - 1);
    tries++;
  }

  return null;
}

export function detectStructuralExperiments(text: string, file: string): DetectedExperiment[] {
  const detected = new Map<string, DetectedExperiment>();

  for (const match of text.matchAll(EXPERIMENT_ID_RE)) {
    const position = match.index ?? 0;
    const found = findEnclosingExperimentObject(text, position);
    if (!found) continue;

    const candidate = buildJsExperiment(found.literal, found.parsed, file, "structural");
    if (candidate) mergeCandidate(detected, candidate, "file");
  }

  return [...detected.values()];
}
