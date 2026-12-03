import { formatBRL, formatPct } from "./format.mjs";

const EQUAL_TOLERANCE = 0.01;

function toNumber(value) {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toUpperCase();
}

export function isUnavailableMessage(message) {
  return /PRODUTO\s+INDISPONIVEL/i.test(normalizeText(message));
}

export function classifyPrice(construjota, competitor) {
  const cj = toNumber(construjota);
  const conc = toNumber(competitor);
  if (cj === null || conc === null || conc <= 0) {
    return { cj, competidor: conc, diferenca: null, percentual: null, classificacao: null };
  }

  const diferenca = Number((cj - conc).toFixed(3));
  const percentual = Number(((diferenca / conc) * 100).toFixed(2));
  const classificacao =
    Math.abs(diferenca) < EQUAL_TOLERANCE ? "igual" : diferenca < 0 ? "abaixo" : "acima";

  return { cj, competidor: conc, diferenca, percentual, classificacao };
}

export function compareByPriority(priority = []) {
  const order = new Map(priority.map((name, index) => [normalizeText(name), index]));

  return (a, b) => {
    const nameA = normalizeText(a?.concorrente ?? a?.nome ?? a);
    const nameB = normalizeText(b?.concorrente ?? b?.nome ?? b);
    const rankA = order.get(nameA) ?? Number.MAX_SAFE_INTEGER;
    const rankB = order.get(nameB) ?? Number.MAX_SAFE_INTEGER;
    if (rankA !== rankB) return rankA - rankB;
    return nameA.localeCompare(nameB, "pt-BR");
  };
}

function average(values) {
  const valid = values.filter((value) => Number.isFinite(value));
  if (valid.length === 0) return null;
  return valid.reduce((total, value) => total + value, 0) / valid.length;
}

function groupSummary(rows, key, priority) {
  const groups = new Map();

  for (const row of rows) {
    const name = String(row[key] ?? "Sem família");
    const current = groups.get(name) ?? {
      nome: name,
      total: 0,
      abaixo: 0,
      acima: 0,
      igual: 0,
      percentuais: [],
    };
    current.total += 1;
    current[row.classificacao] += 1;
    if (Number.isFinite(row.diferenca_percentual)) {
      current.percentuais.push(row.diferenca_percentual);
    }
    groups.set(name, current);
  }

  return [...groups.values()]
    .map((group) => ({
      nome: group.nome,
      total: group.total,
      abaixo: group.abaixo,
      acima: group.acima,
      igual: group.igual,
      mediaPercentual: average(group.percentuais),
    }))
    .sort((a, b) => {
      if (key === "concorrente") return compareByPriority(priority)(a, b);
      if (b.total !== a.total) return b.total - a.total;
      return a.nome.localeCompare(b.nome, "pt-BR");
    });
}

export function summarizeComparison(rows, options = {}) {
  const priority = options.priority ?? [];
  const topN = Math.max(1, Number(options.topN ?? 20));

  const normalized = [];
  for (const row of rows) {
    const classified = classifyPrice(row.preco_construjota, row.preco_concorrente);
    if (classified.classificacao === null) continue;
    normalized.push({
      ...row,
      preco_construjota: classified.cj,
      preco_concorrente: classified.competidor,
      diferenca_valor: classified.diferenca,
      diferenca_percentual: classified.percentual,
      classificacao: classified.classificacao,
    });
  }

  const abaixo = normalized.filter((row) => row.classificacao === "abaixo");
  const acima = normalized.filter((row) => row.classificacao === "acima");
  const igual = normalized.filter((row) => row.classificacao === "igual");
  const percentuais = normalized
    .map((row) => row.diferenca_percentual)
    .filter((value) => Number.isFinite(value));

  const topDifferences = [...normalized]
    .sort((a, b) => Math.abs(b.diferenca_percentual) - Math.abs(a.diferenca_percentual))
    .slice(0, topN);

  const biggestAdvantage = [...abaixo].sort(
    (a, b) => a.diferenca_percentual - b.diferenca_percentual,
  )[0];
  const biggestRisk = [...acima].sort((a, b) => b.diferenca_percentual - a.diferenca_percentual)[0];

  return {
    total: normalized.length,
    abaixo: abaixo.length,
    acima: acima.length,
    igual: igual.length,
    mediaPercentual: average(percentuais),
    rows: normalized,
    porConcorrente: groupSummary(normalized, "concorrente", priority),
    porFamilia: groupSummary(normalized, "familia", priority),
    topDifferences,
    biggestAdvantage: biggestAdvantage ?? null,
    biggestRisk: biggestRisk ?? null,
  };
}

export function summarizeChanges(rows, options = {}) {
  const priority = options.priority ?? [];
  const topN = Math.max(1, Number(options.topN ?? 20));
  const minAbsValue = Number(options.minAbsValue ?? 0.01);
  const minPct = Number(options.minPct ?? 0.5);

  const normalized = [];
  for (const row of rows) {
    const previous = toNumber(row.preco_concorrente_anterior);
    const current = toNumber(row.preco_concorrente);
    if (previous === null || previous <= 0 || current === null || current <= 0) continue;

    const variacaoValor = Number((current - previous).toFixed(3));
    const variacaoPercentual = Number(((variacaoValor / previous) * 100).toFixed(2));
    if (Math.abs(variacaoValor) < minAbsValue && Math.abs(variacaoPercentual) < minPct) {
      continue;
    }

    normalized.push({
      ...row,
      preco_concorrente_anterior: previous,
      preco_concorrente: current,
      variacao_valor: variacaoValor,
      variacao_percentual: variacaoPercentual,
      tendencia: variacaoValor > 0 ? "subiu" : "caiu",
    });
  }

  const subiram = normalized.filter((row) => row.tendencia === "subiu");
  const cairam = normalized.filter((row) => row.tendencia === "caiu");
  const topMovers = [...normalized]
    .sort((a, b) => Math.abs(b.variacao_percentual) - Math.abs(a.variacao_percentual))
    .slice(0, topN);

  return {
    total: normalized.length,
    subiram: subiram.length,
    cairam: cairam.length,
    mediaPercentual: average(normalized.map((row) => row.variacao_percentual)),
    rows: normalized
      .slice()
      .sort((a, b) => Math.abs(b.variacao_percentual) - Math.abs(a.variacao_percentual)),
    topMovers,
  };
}

export function summarizeFailures(rows, options = {}) {
  const priority = options.priority ?? [];
  const normalized = rows.map((row) => ({
    ...row,
    tipo: isUnavailableMessage(row.mensagem_erro) ? "indisponivel" : "erro",
  }));

  const sortRows = (items) =>
    items.sort((a, b) => {
      const priorityCompare = compareByPriority(priority)(a, b);
      if (priorityCompare !== 0) return priorityCompare;
      return new Date(b.coletado_em).getTime() - new Date(a.coletado_em).getTime();
    });

  const unavailable = sortRows(normalized.filter((row) => row.tipo === "indisponivel"));
  const errors = sortRows(normalized.filter((row) => row.tipo === "erro"));
  const byCompetitor = new Map();
  for (const row of normalized) {
    const name = String(row.concorrente ?? "Sem concorrente");
    const current = byCompetitor.get(name) ?? {
      nome: name,
      total: 0,
      indisponivel: 0,
      erro: 0,
    };
    current.total += 1;
    current[row.tipo] += 1;
    byCompetitor.set(name, current);
  }

  return {
    total: normalized.length,
    unavailable,
    errors,
    porConcorrente: [...byCompetitor.values()].sort(compareByPriority(priority)),
  };
}

export function summarizeOwn(rows) {
  const normalized = rows.map((row) => ({
    ...row,
    tipo:
      row.status === "sucesso"
        ? "sucesso"
        : String(row.status ?? "").startsWith("indisponivel")
          ? "indisponivel"
          : "erro",
  }));

  return {
    total: normalized.length,
    sucesso: normalized.filter((row) => row.tipo === "sucesso").length,
    indisponivel: normalized.filter((row) => row.tipo === "indisponivel").length,
    erro: normalized.filter((row) => row.tipo === "erro").length,
    rows: normalized,
    indisponiveis: normalized.filter((row) => row.tipo === "indisponivel"),
    erros: normalized.filter((row) => row.tipo === "erro"),
  };
}

function productLabel(row) {
  return row.produto ?? row.sku_interno ?? "Produto";
}

function plural(count, singular, pluralForm) {
  return count === 1 ? singular : pluralForm;
}

export function buildInsights({ comparison, changes, failures, own }) {
  const insights = [];

  if (comparison.total > 0) {
    const pctBelow = (comparison.abaixo / comparison.total) * 100;
    if (comparison.abaixo > 0) {
      insights.push(
        `ConstruJota está mais barata em ${comparison.abaixo} de ${comparison.total} comparações (${formatPct(
          pctBelow,
        )}).`,
      );
    }
    if (comparison.acima > 0) {
      insights.push(
        `ConstruJota está mais cara em ${comparison.acima} ${plural(
          comparison.acima,
          "comparação",
          "comparações",
        )}. Priorize a revisão desses preços.`,
      );
    }
    if (comparison.biggestAdvantage) {
      insights.push(
        `Maior vantagem: ${productLabel(comparison.biggestAdvantage)} (${comparison.biggestAdvantage.concorrente}) está ${formatPct(
          Math.abs(comparison.biggestAdvantage.diferenca_percentual),
        )} abaixo do concorrente.`,
      );
    }
    if (comparison.biggestRisk) {
      insights.push(
        `Maior risco: ${productLabel(comparison.biggestRisk)} (${comparison.biggestRisk.concorrente}) está ${formatPct(
          Math.abs(comparison.biggestRisk.diferenca_percentual),
        )} acima do concorrente.`,
      );
    }
  } else {
    insights.push("Nenhuma comparação de preço válida foi encontrada neste dia.");
  }

  if (failures.unavailable.length > 0) {
    insights.push(
      `${failures.unavailable.length} ${plural(
        failures.unavailable.length,
        "produto indisponível",
        "produtos indisponíveis",
      )} no concorrente; confira cadastro, estoque e link.`,
    );
  }
  if (failures.errors.length > 0) {
    insights.push(
      `${failures.errors.length} ${plural(
        failures.errors.length,
        "erro de leitura",
        "erros de leitura",
      )}. Se persistirem, contate o desenvolvedor.`,
    );
  }
  if (changes.total > 0) {
    insights.push(
      `${changes.total} ${plural(
        changes.total,
        "mudança de preço relevante",
        "mudanças de preço relevantes",
      )}: ${changes.subiram} ${plural(changes.subiram, "alta", "altas")} e ${changes.cairam} ${plural(
        changes.cairam,
        "queda",
        "quedas",
      )}.`,
    );
  }
  if (own.total > 0 && (own.indisponivel > 0 || own.erro > 0)) {
    insights.push(
      `Preço próprio ConstruJota: ${own.indisponivel} ${plural(
        own.indisponivel,
        "indisponível",
        "indisponíveis",
      )} e ${own.erro} ${plural(own.erro, "erro", "erros")} na leitura.`,
    );
  }
  if (insights.length === 0) {
    insights.push("Nenhuma mudança ou ocorrência relevante encontrada.");
  }

  return insights.slice(0, 6);
}

export function buildCaption({ dateLabel, comparison, changes, failures }) {
  return [
    `Resumo diário de preços - ${dateLabel}`,
    `${comparison.total} comparados`,
    `${comparison.abaixo} abaixo`,
    `${comparison.acima} acima`,
    `${changes.total} mudanças`,
    `${failures.unavailable.length} indisponíveis`,
    `${failures.errors.length} erros`,
  ].join(" | ");
}

export { formatBRL, formatPct };
