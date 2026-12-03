import { query } from "../../../server/db.mjs";

export async function getReportState({ referenceDate, tipo = "diario" }) {
  const { rows } = await query(
    `
      select id, data_referencia, tipo, execucao_id, caminho_arquivo, enviado_em, erro
      from relatorios_enviados
      where data_referencia = $1
        and tipo = $2
      limit 1
    `,
    [referenceDate, tipo],
  );

  return rows[0] ?? null;
}

export async function markReportSent({
  referenceDate,
  tipo = "diario",
  execucaoId = null,
  filePath = "",
}) {
  const { rows } = await query(
    `
      insert into relatorios_enviados
        (data_referencia, tipo, execucao_id, caminho_arquivo, enviado_em, erro)
      values ($1, $2, $3, $4, now(), null)
      on conflict (data_referencia, tipo) do update set
        execucao_id = excluded.execucao_id,
        caminho_arquivo = excluded.caminho_arquivo,
        enviado_em = now(),
        erro = null
      returning id, enviado_em
    `,
    [referenceDate, tipo, execucaoId, filePath],
  );

  return rows[0];
}

export async function markReportFailed({
  referenceDate,
  tipo = "diario",
  execucaoId = null,
  filePath = "",
  error,
}) {
  const message = String(error?.message ?? error ?? "Erro desconhecido").slice(0, 2000);
  const { rows } = await query(
    `
      insert into relatorios_enviados
        (data_referencia, tipo, execucao_id, caminho_arquivo, enviado_em, erro)
      values ($1, $2, $3, $4, null, $5)
      on conflict (data_referencia, tipo) do update set
        execucao_id = excluded.execucao_id,
        caminho_arquivo = excluded.caminho_arquivo,
        enviado_em = null,
        erro = excluded.erro
      returning id
    `,
    [referenceDate, tipo, execucaoId, filePath, message],
  );

  return rows[0];
}

export async function listRecentReportStates({ limit = 30 } = {}) {
  const { rows } = await query(
    `
      select id, data_referencia, tipo, execucao_id, caminho_arquivo, enviado_em, erro
      from relatorios_enviados
      order by data_referencia desc
      limit $1
    `,
    [Math.max(1, Number(limit) || 30)],
  );
  return rows;
}
