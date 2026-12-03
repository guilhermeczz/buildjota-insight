import { loadWorkerEnv } from "../workers/price-collector/env.mjs";

loadWorkerEnv();

const { generateDailyReport } = await import("../workers/price-collector/reports/index.mjs");
const { closePdfBrowser } = await import("../workers/price-collector/reports/pdf.mjs");

function argValue(names) {
  for (const name of names) {
    const inline = process.argv.find((arg) => arg.startsWith(`${name}=`));
    if (inline) return inline.slice(name.length + 1).trim();

    const index = process.argv.indexOf(name);
    if (index !== -1) {
      const value = process.argv[index + 1];
      if (value && !value.startsWith("--")) return value.trim();
    }
  }
  return "";
}

function hasFlag(name) {
  return process.argv.includes(name);
}

function printHelp() {
  console.log(`
Uso: node scripts/report-prices.mjs [opções]

Opções:
  --date=YYYY-MM-DD   Data de referência (padrão: hoje em America/Sao_Paulo)
  --force             Ignora REPORTS_ENABLED, relatório já enviado e filtros de envio
  --dry-run           Gera o PDF, mas não envia pelo Telegram
  --help              Mostra esta ajuda
`);
}

async function main() {
  if (hasFlag("--help") || hasFlag("-h")) {
    printHelp();
    return;
  }

  const referenceDate = argValue(["--date", "-d"]);
  if (referenceDate && !/^\d{4}-\d{2}-\d{2}$/.test(referenceDate)) {
    throw new Error("Data inválida. Use o formato YYYY-MM-DD.");
  }

  const result = await generateDailyReport({
    referenceDate: referenceDate || undefined,
    force: hasFlag("--force"),
    dryRun: hasFlag("--dry-run"),
  });

  if (result.skipped) {
    console.log(`Relatório não enviado: ${result.reason} (${result.referenceDate})`);
    return;
  }

  const comparison = result.data?.comparison;
  console.log(
    [
      result.sent ? "Relatório enviado" : "PDF gerado (sem envio)",
      result.referenceDate,
      comparison
        ? `${comparison.total} comparados, ${comparison.abaixo} abaixo, ${comparison.acima} acima`
        : "",
      result.pdfPath ? `PDF: ${result.pdfPath}` : "",
    ]
      .filter(Boolean)
      .join(" | "),
  );
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePdfBrowser().catch(() => {});
  });
