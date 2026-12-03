import type {
  ExperimentCategory,
  ExperimentCounts,
  ExperimentRecord,
  ExperimentsFile,
} from "#src/utils/experiments.js";

export type ExperimentSource = "structural" | "call" | "native" | "settings";

export interface DetectedExperiment {
  id: string;
  category: ExperimentCategory;
  source: ExperimentSource;
  record: ExperimentRecord;
}

export interface DetectionOptions {
  sourceDir: string;
  settingsSearchPath?: string;
}

export interface DetectionResult {
  file: ExperimentsFile;
  counts: ExperimentCounts;
  unclassified: string[];
}
