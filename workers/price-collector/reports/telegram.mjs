import { readFile } from "node:fs/promises";
import { basename } from "node:path";

const DEFAULT_API_BASE = "https://api.telegram.org";
const MAX_MESSAGE_LENGTH = 4096;
const MAX_CAPTION_LENGTH = 1024;
const DEFAULT_TIMEOUT_MS = 20_000;
const DEFAULT_ATTEMPTS = 3;
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

export class TelegramError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = "TelegramError";
    this.status = options.status ?? null;
    this.retryable = options.retryable === true;
  }
}

function cleanEnvValue(value) {
  return String(value ?? "")
    .trim()
    .replace(/^["']|["']$/g, "");
}

function parsePositiveInteger(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.trunc(number) : fallback;
}

function truncate(value, limit) {
  const text = String(value ?? "");
  return text.length <= limit ? text : text.slice(0, limit);
}

function apiUrl(config, method) {
  return `${config.apiBase.replace(/\/+$/, "")}/bot${config.token}/${method}`;
}

function backoffMs(attempt) {
  return Math.min(30_000, 1_000 * 2 ** Math.max(0, attempt - 1));
}

async function responseJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

async function requestTelegramJson(config, method, options = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== "function") {
    throw new TelegramError("Telegram: fetch indisponivel. Atualize o Node para 18 ou superior.");
  }

  const attempts = Math.max(
    1,
    parsePositiveInteger(options.attempts, parsePositiveInteger(config.attempts, DEFAULT_ATTEMPTS)),
  );
  const timeoutMs = Math.max(
    1,
    parsePositiveInteger(
      options.timeoutMs,
      parsePositiveInteger(config.timeoutMs, DEFAULT_TIMEOUT_MS),
    ),
  );
  const sleep =
    options.sleep ??
    ((milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)));

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const body = typeof options.buildBody === "function" ? options.buildBody() : options.body;
      const response = await fetchImpl(apiUrl(config, method), {
        method: "POST",
        body,
        headers: options.headers,
        signal: controller.signal,
      });
      clearTimeout(timer);

      const data = await responseJson(response);
      if (response.ok && data?.ok === true) return data.result;

      const description = String(data?.description ?? `HTTP ${response.status}`);
      const retryAfter = Number(data?.parameters?.retry_after);
      const retryable = RETRYABLE_STATUS.has(response.status);

      if (retryable && attempt < attempts) {
        const delay =
          Number.isFinite(retryAfter) && retryAfter >= 0 ? retryAfter * 1_000 : backoffMs(attempt);
        await sleep(delay);
        continue;
      }

      throw new TelegramError(`Telegram ${method}: ${description}`, {
        status: response.status,
        retryable,
      });
    } catch (error) {
      clearTimeout(timer);
      if (error instanceof TelegramError) throw error;

      if (attempt < attempts) {
        await sleep(backoffMs(attempt));
        continue;
      }

      const timeout = error?.name === "AbortError";
      throw new TelegramError(
        timeout ? `Telegram ${method}: tempo esgotado.` : `Telegram ${method}: falha de rede.`,
      );
    }
  }

  throw new TelegramError(`Telegram ${method}: falha inesperada.`);
}

export function readTelegramConfig(env = process.env) {
  const token = cleanEnvValue(env.TELEGRAM_BOT_TOKEN);
  if (!/^\d{6,}:[A-Za-z0-9_-]{20,}$/.test(token)) {
    throw new TelegramError("TELEGRAM_BOT_TOKEN ausente ou invalido.");
  }

  const chatId = cleanEnvValue(env.TELEGRAM_CEO_CHAT_ID);
  if (!/^-?\d+$/.test(chatId)) {
    throw new TelegramError("TELEGRAM_CEO_CHAT_ID ausente ou invalido.");
  }

  const configuredAllowlist = String(env.TELEGRAM_ALLOWED_CHAT_IDS ?? "")
    .split(",")
    .map((value) => cleanEnvValue(value))
    .filter(Boolean);
  const allowedChatIds = configuredAllowlist.length > 0 ? configuredAllowlist : [chatId];

  if (!allowedChatIds.includes(chatId)) {
    throw new TelegramError(
      "TELEGRAM_CEO_CHAT_ID nao esta na allowlist TELEGRAM_ALLOWED_CHAT_IDS.",
    );
  }

  return {
    token,
    chatId,
    allowedChatIds,
    apiBase: cleanEnvValue(env.TELEGRAM_API_BASE) || DEFAULT_API_BASE,
    timeoutMs: parsePositiveInteger(env.TELEGRAM_TIMEOUT_MS, DEFAULT_TIMEOUT_MS),
    attempts: parsePositiveInteger(env.TELEGRAM_ATTEMPTS, DEFAULT_ATTEMPTS),
  };
}

export async function sendTelegramMessage(text, options = {}) {
  const config = options.config ?? readTelegramConfig(options.env);
  const message = truncate(text, MAX_MESSAGE_LENGTH);

  return requestTelegramJson(config, "sendMessage", {
    ...options,
    buildBody: () => {
      const body = new URLSearchParams();
      body.set("chat_id", config.chatId);
      body.set("text", message);
      body.set("disable_web_page_preview", "true");
      if (options.parseMode) body.set("parse_mode", options.parseMode);
      return body;
    },
  });
}

export async function sendTelegramDocument(document, options = {}) {
  const config = options.config ?? readTelegramConfig(options.env);
  const filePath = String(document?.filePath ?? "");
  if (!filePath) throw new TelegramError("Telegram: caminho do documento nao informado.");

  const file = await readFile(filePath);
  const filename = String(document?.filename ?? basename(filePath));
  const caption = truncate(document?.caption, MAX_CAPTION_LENGTH);

  return requestTelegramJson(config, "sendDocument", {
    ...options,
    buildBody: () => {
      const body = new FormData();
      body.set("chat_id", config.chatId);
      if (caption) body.set("caption", caption);
      body.set("document", new Blob([file]), filename);
      return body;
    },
  });
}
