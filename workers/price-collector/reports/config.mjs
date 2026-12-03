import { resolve } from "node:path";

function booleanValue(value, fallback) {
  if (value == null || value === "") return fallback;
  return ["1", "true", "sim", "yes", "on"].includes(String(value).trim().toLowerCase());
}

function positiveInteger(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.trunc(number) : fallback;
}

function listValue(value, fallback) {
  const items = String(value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return items.length > 0 ? items : fallback;
}

export const DEFAULT_PRIORITY_COMPETITORS = Object.freeze([
  "COFEMA",
  "CONSTRUJA",
  "MAREST",
  "MEGALESTE",
]);

export function readReportsConfig(env = process.env) {
  return {
    enabled: booleanValue(env.REPORTS_ENABLED, false),
    mode: String(env.REPORTS_MODE ?? "daily")
      .trim()
      .toLowerCase(),
    dir: resolve(String(env.REPORTS_DIR ?? "./reports")),
    retentionDays: positiveInteger(env.REPORTS_RETENTION_DAYS, 90),
    topN: positiveInteger(env.REPORTS_TOP_N, 20),
    trackingDays: positiveInteger(env.REPORTS_TRACKING_DAYS, 30),
    maxHistorySeries: positiveInteger(env.REPORTS_MAX_HISTORY_SERIES, 3),
    dailyTime: String(env.REPORTS_DAILY_TIME ?? "23:50").slice(0, 5),
    priorityCompetitors: listValue(
      env.REPORTS_PRIORITY_COMPETITORS,
      DEFAULT_PRIORITY_COMPETITORS,
    ).map((name) => name.toUpperCase()),
    notifyOnError: booleanValue(env.REPORTS_NOTIFY_ON_ERROR, true),
    notifyWithoutChanges: booleanValue(env.REPORTS_NOTIFY_WITHOUT_CHANGES, false),
    notifyOnUnavailable: booleanValue(env.REPORTS_NOTIFY_ON_UNAVAILABLE, true),
    errorMessage: String(
      env.REPORTS_ERROR_MESSAGE ??
        "Entre em contato com o desenvolvedor: erro na leitura de precos.",
    ).trim(),
    strict: booleanValue(env.REPORTS_STRICT, false),
    timeZone: String(env.SCHEDULE_TIMEZONE ?? "America/Sao_Paulo").trim(),
  };
}
