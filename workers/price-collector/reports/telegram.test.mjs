import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  TelegramError,
  readTelegramConfig,
  sendTelegramDocument,
  sendTelegramMessage,
} from "./telegram.mjs";

const validToken = `123456789:${"a".repeat(35)}`;
const validConfig = {
  token: validToken,
  chatId: "123456789",
  allowedChatIds: ["123456789"],
  apiBase: "https://api.telegram.org",
  timeoutMs: 1000,
  attempts: 3,
};

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

test("readTelegramConfig validates token, chat id, and allowlist", () => {
  const config = readTelegramConfig({
    TELEGRAM_BOT_TOKEN: `"${validToken}"`,
    TELEGRAM_CEO_CHAT_ID: "-1001234567890",
    TELEGRAM_ALLOWED_CHAT_IDS: "-1001234567890,123",
  });

  assert.equal(config.token, validToken);
  assert.equal(config.chatId, "-1001234567890");
  assert.deepEqual(config.allowedChatIds, ["-1001234567890", "123"]);

  assert.throws(() => readTelegramConfig({}), TelegramError);
  assert.throws(
    () => readTelegramConfig({ TELEGRAM_BOT_TOKEN: "invalido", TELEGRAM_CEO_CHAT_ID: "1" }),
    /token/i,
  );
  assert.throws(
    () => readTelegramConfig({ TELEGRAM_BOT_TOKEN: validToken, TELEGRAM_CEO_CHAT_ID: "abc" }),
    /chat_id/i,
  );
  assert.throws(
    () =>
      readTelegramConfig({
        TELEGRAM_BOT_TOKEN: validToken,
        TELEGRAM_CEO_CHAT_ID: "999",
        TELEGRAM_ALLOWED_CHAT_IDS: "123",
      }),
    /allowlist/i,
  );
});

test("sendTelegramMessage posts chat_id and text", async () => {
  let captured;
  const result = await sendTelegramMessage("Teste Radar", {
    config: validConfig,
    fetchImpl: async (url, init) => {
      captured = { url, init };
      return jsonResponse({ ok: true, result: { message_id: 42 } });
    },
  });

  assert.equal(result.message_id, 42);
  assert.equal(captured.url, `https://api.telegram.org/bot${validToken}/sendMessage`);

  const body = new URLSearchParams(captured.init.body.toString());
  assert.equal(body.get("chat_id"), "123456789");
  assert.equal(body.get("text"), "Teste Radar");
  assert.equal(body.get("disable_web_page_preview"), "true");
});

test("sendTelegramMessage retries 429 and respects retry_after", async () => {
  let calls = 0;
  const sleeps = [];
  const result = await sendTelegramMessage("Teste", {
    config: validConfig,
    sleep: async (milliseconds) => sleeps.push(milliseconds),
    fetchImpl: async () => {
      calls += 1;
      if (calls === 1) {
        return jsonResponse(
          {
            ok: false,
            error_code: 429,
            description: "Too Many Requests",
            parameters: { retry_after: 0 },
          },
          429,
        );
      }
      return jsonResponse({ ok: true, result: { message_id: 7 } });
    },
  });

  assert.equal(result.message_id, 7);
  assert.equal(calls, 2);
  assert.deepEqual(sleeps, [0]);
});

test("sendTelegramMessage does not expose the bot token on API errors", async () => {
  await assert.rejects(
    sendTelegramMessage("Teste", {
      config: validConfig,
      attempts: 1,
      fetchImpl: async () =>
        jsonResponse({ ok: false, error_code: 401, description: "Unauthorized" }, 401),
    }),
    (error) => {
      assert.ok(error instanceof TelegramError);
      assert.match(error.message, /Unauthorized/);
      assert.equal(error.message.includes(validToken), false);
      return true;
    },
  );
});

test("sendTelegramDocument posts a file with caption", async () => {
  const directory = await mkdtemp(join(tmpdir(), "telegram-report-"));
  const filePath = join(directory, "relatorio.pdf");
  await writeFile(filePath, "%PDF-1.4 teste");

  let captured;
  try {
    const result = await sendTelegramDocument(
      { filePath, caption: "Resumo diário" },
      {
        config: validConfig,
        fetchImpl: async (url, init) => {
          captured = { url, init };
          return jsonResponse({ ok: true, result: { message_id: 99 } });
        },
      },
    );

    assert.equal(result.message_id, 99);
    assert.equal(captured.url, `https://api.telegram.org/bot${validToken}/sendDocument`);
    assert.ok(captured.init.body instanceof FormData);
    assert.equal(captured.init.body.get("chat_id"), "123456789");
    assert.equal(captured.init.body.get("caption"), "Resumo diário");
    const document = captured.init.body.get("document");
    assert.ok(document instanceof Blob);
    assert.equal(document.name, "relatorio.pdf");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
