import { readdir, stat, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";

const REPORT_FILE_PATTERN = /^relatorio-precos-\d{4}-\d{2}-\d{2}\.pdf(?:\.html)?$/;
const DAY_MS = 24 * 60 * 60 * 1000;

export async function cleanupOldReportFiles({ dir, retentionDays = 90, now = new Date() } = {}) {
  if (!dir) {
    return { scanned: 0, deleted: 0, skipped: true, reason: "dir_missing" };
  }

  const days = Number(retentionDays);
  if (!Number.isFinite(days) || days <= 0) {
    return { scanned: 0, deleted: 0, skipped: true, reason: "invalid_retention" };
  }

  const cutoff = now.getTime() - days * DAY_MS;
  const absoluteDir = resolve(String(dir));

  let entries;
  try {
    entries = await readdir(absoluteDir, { withFileTypes: true });
  } catch (error) {
    if (error?.code === "ENOENT" || error?.code === "ENOTDIR") {
      return { scanned: 0, deleted: 0, skipped: true, reason: "dir_missing" };
    }
    throw error;
  }

  let scanned = 0;
  let deleted = 0;
  const errors = [];

  for (const entry of entries) {
    if (!entry.isFile() || !REPORT_FILE_PATTERN.test(entry.name)) continue;

    scanned += 1;
    const filePath = join(absoluteDir, entry.name);

    try {
      const info = await stat(filePath);
      if (info.mtimeMs >= cutoff) continue;
      await unlink(filePath);
      deleted += 1;
    } catch (error) {
      if (error?.code === "ENOENT") continue;
      errors.push({
        file: entry.name,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return { scanned, deleted, errors };
}
