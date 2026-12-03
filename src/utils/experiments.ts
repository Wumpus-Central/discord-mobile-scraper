export type ExperimentCategory = "legacy" | "apex" | "native" | "settings";

export interface ExperimentRecord {
  [key: string]: unknown;
  kind?: string;
  label?: string;
  source?: string;
  file?: string;
}

export interface ExperimentsFile {
  schemaVersion?: 2;
  experiments: Record<string, ExperimentRecord>;
  "apex-experiments": Record<string, ExperimentRecord>;
  "native-experiments"?: Record<string, ExperimentRecord>;
  "settings-experiments"?: Record<string, ExperimentRecord>;
}

export interface ExperimentCounts {
  legacy: number;
  apex: number;
  native: number;
  settings: number;
  total: number;
}

export interface ExperimentChange {
  id: string;
  kind: string;
  type: ExperimentCategory;
}

export interface ExperimentsDiff {
  added: ExperimentChange[];
  removed: ExperimentChange[];
}

function readKind(record: unknown): string {
  if (typeof record !== "object" || record === null) return "?";

  const kind = (record as Record<string, unknown>)["kind"];
  return typeof kind === "string" ? kind : "?";
}

function collectChanges(
  previous: Record<string, ExperimentRecord>,
  current: Record<string, ExperimentRecord>,
  type: ExperimentChange["type"],
): { added: ExperimentChange[]; removed: ExperimentChange[] } {
  const added: ExperimentChange[] = [];
  const removed: ExperimentChange[] = [];

  for (const [id, record] of Object.entries(current)) {
    if (!(id in previous)) {
      added.push({ id, kind: readKind(record), type });
    }
  }

  for (const [id, record] of Object.entries(previous)) {
    if (!(id in current)) {
      removed.push({ id, kind: readKind(record), type });
    }
  }

  return { added, removed };
}

export function computeExperimentsDiff(previous: Partial<ExperimentsFile>, current: ExperimentsFile): ExperimentsDiff {
  const legacy = collectChanges(previous.experiments ?? {}, current.experiments, "legacy");
  const apex = collectChanges(previous["apex-experiments"] ?? {}, current["apex-experiments"], "apex");
  const native = collectChanges(previous["native-experiments"] ?? {}, current["native-experiments"] ?? {}, "native");
  const settings = collectChanges(
    previous["settings-experiments"] ?? {},
    current["settings-experiments"] ?? {},
    "settings",
  );

  return {
    added: [...legacy.added, ...apex.added, ...native.added, ...settings.added],
    removed: [...legacy.removed, ...apex.removed, ...native.removed, ...settings.removed],
  };
}
