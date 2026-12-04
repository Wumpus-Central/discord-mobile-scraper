import type { ExperimentRecord } from "#src/utils/experiments.js";
import { isLikelyExperimentId } from "./experiment-id.js";
import { parseObjectLiteralRecord, type ParsedObjectLiteral } from "./object-literal.js";
import type { DetectedExperiment } from "./types.js";

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export function buildJsExperiment(
  literal: string,
  parsed: ParsedObjectLiteral,
  file: string,
  source: "structural" | "call",
): DetectedExperiment | null {
  const parsedRecord = parseObjectLiteralRecord(literal);
  const record: ExperimentRecord = parsedRecord ? { ...parsedRecord } : { ...parsed.values, partial: true };

  const id =
    asString(record["name"]) ??
    asString(record["id"]) ??
    asString(parsed.values["name"]) ??
    asString(parsed.values["id"]);

  if (!id || !isLikelyExperimentId(id)) return null;

  if (typeof record["kind"] !== "string") record["kind"] = "?";
  record["source"] = source;
  record["file"] = file;

  const category = parsed.keys.has("treatments") ? "legacy" : "apex";
  return { id, category, source, record };
}
