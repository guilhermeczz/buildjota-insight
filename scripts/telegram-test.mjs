import { loadWorkerEnv } from "../workers/price-collector/env.mjs";

loadWorkerEnv();

const { readTelegramConfig, sendTelegramDocument, sendTelegramMessage } = await import(
  "../workers/price-collector/reports/telegram.mjs"
);

function argValue(name) {
  const prefix = `${name}=`;
  const value = process.argv.find((arg) => arg.startsWith(prefix));
  return value ? value.slice(prefix.length).trim() : "";
}

async function main() {
  const config = readTelegramConfig();
  const documentPath = argValue("--document");
  const text =
    argValue("--text") ||
    `Teste Radar ConstruJota - ${new Date().toLocaleString("pt-BR", {
      timeZone: "America/Sao_Paulo",
    })}`;

  console.log(`Destino: chat_id=${config.chatId}`);

  if (documentPath) {
    const result = await sendTelegramDocument({
      filePath: documentPath,
      caption: text,
    });
    console.log(`Documento enviado: message_id=${result.message_id}`);
    return;
  }

  const result = await sendTelegramMessage(text);
  console.log(`Mensagem enviada: message_id=${result.message_id}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
