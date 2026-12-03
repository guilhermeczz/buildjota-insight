import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

let browserPromise = null;

async function getBrowser() {
  if (!browserPromise) {
    browserPromise = chromium.launch({ headless: true });
  }
  return browserPromise;
}

export async function closePdfBrowser() {
  if (!browserPromise) return;
  const browser = await browserPromise;
  browserPromise = null;
  await browser.close();
}

function footerTemplate() {
  return `
    <div style="width:100%;padding:0 8mm;font-size:7px;color:#6b7280;display:flex;justify-content:space-between;">
      <span>Radar ConstruJota · Relatório diário de preços</span>
      <span>Página <span class="pageNumber"></span> de <span class="totalPages"></span></span>
    </div>
  `;
}

async function createPdf(page, options = {}) {
  await page.emulateMedia({ media: "print" });
  await page.evaluate(() => document.fonts.ready);
  return page.pdf({
    format: "A4",
    printBackground: true,
    preferCSSPageSize: false,
    margin: {
      top: "12mm",
      right: "8mm",
      bottom: "14mm",
      left: "8mm",
    },
    displayHeaderFooter: true,
    headerTemplate: "<div></div>",
    footerTemplate: footerTemplate(),
    ...options,
  });
}

export async function renderPdfBuffer(html) {
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.setContent(html, { waitUntil: "load" });
    return await createPdf(page);
  } finally {
    await page.close();
  }
}

export async function renderPdfFile({ html, outputPath }) {
  const absolute = resolve(outputPath);
  await mkdir(dirname(absolute), { recursive: true });

  const htmlPath = `${absolute}.html`;
  await writeFile(htmlPath, html, "utf8");

  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.goto(pathToFileURL(htmlPath).href, { waitUntil: "load" });
    await createPdf(page, { path: absolute });
    return { pdfPath: absolute, htmlPath };
  } finally {
    await page.close();
  }
}
