import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";

import { logger } from "#src/logger.js";

const log = logger.child({ module: "experiment-detector" });

const SOURCE_FILE_RE = /\.(?:js|tsx?)$/;
const MAX_SOURCE_FILE_BYTES = 50 * 1024 * 1024;

export async function listSourceFiles(root: string): Promise<string[]> {
  const entries = await readdir(root, { recursive: true });
  const files: string[] = [];

  for (const entry of entries) {
    if (!SOURCE_FILE_RE.test(entry)) continue;
    if (entry.split(/[\\/]/).includes(".git")) continue;

    const path = join(root, entry);
    try {
      const info = await stat(path);
      if (!info.isFile()) continue;
      if (info.size > MAX_SOURCE_FILE_BYTES) {
        log.warn({ file: entry, sizeMb: Number((info.size / 1024 / 1024).toFixed(2)) }, "Skipping oversized file");
        continue;
      }
      files.push(entry);
    } catch (err) {
      log.warn(err, "Skipping unreadable source entry");
    }
  }

  return files.sort((left, right) => left.localeCompare(right));
}
