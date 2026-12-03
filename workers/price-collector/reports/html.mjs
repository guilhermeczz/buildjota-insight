import {
  escapeHtml,
  formatBRL,
  formatDate,
  formatDateTime,
  formatPct,
  formatSignedBRL,
  safeUrl,
} from "./format.mjs";

const COLORS = {
  navy: "#17324d",
  navySoft: "#e8eef5",
  green: "#15803d",
  greenSoft: "#e7f5ec",
  red: "#b91c1c",
  redSoft: "#fdecec",
  amber: "#b45309",
  amberSoft: "#fff6e5",
  gray: "#6b7280",
  graySoft: "#f3f4f6",
  border: "#d9dee5",
  text: "#1f2937",
  muted: "#5b6675",
};

const CHART_COLORS = ["#1d4ed8", "#15803d", "#b91c1c", "#b45309", "#6d28d9"];

function card(label, value, sub, tone = "") {
  return `
    <div class="kpi ${tone}">
      <div class="kpi-label">${escapeHtml(label)}</div>
      <div class="kpi-value">${escapeHtml(String(value))}</div>
      <div class="kpi-sub">${escapeHtml(sub)}</div>
    </div>
  `;
}

function statusBadge(classification) {
  const labels = { abaixo: "Abaixo", acima: "Acima", igual: "Igual" };
  return `<span class="badge badge-${classification}">${labels[classification] ?? "-"}</span>`;
}

function emptyRow(columns, message) {
  return `<tr><td colspan="${columns}" class="empty">${escapeHtml(message)}</td></tr>`;
}

function differenceTable(rows) {
  if (rows.length === 0) return emptyRow(10, "Nenhuma diferença de preço encontrada.");

  return rows
    .map((row) => {
      const url = safeUrl(row.url_produto);
      return `
        <tr class="row-${row.classificacao}">
          <td class="product">${escapeHtml(row.produto)}</td>
          <td class="mono">${escapeHtml(row.sku_interno)}</td>
          <td>${escapeHtml(row.concorrente)}</td>
          <td class="mono">${escapeHtml(row.sku_concorrente)}</td>
          <td class="num">${formatBRL(row.preco_construjota)}</td>
          <td class="num">${formatBRL(row.preco_concorrente)}</td>
          <td class="num">${formatSignedBRL(row.diferenca_valor)}</td>
          <td class="num">${formatPct(row.diferenca_percentual, { signed: true })}</td>
          <td>${statusBadge(row.classificacao)}</td>
          <td>${url ? `<a href="${url}">Abrir</a>` : "-"}</td>
        </tr>
      `;
    })
    .join("");
}

function competitorTable(rows) {
  if (rows.length === 0) return emptyRow(8, "Nenhum concorrente com comparação válida.");

  return rows
    .map(
      (row) => `
        <tr>
          <td class="product">${escapeHtml(row.nome)}</td>
          <td class="num">${row.total}</td>
          <td class="num green">${row.abaixo}</td>
          <td class="num red">${row.acima}</td>
          <td class="num">${row.igual}</td>
          <td class="num">${row.mediaPercentual == null ? "-" : formatPct(row.mediaPercentual, { signed: true })}</td>
        </tr>
      `,
    )
    .join("");
}

function familyTable(rows) {
  if (rows.length === 0) return emptyRow(7, "Nenhuma família com comparação válida.");

  return rows
    .slice(0, 12)
    .map(
      (row) => `
        <tr>
          <td class="product">${escapeHtml(row.nome)}</td>
          <td class="num">${row.total}</td>
          <td class="num green">${row.abaixo}</td>
          <td class="num red">${row.acima}</td>
          <td class="num">${row.igual}</td>
          <td class="num">${row.mediaPercentual == null ? "-" : formatPct(row.mediaPercentual, { signed: true })}</td>
        </tr>
      `,
    )
    .join("");
}

function changesTable(rows) {
  if (rows.length === 0)
    return emptyRow(9, "Nenhuma mudança de preço relevante desde a última coleta.");

  return rows
    .map(
      (row) => `
        <tr class="${row.tendencia === "subiu" ? "row-acima" : "row-abaixo"}">
          <td class="product">${escapeHtml(row.produto)}</td>
          <td>${escapeHtml(row.concorrente)}</td>
          <td class="num">${formatBRL(row.preco_concorrente_anterior)}</td>
          <td class="num">${formatBRL(row.preco_concorrente)}</td>
          <td class="num">${formatSignedBRL(row.variacao_valor)}</td>
          <td class="num">${formatPct(row.variacao_percentual, { signed: true })}</td>
          <td class="date">${formatDateTime(row.coletado_em_anterior)}</td>
          <td class="date">${formatDateTime(row.coletado_em)}</td>
          <td><span class="badge badge-${row.tendencia === "subiu" ? "acima" : "abaixo"}">${row.tendencia === "subiu" ? "Subiu" : "Caiu"}</span></td>
        </tr>
      `,
    )
    .join("");
}

function unavailableTable(rows) {
  if (rows.length === 0) return emptyRow(7, "Nenhum produto indisponível.");

  return rows
    .map(
      (row) => `
        <tr>
          <td class="product">${escapeHtml(row.produto)}</td>
          <td class="mono">${escapeHtml(row.sku_interno)}</td>
          <td>${escapeHtml(row.concorrente)}</td>
          <td class="mono">${escapeHtml(row.sku_concorrente)}</td>
          <td class="num">${row.ultimo_preco == null ? "-" : formatBRL(row.ultimo_preco)}</td>
          <td class="date">${row.ultima_atualizacao ? formatDateTime(row.ultima_atualizacao) : "-"}</td>
          <td>${escapeHtml(row.mensagem_erro ?? "Sem mensagem")}</td>
        </tr>
      `,
    )
    .join("");
}

function errorsTable(rows) {
  if (rows.length === 0) return emptyRow(4, "Nenhum erro de leitura.");

  return rows
    .map(
      (row) => `
        <tr>
          <td class="product">${escapeHtml(row.produto)}</td>
          <td>${escapeHtml(row.concorrente)}</td>
          <td>${escapeHtml(row.mensagem_erro ?? "Sem mensagem")}</td>
          <td class="date">${formatDateTime(row.coletado_em)}</td>
        </tr>
      `,
    )
    .join("");
}

function ownIssuesTable(rows) {
  if (rows.length === 0) return "";
  return `
    <table class="data-table">
      <thead>
        <tr>
          <th>Produto</th>
          <th>SKU</th>
          <th>Status</th>
          <th>Preço lido</th>
          <th>Último confirmado</th>
          <th>Data</th>
          <th>Mensagem</th>
        </tr>
      </thead>
      <tbody>
        ${rows
          .map(
            (row) => `
              <tr>
                <td class="product">${escapeHtml(row.produto)}</td>
                <td class="mono">${escapeHtml(row.sku_interno ?? row.sku_site)}</td>
                <td>${escapeHtml(row.status)}</td>
                <td class="num">${row.preco == null ? "-" : formatBRL(row.preco)}</td>
                <td class="num">${row.ultimo_preco == null ? "-" : formatBRL(row.ultimo_preco)}</td>
                <td class="date">${formatDateTime(row.coletado_em)}</td>
                <td>${escapeHtml(row.mensagem ?? "Sem mensagem")}</td>
              </tr>
            `,
          )
          .join("")}
      </tbody>
    </table>
  `;
}

function competitorChart(rows) {
  if (rows.length === 0) return "";
  const maxTotal = Math.max(...rows.map((row) => row.total), 1);

  return `
    <div class="chart-stack">
      <div class="legend">
        <span><i class="dot below"></i> Abaixo (CJ mais barata)</span>
        <span><i class="dot above"></i> Acima (CJ mais cara)</span>
        <span><i class="dot equal"></i> Igual</span>
      </div>
      ${rows
        .map(
          (row) => `
            <div class="bar-row">
              <div class="bar-label">${escapeHtml(row.nome)}</div>
              <div class="bar-track">
                <span class="bar-seg below" style="width:${(row.abaixo / maxTotal) * 100}%"></span>
                <span class="bar-seg above" style="width:${(row.acima / maxTotal) * 100}%"></span>
                <span class="bar-seg equal" style="width:${(row.igual / maxTotal) * 100}%"></span>
              </div>
              <div class="bar-value">${row.abaixo} / ${row.acima} / ${row.igual}</div>
            </div>
          `,
        )
        .join("")}
      <div class="chart-note">Abaixo / Acima / Igual por concorrente.</div>
    </div>
  `;
}

function differenceChart(rows) {
  if (rows.length === 0) return "";
  const maxAbs = Math.max(...rows.map((row) => Math.abs(row.diferenca_percentual)), 0.1);

  return `
    <div class="chart-stack">
      ${rows
        .map(
          (row) => `
            <div class="diff-row">
              <div class="diff-label" title="${escapeHtml(row.produto)}">${escapeHtml(row.produto)}</div>
              <div class="diff-track">
                <span class="diff-bar ${row.classificacao === "acima" ? "above" : "below"}" style="width:${(Math.abs(row.diferenca_percentual) / maxAbs) * 100}%"></span>
              </div>
              <div class="diff-value ${row.classificacao === "acima" ? "red" : "green"}">${formatPct(row.diferenca_percentual, { signed: true })}</div>
            </div>
          `,
        )
        .join("")}
      <div class="chart-note">Verde: ConstruJota mais barata. Vermelho: mais cara.</div>
    </div>
  `;
}

function historyChart(series) {
  if (!Array.isArray(series) || series.length === 0) return "";

  const allPoints = series.flatMap((item) => item.points);
  if (allPoints.length < 2) return "";

  const width = 720;
  const height = 250;
  const padding = { left: 54, right: 16, top: 14, bottom: 34 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const times = allPoints.map((point) => point.date.getTime());
  const values = allPoints.map((point) => point.value);
  const minTime = Math.min(...times);
  const maxTime = Math.max(...times);
  let minValue = Math.min(...values);
  let maxValue = Math.max(...values);
  const span = maxValue - minValue || Math.max(maxValue * 0.05, 1);
  minValue = Math.max(0, minValue - span * 0.1);
  maxValue = maxValue + span * 0.1;

  const x = (date) =>
    padding.left + ((date.getTime() - minTime) / (maxTime - minTime || 1)) * plotWidth;
  const y = (value) =>
    padding.top + (1 - (value - minValue) / (maxValue - minValue || 1)) * plotHeight;

  const gridLines = [0, 0.25, 0.5, 0.75, 1]
    .map((fraction) => {
      const value = minValue + (maxValue - minValue) * fraction;
      const yPos = y(value);
      return `
        <line x1="${padding.left}" y1="${yPos}" x2="${width - padding.right}" y2="${yPos}" stroke="#e5e7eb" stroke-width="1" />
        <text x="${padding.left - 6}" y="${yPos + 3}" text-anchor="end" class="axis">${formatBRL(value)}</text>
      `;
    })
    .join("");

  const paths = series
    .map((item, index) => {
      const color = CHART_COLORS[index % CHART_COLORS.length];
      const sorted = [...item.points].sort((a, b) => a.date - b.date);
      const points = sorted
        .map((point) => `${x(point.date).toFixed(1)},${y(point.value).toFixed(1)}`)
        .join(" ");
      const dots = sorted
        .map(
          (point) =>
            `<circle cx="${x(point.date).toFixed(1)}" cy="${y(point.value).toFixed(1)}" r="2.2" fill="${color}" />`,
        )
        .join("");
      return `
        <polyline points="${points}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" />
        ${dots}
      `;
    })
    .join("");

  const startLabel = formatDate(new Date(minTime));
  const midLabel = formatDate(new Date((minTime + maxTime) / 2));
  const endLabel = formatDate(new Date(maxTime));

  return `
    <div class="chart-card">
      <svg viewBox="0 0 ${width} ${height}" class="line-chart" role="img" aria-label="Histórico de preços">
        ${gridLines}
        ${paths}
        <text x="${padding.left}" y="${height - 8}" text-anchor="start" class="axis">${startLabel}</text>
        <text x="${width / 2}" y="${height - 8}" text-anchor="middle" class="axis">${midLabel}</text>
        <text x="${width - padding.right}" y="${height - 8}" text-anchor="end" class="axis">${endLabel}</text>
      </svg>
      <div class="legend legend-wrap">
        ${series
          .map(
            (item, index) =>
              `<span><i class="dot" style="background:${CHART_COLORS[index % CHART_COLORS.length]}"></i> ${escapeHtml(item.label)}</span>`,
          )
          .join("")}
      </div>
    </div>
  `;
}

function ownSection(own) {
  if (own.total === 0) return "";

  return `
    <section class="section">
      <h2>Preço próprio ConstruJota (Mercos)</h2>
      <div class="kpi-grid kpi-grid-4">
        ${card("Tentativas", own.total, "Leituras do preço próprio")}
        ${card("Sucessos", own.sucesso, "Preços confirmados", "positive")}
        ${card("Indisponíveis", own.indisponivel, "Último preço preservado", "warning")}
        ${card("Erros", own.erro, "Falhas da leitura própria", "negative")}
      </div>
      ${own.indisponiveis.length + own.erros.length > 0 ? ownIssuesTable([...own.indisponiveis, ...own.erros].slice(0, 15)) : ""}
    </section>
  `;
}

export function renderReportHtml(data) {
  const {
    dateLabel,
    generatedAt,
    competitors,
    comparison,
    changes,
    failures,
    own,
    historySeries,
    insights,
    config,
  } = data;

  const changesTop = changes.topMovers.slice(0, 10);
  const topDifferences = comparison.topDifferences.slice(0, 10);
  const unavailable = failures.unavailable.slice(0, 15);
  const errors = failures.errors.slice(0, 15);

  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<title>Relatório diário de preços - ${escapeHtml(dateLabel)}</title>
<style>
  :root {
    --navy: ${COLORS.navy};
    --navy-soft: ${COLORS.navySoft};
    --green: ${COLORS.green};
    --green-soft: ${COLORS.greenSoft};
    --red: ${COLORS.red};
    --red-soft: ${COLORS.redSoft};
    --amber: ${COLORS.amber};
    --amber-soft: ${COLORS.amberSoft};
    --gray: ${COLORS.gray};
    --gray-soft: ${COLORS.graySoft};
    --border: ${COLORS.border};
    --text: ${COLORS.text};
    --muted: ${COLORS.muted};
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
    color: var(--text);
    font-size: 9.5pt;
    line-height: 1.35;
    background: #fff;
  }
  a { color: #1d4ed8; text-decoration: none; }
  .report-header {
    display: flex;
    justify-content: space-between;
    gap: 16px;
    border-bottom: 3px solid var(--navy);
    padding-bottom: 10px;
    margin-bottom: 14px;
  }
  .eyebrow { font-size: 8pt; letter-spacing: 1.5px; font-weight: 700; color: var(--navy); }
  h1 { font-size: 20pt; margin: 4px 0 2px; color: var(--navy); letter-spacing: -0.3px; }
  .subtitle { color: var(--muted); font-size: 9pt; }
  .doc-badge {
    align-self: flex-start;
    border: 1px solid var(--border);
    border-radius: 999px;
    padding: 4px 9px;
    color: var(--muted);
    font-size: 8pt;
    white-space: nowrap;
  }
  h2 {
    font-size: 13pt;
    color: var(--navy);
    margin: 0 0 8px;
    padding-bottom: 4px;
    border-bottom: 1px solid var(--border);
    break-after: avoid;
  }
  h3 { font-size: 10.5pt; margin: 12px 0 6px; color: var(--navy); break-after: avoid; }
  .section { margin-top: 16px; }
  .kpi-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
    margin: 8px 0 4px;
  }
  .kpi-grid-4 { grid-template-columns: repeat(4, 1fr); }
  .kpi {
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 8px 9px;
    background: #fff;
    break-inside: avoid;
  }
  .kpi.positive { background: var(--green-soft); border-color: #b9dfc6; }
  .kpi.negative { background: var(--red-soft); border-color: #f0c1c1; }
  .kpi.warning { background: var(--amber-soft); border-color: #efd39b; }
  .kpi-label { font-size: 7.5pt; text-transform: uppercase; letter-spacing: 0.5px; color: var(--muted); font-weight: 700; }
  .kpi-value { font-size: 17pt; font-weight: 800; line-height: 1.15; margin-top: 2px; }
  .kpi-sub { font-size: 7.5pt; color: var(--muted); margin-top: 1px; }
  .insights {
    background: var(--navy-soft);
    border-left: 4px solid var(--navy);
    border-radius: 6px;
    padding: 10px 12px;
    margin-top: 10px;
  }
  .insights ul { margin: 0; padding-left: 16px; }
  .insights li { margin: 3px 0; }
  .data-table {
    width: 100%;
    border-collapse: collapse;
    margin-top: 6px;
    font-size: 8.2pt;
  }
  .data-table th {
    background: var(--navy);
    color: #fff;
    text-align: left;
    padding: 5px 4px;
    font-weight: 700;
    font-size: 7.6pt;
    line-height: 1.2;
  }
  .data-table td {
    border-bottom: 1px solid #e5e7eb;
    padding: 4px;
    vertical-align: top;
  }
  .data-table tbody tr:nth-child(even) { background: #fafbfc; }
  .data-table tbody tr { break-inside: avoid; }
  .product { font-weight: 600; }
  .mono { font-family: "SFMono-Regular", Consolas, "Liberation Mono", monospace; font-size: 7.7pt; }
  .num { text-align: right; white-space: nowrap; }
  .date { white-space: nowrap; color: var(--muted); font-size: 7.6pt; }
  .green { color: var(--green); font-weight: 700; }
  .red { color: var(--red); font-weight: 700; }
  .row-above td:first-child { border-left: 3px solid var(--red); }
  .row-below td:first-child { border-left: 3px solid var(--green); }
  .badge {
    display: inline-block;
    border-radius: 999px;
    padding: 1px 6px;
    font-size: 7.2pt;
    font-weight: 700;
    white-space: nowrap;
  }
  .badge-abaixo { background: var(--green-soft); color: var(--green); }
  .badge-acima { background: var(--red-soft); color: var(--red); }
  .badge-igual { background: var(--gray-soft); color: var(--muted); }
  .empty { text-align: center; color: var(--muted); padding: 10px; }
  .chart-stack { margin-top: 8px; }
  .legend { display: flex; gap: 14px; flex-wrap: wrap; font-size: 7.8pt; color: var(--muted); margin: 4px 0 7px; }
  .legend-wrap { margin-top: 6px; }
  .dot { display: inline-block; width: 8px; height: 8px; border-radius: 999px; background: var(--gray); margin-right: 4px; }
  .dot.below { background: var(--green); }
  .dot.above { background: var(--red); }
  .dot.equal { background: var(--gray); }
  .bar-row { display: grid; grid-template-columns: 72px 1fr 64px; gap: 8px; align-items: center; margin: 4px 0; }
  .bar-label { font-size: 8pt; font-weight: 700; color: var(--navy); }
  .bar-track { display: flex; height: 12px; background: var(--gray-soft); border-radius: 999px; overflow: hidden; }
  .bar-seg { height: 100%; }
  .bar-seg.below { background: var(--green); }
  .bar-seg.above { background: var(--red); }
  .bar-seg.equal { background: #9ca3af; }
  .bar-value { font-size: 7.8pt; color: var(--muted); text-align: right; white-space: nowrap; }
  .diff-row { display: grid; grid-template-columns: 170px 1fr 52px; gap: 8px; align-items: center; margin: 4px 0; }
  .diff-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 8pt; }
  .diff-track { height: 10px; background: var(--gray-soft); border-radius: 999px; overflow: hidden; }
  .diff-bar { display: block; height: 100%; border-radius: 999px; }
  .diff-bar.below { background: var(--green); }
  .diff-bar.above { background: var(--red); }
  .diff-value { text-align: right; font-size: 8pt; font-weight: 700; }
  .chart-note { font-size: 7.4pt; color: var(--muted); margin-top: 4px; }
  .chart-card { border: 1px solid var(--border); border-radius: 8px; padding: 8px; margin-top: 8px; break-inside: avoid; }
  .line-chart { width: 100%; height: auto; display: block; }
  .axis { font-size: 7pt; fill: #6b7280; }
  .callout {
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 8px 10px;
    margin-top: 8px;
    color: var(--muted);
    font-size: 8pt;
    background: #fcfcfd;
  }
  .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .footer {
    margin-top: 16px;
    padding-top: 8px;
    border-top: 1px solid var(--border);
    color: var(--muted);
    font-size: 7.4pt;
    text-align: center;
  }
  @media print {
    .section, .kpi, .chart-card { break-inside: avoid; }
    .data-table { break-inside: auto; }
    h2, h3 { break-after: avoid; }
  }
</style>
</head>
<body>
  <header class="report-header">
    <div>
      <div class="eyebrow">RADAR CONSTRUJOTA</div>
      <h1>Relatório diário de preços</h1>
      <div class="subtitle">
        Leitura de <strong>${escapeHtml(dateLabel)}</strong> ·
        Gerado em ${escapeHtml(formatDateTime(generatedAt))} ·
        Concorrentes: ${escapeHtml(competitors.join(", "))}
      </div>
    </div>
    <div class="doc-badge">Documento interno</div>
  </header>

  <section class="section">
    <h2>Resumo executivo</h2>
    <div class="kpi-grid">
      ${card("Comparados", comparison.total, "Produtos com preço válido")}
      ${card("CJ abaixo", comparison.abaixo, "ConstruJota mais barata", "positive")}
      ${card("CJ acima", comparison.acima, "ConstruJota mais cara", "negative")}
      ${card("Empate", comparison.igual, "Diferença menor que R$ 0,01")}
      ${card("Diferença média", comparison.mediaPercentual == null ? "-" : formatPct(comparison.mediaPercentual, { signed: true }), "Percentual médio")}
      ${card("Indisponíveis", failures.unavailable.length, "Produto indisponível no concorrente", "warning")}
      ${card("Erros de coleta", failures.errors.length, "Falhas de leitura", "negative")}
      ${card("Mudanças", changes.total, "Alterações relevantes desde a última coleta")}
    </div>
    <div class="insights">
      <ul>
        ${insights.map((insight) => `<li>${escapeHtml(insight)}</li>`).join("")}
      </ul>
    </div>
  </section>

  <section class="section">
    <h2>Comparação por concorrente</h2>
    ${competitorChart(comparison.porConcorrente)}
    <table class="data-table">
      <thead>
        <tr>
          <th>Concorrente</th>
          <th class="num">Comparados</th>
          <th class="num">Abaixo</th>
          <th class="num">Acima</th>
          <th class="num">Igual</th>
          <th class="num">Dif. média</th>
        </tr>
      </thead>
      <tbody>${competitorTable(comparison.porConcorrente)}</tbody>
    </table>
  </section>

  <section class="section">
    <h2>Comparação por família</h2>
    <table class="data-table">
      <thead>
        <tr>
          <th>Família</th>
          <th class="num">Comparados</th>
          <th class="num">Abaixo</th>
          <th class="num">Acima</th>
          <th class="num">Igual</th>
          <th class="num">Dif. média</th>
        </tr>
      </thead>
      <tbody>${familyTable(comparison.porFamilia)}</tbody>
    </table>
  </section>

  <section class="section">
    <h2>Maiores diferenças de preço</h2>
    ${differenceChart(topDifferences)}
    <table class="data-table">
      <thead>
        <tr>
          <th>Produto</th>
          <th>SKU CJ</th>
          <th>Concorrente</th>
          <th>Cód. conc.</th>
          <th class="num">Preço CJ</th>
          <th class="num">Preço conc.</th>
          <th class="num">Dif. R$</th>
          <th class="num">Dif. %</th>
          <th>Status</th>
          <th>Link</th>
        </tr>
      </thead>
      <tbody>${differenceTable(topDifferences)}</tbody>
    </table>
    <div class="callout">Mostrando as ${topDifferences.length} maiores diferenças percentuais. A lista completa está disponível no sistema.</div>
  </section>

  <section class="section">
    <h2>Mudanças desde a última coleta</h2>
    <div class="kpi-grid kpi-grid-4">
      ${card("Com mudança", changes.total, "Acima do limite de relevância")}
      ${card("Subiram", changes.subiram, "Preço do concorrente aumentou", "negative")}
      ${card("Caíram", changes.cairam, "Preço do concorrente diminuiu", "positive")}
      ${card("Variação média", changes.mediaPercentual == null ? "-" : formatPct(changes.mediaPercentual, { signed: true }), "Percentual médio")}
    </div>
    <table class="data-table">
      <thead>
        <tr>
          <th>Produto</th>
          <th>Concorrente</th>
          <th class="num">Anterior</th>
          <th class="num">Atual</th>
          <th class="num">Variação</th>
          <th class="num">%</th>
          <th>Coleta anterior</th>
          <th>Coleta atual</th>
          <th>Tendência</th>
        </tr>
      </thead>
      <tbody>${changesTable(changesTop)}</tbody>
    </table>
  </section>

  ${
    historySeries && historySeries.length > 0
      ? `
    <section class="section">
      <h2>Histórico recente dos produtos que mais mudaram</h2>
      ${historyChart(historySeries)}
      <div class="callout">Últimos ${config.trackingDays} dias. Cada linha representa um produto/concorrente.</div>
    </section>
  `
      : ""
  }

  <section class="section">
    <h2>Produtos indisponíveis</h2>
    <table class="data-table">
      <thead>
        <tr>
          <th>Produto</th>
          <th>SKU CJ</th>
          <th>Concorrente</th>
          <th>Cód. conc.</th>
          <th class="num">Último preço</th>
          <th>Última atualização</th>
          <th>Mensagem</th>
        </tr>
      </thead>
      <tbody>${unavailableTable(unavailable)}</tbody>
    </table>
  </section>

  <section class="section">
    <h2>Erros de coleta</h2>
    <table class="data-table">
      <thead>
        <tr>
          <th>Produto</th>
          <th>Concorrente</th>
          <th>Mensagem</th>
          <th>Data</th>
        </tr>
      </thead>
      <tbody>${errorsTable(errors)}</tbody>
    </table>
  </section>

  ${ownSection(own)}

  <div class="footer">
    Documento interno · Valores em BRL · Fonte: leituras do robô de preços<br />
    Relatório gerado automaticamente pelo Radar ConstruJota.
  </div>
</body>
</html>`;
}
