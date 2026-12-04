import { join } from "node:path";
import { query } from "../../../server/db.mjs";
import { ensureRuntimeSchema } from "../database.mjs";
import { scheduleLocalParts, zonedDateTimeToUtc } from "../schedule.mjs";
import { cleanupOldReportFiles } from "./cleanup.mjs";
import { readReportsConfig } from "./config.mjs";
import {
  buildCaption,
  buildInsights,
  summarizeChanges,
  summarizeComparison,
  summarizeFailures,
  summarizeOwn,
} from "./calculate.mjs";
import { renderReportHtml } from "./html.mjs";
import { renderPdfFile } from "./pdf.mjs";
import {
  fetchDailyChanges,
  fetchDailyFailures,
  fetchDailyOwnPrices,
  fetchDailyPanorama,
  fetchHistoryForMappings,
} from "./queries.mjs";
import { getReportState, markReportFailed, markReportSent } from "./state.mjs";
import { sendTelegramDocument } from "./telegram.mjs";

const DAY_MS = 24 * 60 * 60 * 1000;

function log(logger, level, message, details) {
  const target = logger ?? console;
  const fn = typeof target[level] === "function" ? target[level] : target.log;
  if (typeof fn === "function") fn.call(target, message, details ?? "");
}

async function cleanupOldReports(config, logger, now) {
  try {
    const result = await cleanupOldReportFiles({
      dir: config.dir,
      retentionDays: config.retentionDays,
      now,
    });
    if (result.deleted > 0) {
      log(
        logger,
        "info",
        `Limpeza de relatórios: ${result.deleted} arquivo(s) antigo(s) removido(s).`,
      );
    }
    if (result.errors?.length > 0) {
      log(logger, "warn", "Alguns relatórios antigos não puderam ser removidos.", result.errors);
    }
  } catch (error) {
    log(logger, "warn", "Falha ao limpar relatórios antigos.", error);
  }
}

function addDaysToDateText(dateText, days) {
  const [year, month, day] = String(dateText).split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

export function formatReferenceDate(dateText) {
  const [year, month, day] = String(dateText).split("-");
  if (!year || !month || !day) return String(dateText ?? "-");
  return `${day}/${month}/${year}`;
}

export function buildDayWindow({ referenceDate, timeZone }) {
  const start = zonedDateTimeToUtc(referenceDate, "00:00", timeZone);
  const end = zonedDateTimeToUtc(addDaysToDateText(referenceDate, 1), "00:00", timeZone);
  return { start, end };
}

export function shouldNotifyReport({ comparison, changes, failures, own, config }) {
  const unavailable = failures.unavailable.length + own.indisponivel;
  const errors = failures.errors.length + own.erro;
  const hasData = comparison.total > 0 || failures.total > 0 || own.total > 0;

  if (!hasData) return { send: false, reason: "sem_dados" };
  if (config.notifyWithoutChanges) return { send: true, reason: "notify_without_changes" };
  if (changes.total > 0) return { send: true, reason: "mudancas" };
  if (config.notifyOnUnavailable && unavailable > 0) {
    return { send: true, reason: "indisponiveis" };
  }
  if (config.notifyOnError && errors > 0) return { send: true, reason: "erros" };

  return { send: false, reason: "sem_alteracoes_relevantes" };
}

function buildHistorySeries({ historyRows, rowsById, config }) {
  const grouped = new Map();

  for (const row of historyRows) {
    const mappingId = row.mapeamento_id;
    if (!grouped.has(mappingId)) grouped.set(mappingId, []);
    grouped.get(mappingId).push({
      date: new Date(row.coletado_em),
      value: Number(row.preco_concorrente),
    });
  }

  const series = [];
  for (const [mappingId, points] of grouped) {
    const validPoints = points.filter(
      (point) => Number.isFinite(point.value) && !Number.isNaN(point.date.getTime()),
    );
    if (validPoints.length < 2) continue;

    const row = rowsById.get(mappingId);
    const label = row
      ? `${row.produto} · ${row.concorrente}`
      : `Produto ${String(mappingId).slice(0, 8)}`;

    series.push({
      mappingId,
      label,
      points: validPoints,
    });
  }

  return series.slice(0, Math.max(1, Number(config.maxHistorySeries ?? 3)));
}

export function buildReportData({
  referenceDate,
  generatedAt = new Date(),
  competitors,
  panoramaRows,
  changeRows,
  failureRows,
  ownRows,
  historyRows = [],
  config,
}) {
  const comparison = summarizeComparison(panoramaRows, {
    priority: config.priorityCompetitors,
    topN: config.topN,
  });
  const changes = summarizeChanges(changeRows, {
    priority: config.priorityCompetitors,
    topN: config.topN,
  });
  const failures = summarizeFailures(failureRows, {
    priority: config.priorityCompetitors,
  });
  const own = summarizeOwn(ownRows);

  const rowsById = new Map();
  for (const row of comparison.rows) rowsById.set(row.mapeamento_id, row);
  for (const row of changes.rows) rowsById.set(row.mapeamento_id, row);
  for (const row of failures.unavailable) rowsById.set(row.mapeamento_id, row);

  const historySeries = buildHistorySeries({ historyRows, rowsById, config });
  const insights = buildInsights({ comparison, changes, failures, own, config });
  const dateLabel = formatReferenceDate(referenceDate);
  const caption = buildCaption({ dateLabel, comparison, changes, failures });

  return {
    referenceDate,
    dateLabel,
    generatedAt,
    competitors,
    comparison,
    changes,
    failures,
    own,
    historySeries,
    insights,
    caption,
    config,
    shouldNotify: shouldNotifyReport({ comparison, changes, failures, own, config }),
  };
}

async function fetchLatestExecutionId({ start, end }) {
  try {
    const { rows } = await query(
      `
        select id
        from execucoes_robo
        where iniciado_em >= $1
          and iniciado_em < $2
        order by iniciado_em desc
        limit 1
      `,
      [start, end],
    );
    return rows[0]?.id ?? null;
  } catch {
    return null;
  }
}

function historyMappingIds({ comparison, changes }) {
  const ids = new Set();
  for (const row of changes.topMovers.slice(0, 3)) ids.add(row.mapeamento_id);
  if (comparison.biggestAdvantage?.mapeamento_id) {
    ids.add(comparison.biggestAdvantage.mapeamento_id);
  }
  if (comparison.biggestRisk?.mapeamento_id) ids.add(comparison.biggestRisk.mapeamento_id);
  return [...ids].filter(Boolean);
}

export async function generateDailyReport(options = {}) {
  const env = options.env ?? process.env;
  const logger = options.logger;
  const config = options.config ?? readReportsConfig(env);
  const timeZone = config.timeZone;
  const now = options.now ?? new Date();
  const referenceDate = options.referenceDate ?? scheduleLocalParts(now, timeZone).date;
  const force = options.force === true;
  const dryRun = options.dryRun === true;

  if (!config.enabled && !force) {
    return { sent: false, skipped: true, reason: "relatorios_desativados", referenceDate };
  }

  await ensureRuntimeSchema();

  if (!dryRun) {
    await cleanupOldReports(config, logger, now);
  }

  if (!force) {
    const state = await getReportState({ referenceDate, tipo: "diario" });
    if (state?.enviado_em) {
      return {
        sent: false,
        skipped: true,
        reason: "relatorio_ja_enviado",
        referenceDate,
        state,
      };
    }
  }

  const window = buildDayWindow({ referenceDate, timeZone });
  const [panoramaRows, changeRows, failureRows, ownRows] = await Promise.all([
    fetchDailyPanorama(window),
    fetchDailyChanges(window),
    fetchDailyFailures(window),
    fetchDailyOwnPrices(window),
  ]);

  const historyIds = historyMappingIds({
    comparison: summarizeComparison(panoramaRows, {
      priority: config.priorityCompetitors,
      topN: config.topN,
    }),
    changes: summarizeChanges(changeRows, {
      priority: config.priorityCompetitors,
      topN: config.topN,
    }),
  });

  const historyStart = new Date(window.end.getTime() - Math.max(1, config.trackingDays) * DAY_MS);
  const historyRows =
    historyIds.length > 0
      ? await fetchHistoryForMappings({
          mappingIds: historyIds,
          start: historyStart,
          end: window.end,
        })
      : [];

  const data = buildReportData({
    referenceDate,
    generatedAt: now,
    competitors: config.priorityCompetitors,
    panoramaRows,
    changeRows,
    failureRows,
    ownRows,
    historyRows,
    config,
  });

  if (!force && !data.shouldNotify.send) {
    return {
      sent: false,
      skipped: true,
      reason: data.shouldNotify.reason,
      referenceDate,
      data,
    };
  }

  const html = renderReportHtml(data);
  const filePath = join(config.dir, `relatorio-precos-${referenceDate}.pdf`);
  const executionId = options.executionId ?? (await fetchLatestExecutionId(window));

  let rendered;
  try {
    rendered = await renderPdfFile({ html, outputPath: filePath });
  } catch (error) {
    if (!dryRun) {
      await markReportFailed({
        referenceDate,
        tipo: "diario",
        execucaoId: executionId,
        filePath,
        error,
      }).catch((stateError) =>
        log(logger, "warn", "Falha ao registrar erro do relatório.", stateError),
      );
    }
    throw error;
  }

  if (dryRun || options.send === false) {
    log(logger, "info", `PDF gerado em ${rendered.pdfPath}`);
    return {
      sent: false,
      dryRun: true,
      referenceDate,
      data,
      pdfPath: rendered.pdfPath,
      htmlPath: rendered.htmlPath,
    };
  }

  try {
    await sendTelegramDocument(
      {
        filePath: rendered.pdfPath,
        filename: `relatorio-precos-${referenceDate}.pdf`,
        caption: data.caption,
      },
      { env },
    );
  } catch (error) {
    await markReportFailed({
      referenceDate,
      tipo: "diario",
      execucaoId: executionId,
      filePath: rendered.pdfPath,
      error,
    }).catch((stateError) =>
      log(logger, "warn", "Falha ao registrar erro do relatório.", stateError),
    );
    throw error;
  }

  await markReportSent({
    referenceDate,
    tipo: "diario",
    execucaoId: executionId,
    filePath: rendered.pdfPath,
  });

  log(logger, "info", `Relatório diário enviado: ${referenceDate}`);

  return {
    sent: true,
    referenceDate,
    data,
    pdfPath: rendered.pdfPath,
    htmlPath: rendered.htmlPath,
  };
}
