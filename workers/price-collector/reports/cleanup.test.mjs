import assert from "node:assert/strict";
import test from "node:test";
import { access, mkdir, mkdtemp, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { cleanupOldReportFiles } from "./cleanup.mjs";

async function makeTempDir() {
  return mkdtemp(join(tmpdir(), "radar-report-cleanup-"));
}

async function createReportFile(dir, name, date) {
  const filePath = join(dir, name);
  await writeFile(filePath, "conteudo");
  await utimes(filePath, date, date);
  return filePath;
}

test("cleanupOldReportFiles removes only expired PDF and HTML reports", async () => {
  const dir = await makeTempDir();
  const oldDate = new Date("2026-08-01T12:00:00.000Z");
  const recentDate = new Date("2026-12-01T12:00:00.000Z");
  const now = new Date("2026-12-03T12:00:00.000Z");

  try {
    const oldPdf = await createReportFile(dir, "relatorio-precos-2026-08-01.pdf", oldDate);
    const oldHtml = await createReportFile(dir, "relatorio-precos-2026-08-01.pdf.html", oldDate);
    const recentPdf = await createReportFile(dir, "relatorio-precos-2026-12-01.pdf", recentDate);
    const otherFile = await createReportFile(dir, "backup-manual.pdf", oldDate);
    await mkdir(join(dir, "relatorio-precos-2026-08-02.pdf"));

    const result = await cleanupOldReportFiles({ dir, retentionDays: 90, now });

    assert.deepEqual(result, { scanned: 3, deleted: 2, errors: [] });
    assert.deepEqual((await readdir(dir)).sort(), [
      "backup-manual.pdf",
      "relatorio-precos-2026-08-02.pdf",
      "relatorio-precos-2026-12-01.pdf",
    ]);
    await assert.rejects(() => access(oldPdf));
    await assert.rejects(() => access(oldHtml));
    await access(recentPdf);
    await access(otherFile);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("cleanupOldReportFiles does not delete when retention is invalid", async () => {
  const dir = await makeTempDir();
  try {
    const filePath = await createReportFile(
      dir,
      "relatorio-precos-2026-08-01.pdf",
      new Date("2026-08-01T12:00:00.000Z"),
    );

    assert.deepEqual(await cleanupOldReportFiles({ dir, retentionDays: 0 }), {
      scanned: 0,
      deleted: 0,
      skipped: true,
      reason: "invalid_retention",
    });
    await access(filePath);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("cleanupOldReportFiles treats a missing directory as a safe no-op", async () => {
  const dir = join(tmpdir(), `radar-report-missing-${Date.now()}`);
  assert.deepEqual(await cleanupOldReportFiles({ dir, retentionDays: 90 }), {
    scanned: 0,
    deleted: 0,
    skipped: true,
    reason: "dir_missing",
  });
  assert.deepEqual(await cleanupOldReportFiles({ retentionDays: 90 }), {
    scanned: 0,
    deleted: 0,
    skipped: true,
    reason: "dir_missing",
  });
});
