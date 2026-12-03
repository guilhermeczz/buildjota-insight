import assert from "node:assert/strict";
import test from "node:test";

import { compareByPriority } from "./calculate.mjs";
import { readReportsConfig } from "./config.mjs";
import { renderReportHtml } from "./html.mjs";
import {
  buildDayWindow,
  buildReportData,
  formatReferenceDate,
  shouldNotifyReport,
} from "./index.mjs";

const mappingA = "11111111-1111-1111-1111-111111111111";
const mappingB = "22222222-2222-2222-2222-222222222222";

function config() {
  return readReportsConfig({
    REPORTS_ENABLED: "true",
    REPORTS_NOTIFY_ON_ERROR: "true",
    REPORTS_NOTIFY_ON_UNAVAILABLE: "true",
  });
}

function fixtures() {
  const panoramaRows = [
    {
      mapeamento_id: mappingA,
      produto: "Cimento CP II 50kg",
      sku_interno: "CIM-001",
      familia: "Cimento",
      concorrente: "COFEMA",
      sku_concorrente: "123",
      url_produto: "https://example.com/cimento",
      preco_construjota: 30,
      preco_concorrente: 35,
    },
    {
      mapeamento_id: mappingB,
      produto: "Areia média",
      sku_interno: "ARE-001",
      familia: "Agregados",
      concorrente: "MAREST",
      sku_concorrente: "456",
      url_produto: "https://example.com/areia",
      preco_construjota: 100,
      preco_concorrente: 80,
    },
    {
      mapeamento_id: "33333333-3333-3333-3333-333333333333",
      produto: "Bloco cerâmico",
      sku_interno: "BLO-001",
      familia: "Alvenaria",
      concorrente: "MEGALESTE",
      sku_concorrente: "789",
      url_produto: "javascript:alert(1)",
      preco_construjota: 50,
      preco_concorrente: 50,
    },
  ];

  const changeRows = [
    {
      mapeamento_id: mappingA,
      produto: "Cimento CP II 50kg",
      sku_interno: "CIM-001",
      familia: "Cimento",
      concorrente: "COFEMA",
      sku_concorrente: "123",
      url_produto: "https://example.com/cimento",
      preco_concorrente_anterior: 30,
      preco_concorrente: 35,
      coletado_em_anterior: "2026-11-21T18:00:00.000Z",
      coletado_em: "2026-11-22T18:00:00.000Z",
    },
    {
      mapeamento_id: mappingB,
      produto: "Areia média",
      sku_interno: "ARE-001",
      familia: "Agregados",
      concorrente: "MAREST",
      sku_concorrente: "456",
      url_produto: "https://example.com/areia",
      preco_concorrente_anterior: 100,
      preco_concorrente: 80,
      coletado_em_anterior: "2026-11-21T18:00:00.000Z",
      coletado_em: "2026-11-22T18:00:00.000Z",
    },
  ];

  const failureRows = [
    {
      mapeamento_id: mappingA,
      produto: "Cimento CP II 50kg",
      sku_interno: "CIM-001",
      familia: "Cimento",
      concorrente: "COFEMA",
      sku_concorrente: "123",
      status: "indisponivel",
      mensagem_erro: "PRODUTO INDISPONÍVEL",
      coletado_em: "2026-11-22T18:00:00.000Z",
      ultimo_preco: 35,
      ultima_atualizacao: "2026-11-22T18:00:00.000Z",
    },
    {
      mapeamento_id: mappingB,
      produto: "Areia média",
      sku_interno: "ARE-001",
      familia: "Agregados",
      concorrente: "MAREST",
      sku_concorrente: "456",
      status: "erro",
      mensagem_erro: "Timeout ao abrir página",
      coletado_em: "2026-11-22T18:00:00.000Z",
    },
  ];

  const ownRows = [
    {
      mapeamento_id: mappingA,
      produto: "Cimento CP II 50kg",
      sku_interno: "CIM-001",
      familia: "Cimento",
      status: "sucesso",
      preco: 30,
      coletado_em: "2026-11-22T18:00:00.000Z",
    },
    {
      mapeamento_id: mappingB,
      produto: "Areia média",
      sku_interno: "ARE-001",
      familia: "Agregados",
      status: "indisponivel",
      preco: null,
      mensagem: "Produto indisponível",
      coletado_em: "2026-11-22T18:00:00.000Z",
    },
  ];

  const historyRows = [
    ...["2026-11-20", "2026-11-21", "2026-11-22"].map((date, index) => ({
      mapeamento_id: mappingA,
      preco_concorrente: 30 + index,
      coletado_em: `${date}T18:00:00.000Z`,
    })),
    ...["2026-11-20", "2026-11-21", "2026-11-22"].map((date, index) => ({
      mapeamento_id: mappingB,
      preco_concorrente: 100 - index * 10,
      coletado_em: `${date}T18:00:00.000Z`,
    })),
  ];

  return { panoramaRows, changeRows, failureRows, ownRows, historyRows };
}

test("buildReportData summarizes comparison, changes, failures, and own prices", () => {
  const data = buildReportData({
    referenceDate: "2026-11-22",
    generatedAt: new Date("2026-11-22T21:00:00.000Z"),
    competitors: ["COFEMA", "CONSTRUJA", "MAREST", "MEGALESTE"],
    ...fixtures(),
    config: config(),
  });

  assert.equal(data.dateLabel, "22/11/2026");
  assert.equal(data.comparison.total, 3);
  assert.equal(data.comparison.abaixo, 1);
  assert.equal(data.comparison.acima, 1);
  assert.equal(data.comparison.igual, 1);
  assert.equal(data.comparison.porConcorrente[0].nome, "COFEMA");

  assert.equal(data.changes.total, 2);
  assert.equal(data.changes.subiram, 1);
  assert.equal(data.changes.cairam, 1);
  assert.equal(data.changes.topMovers.length, 2);

  assert.equal(data.failures.unavailable.length, 1);
  assert.equal(data.failures.errors.length, 1);
  assert.equal(data.own.total, 2);
  assert.equal(data.own.sucesso, 1);
  assert.equal(data.own.indisponivel, 1);

  assert.equal(data.historySeries.length, 2);
  assert.match(data.caption, /2 mudanças/);
  assert.equal(data.shouldNotify.send, true);
  assert.equal(data.shouldNotify.reason, "mudancas");
});

test("compareByPriority orders names and summary objects by configured priority", () => {
  const priority = ["COFEMA", "CONSTRUJA", "MAREST", "MEGALESTE"];
  const names = ["MEGALESTE", "MAREST", "COFEMA"].sort(compareByPriority(priority));
  assert.deepEqual(names, ["COFEMA", "MAREST", "MEGALESTE"]);

  const groups = [
    { nome: "MEGALESTE", total: 1 },
    { nome: "COFEMA", total: 1 },
    { nome: "MAREST", total: 1 },
  ].sort(compareByPriority(priority));
  assert.deepEqual(
    groups.map((group) => group.nome),
    ["COFEMA", "MAREST", "MEGALESTE"],
  );
});

test("shouldNotifyReport honors unavailable and no-change settings", () => {
  const base = {
    comparison: { total: 3, abaixo: 1, acima: 1, igual: 1 },
    changes: { total: 0, subiram: 0, cairam: 0 },
    failures: { total: 1, unavailable: [{}], errors: [] },
    own: { total: 0, indisponivel: 0, erro: 0 },
  };

  assert.deepEqual(shouldNotifyReport({ ...base, config: config() }), {
    send: true,
    reason: "indisponiveis",
  });

  const quietConfig = { ...config(), notifyOnUnavailable: false };
  assert.deepEqual(shouldNotifyReport({ ...base, config: quietConfig }), {
    send: false,
    reason: "sem_alteracoes_relevantes",
  });

  assert.deepEqual(
    shouldNotifyReport({
      comparison: { total: 1, abaixo: 0, acima: 0, igual: 1 },
      changes: { total: 0 },
      failures: { total: 0, unavailable: [], errors: [] },
      own: { total: 0, indisponivel: 0, erro: 0 },
      config: config(),
    }),
    { send: false, reason: "sem_alteracoes_relevantes" },
  );
});

test("renderReportHtml escapes content and includes all report sections", () => {
  const data = buildReportData({
    referenceDate: "2026-11-22",
    generatedAt: new Date("2026-11-22T21:00:00.000Z"),
    competitors: ["COFEMA", "CONSTRUJA", "MAREST", "MEGALESTE"],
    ...fixtures(),
    config: config(),
  });
  data.comparison.rows[0].produto = "<script>alert(1)</script>";

  const html = renderReportHtml(data);

  assert.match(html, /Relatório diário de preços/);
  assert.match(html, /Resumo executivo/);
  assert.match(html, /Comparação por concorrente/);
  assert.match(html, /Comparação por família/);
  assert.match(html, /Maiores diferenças de preço/);
  assert.match(html, /Mudanças desde a última coleta/);
  assert.match(html, /Produtos indisponíveis/);
  assert.match(html, /Erros de coleta/);
  assert.match(html, /Preço próprio ConstruJota/);
  assert.match(html, /Histórico recente/);
  assert.match(html, /Cimento CP II 50kg/);
  assert.doesNotMatch(html, /NaN/);
  assert.doesNotMatch(html, /javascript:alert/);
  assert.doesNotMatch(html, /<script>alert/);
  assert.match(html, /&lt;script&gt;alert/);
});

test("formatReferenceDate avoids timezone shifting date-only values", () => {
  assert.equal(formatReferenceDate("2026-11-22"), "22/11/2026");
  assert.equal(formatReferenceDate("2026-01-01"), "01/01/2026");
});

test("buildDayWindow uses local midnight in Sao Paulo", () => {
  const { start, end } = buildDayWindow({
    referenceDate: "2026-11-22",
    timeZone: "America/Sao_Paulo",
  });

  assert.equal(start.toISOString(), "2026-11-22T03:00:00.000Z");
  assert.equal(end.toISOString(), "2026-11-23T03:00:00.000Z");
});
