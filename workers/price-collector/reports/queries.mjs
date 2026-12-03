import { query } from "../../../server/db.mjs";
import { allowedConcorrenteNames } from "../config.mjs";

function number(value) {
  return value == null ? null : Number(value);
}

function allowedFilterSql(parameterIndex) {
  return `
    exists (
      select 1
      from unnest($${parameterIndex}::text[]) as allowed(nome)
      where upper(trim(c.nome)) = allowed.nome
         or upper(trim(c.nome)) like allowed.nome || ' %'
    )
  `;
}

function priorityOrderSql() {
  return `
    case
      when upper(trim(c.nome)) like 'COFEMA%' then 1
      when upper(trim(c.nome)) like 'CONSTRUJA%' then 2
      when upper(trim(c.nome)) like 'MAREST%' then 3
      when upper(trim(c.nome)) like 'MEGALESTE%' then 4
      else 5
    end
  `;
}

export async function fetchDailyPanorama({ start, end }) {
  const { rows } = await query(
    `
      with ultima as (
        select distinct on (h.mapeamento_id)
          h.mapeamento_id,
          h.status,
          h.preco_construjota,
          h.preco_concorrente,
          h.diferenca_valor,
          h.diferenca_percentual,
          h.coletado_em
        from historico_precos h
        where h.coletado_em >= $1
          and h.coletado_em < $2
        order by h.mapeamento_id, h.coletado_em desc, h.id desc
      )
      select
        u.mapeamento_id,
        p.nome as produto,
        p.sku_interno,
        p.unidade,
        f.nome as familia,
        c.nome as concorrente,
        m.sku_concorrente,
        m.url_produto,
        u.preco_construjota,
        u.preco_concorrente,
        u.diferenca_valor,
        u.diferenca_percentual,
        u.coletado_em
      from ultima u
      join mapeamentos_sku m on m.id = u.mapeamento_id
      join produtos p on p.id = m.produto_id
      left join familias f on f.id = p.familia_id
      join concorrentes c on c.id = m.concorrente_id
      where u.status = 'sucesso'
        and u.preco_concorrente is not null
        and u.preco_concorrente > 0
        and p.ativo = true
        and m.ativo = true
        and c.ativo = true
        and ${allowedFilterSql(3)}
      order by
        ${priorityOrderSql()},
        abs(u.diferenca_percentual) desc nulls last
    `,
    [start, end, allowedConcorrenteNames],
  );

  return rows.map((row) => ({
    ...row,
    preco_construjota: number(row.preco_construjota),
    preco_concorrente: number(row.preco_concorrente),
    diferenca_valor: number(row.diferenca_valor),
    diferenca_percentual: number(row.diferenca_percentual),
    familia: row.familia ?? "Sem família",
  }));
}

export async function fetchDailyChanges({ start, end }) {
  const { rows } = await query(
    `
      with do_dia as (
        select distinct on (h.mapeamento_id)
          h.mapeamento_id,
          h.status,
          h.preco_construjota,
          h.preco_concorrente,
          h.coletado_em
        from historico_precos h
        where h.coletado_em >= $1
          and h.coletado_em < $2
        order by h.mapeamento_id, h.coletado_em desc, h.id desc
      ),
      anterior as (
        select distinct on (h.mapeamento_id)
          h.mapeamento_id,
          h.preco_construjota as preco_construjota_anterior,
          h.preco_concorrente as preco_concorrente_anterior,
          h.coletado_em as coletado_em_anterior
        from historico_precos h
        join do_dia d on d.mapeamento_id = h.mapeamento_id
        where h.coletado_em < d.coletado_em
          and h.status = 'sucesso'
          and h.preco_concorrente is not null
          and h.preco_concorrente > 0
        order by h.mapeamento_id, h.coletado_em desc, h.id desc
      )
      select
        d.mapeamento_id,
        p.nome as produto,
        p.sku_interno,
        p.unidade,
        f.nome as familia,
        c.nome as concorrente,
        m.sku_concorrente,
        m.url_produto,
        d.preco_construjota,
        d.preco_concorrente,
        d.coletado_em,
        a.preco_construjota_anterior,
        a.preco_concorrente_anterior,
        a.coletado_em_anterior
      from do_dia d
      join anterior a on a.mapeamento_id = d.mapeamento_id
      join mapeamentos_sku m on m.id = d.mapeamento_id
      join produtos p on p.id = m.produto_id
      left join familias f on f.id = p.familia_id
      join concorrentes c on c.id = m.concorrente_id
      where d.status = 'sucesso'
        and d.preco_concorrente is not null
        and d.preco_concorrente > 0
        and p.ativo = true
        and m.ativo = true
        and c.ativo = true
        and ${allowedFilterSql(3)}
        and (
          abs(d.preco_concorrente - a.preco_concorrente_anterior) >= 0.01
          or abs(
            (d.preco_concorrente - a.preco_concorrente_anterior)
            / a.preco_concorrente_anterior * 100
          ) >= 0.5
        )
      order by
        ${priorityOrderSql()},
        abs(d.preco_concorrente - a.preco_concorrente_anterior) desc
    `,
    [start, end, allowedConcorrenteNames],
  );

  return rows.map((row) => ({
    ...row,
    preco_construjota: number(row.preco_construjota),
    preco_concorrente: number(row.preco_concorrente),
    preco_construjota_anterior: number(row.preco_construjota_anterior),
    preco_concorrente_anterior: number(row.preco_concorrente_anterior),
    familia: row.familia ?? "Sem família",
  }));
}

export async function fetchDailyFailures({ start, end }) {
  const { rows } = await query(
    `
      with ultima as (
        select distinct on (h.mapeamento_id)
          h.mapeamento_id,
          h.status,
          h.mensagem_erro,
          h.coletado_em
        from historico_precos h
        where h.coletado_em >= $1
          and h.coletado_em < $2
        order by h.mapeamento_id, h.coletado_em desc, h.id desc
      )
      select
        u.mapeamento_id,
        u.status,
        u.mensagem_erro,
        u.coletado_em,
        p.nome as produto,
        p.sku_interno,
        p.unidade,
        f.nome as familia,
        c.nome as concorrente,
        m.sku_concorrente,
        m.url_produto,
        m.ultimo_preco,
        m.ultima_atualizacao
      from ultima u
      join mapeamentos_sku m on m.id = u.mapeamento_id
      join produtos p on p.id = m.produto_id
      left join familias f on f.id = p.familia_id
      join concorrentes c on c.id = m.concorrente_id
      where u.status <> 'sucesso'
        and p.ativo = true
        and m.ativo = true
        and c.ativo = true
        and ${allowedFilterSql(3)}
      order by
        ${priorityOrderSql()},
        u.coletado_em desc
    `,
    [start, end, allowedConcorrenteNames],
  );

  return rows.map((row) => ({
    ...row,
    ultimo_preco: number(row.ultimo_preco),
    familia: row.familia ?? "Sem família",
  }));
}

export async function fetchDailyOwnPrices({ start, end }) {
  const { rows } = await query(
    `
      with ultima as (
        select distinct on (h.mapeamento_id)
          h.mapeamento_id,
          h.preco,
          h.status,
          h.mensagem,
          h.coletado_em
        from historico_precos_construjota_mercos h
        where h.coletado_em >= $1
          and h.coletado_em < $2
        order by h.mapeamento_id, h.coletado_em desc, h.id desc
      )
      select
        u.mapeamento_id,
        u.preco,
        u.status,
        u.mensagem,
        u.coletado_em,
        m.sku_site,
        m.url_produto,
        m.ultimo_preco,
        m.ultimo_sucesso_em,
        p.nome as produto,
        p.sku_interno,
        p.unidade,
        f.nome as familia
      from ultima u
      join mapeamentos_construjota_mercos m on m.id = u.mapeamento_id
      join produtos p on p.id = m.produto_id
      left join familias f on f.id = p.familia_id
      where p.ativo = true
        and m.ativo = true
      order by
        case
          when u.status = 'sucesso' then 1
          when u.status like 'indisponivel%' then 2
          else 3
        end,
        p.nome asc
    `,
    [start, end],
  );

  return rows.map((row) => ({
    ...row,
    preco: number(row.preco),
    ultimo_preco: number(row.ultimo_preco),
    familia: row.familia ?? "Sem família",
  }));
}

export async function fetchHistoryForMappings({ mappingIds, start, end }) {
  if (!Array.isArray(mappingIds) || mappingIds.length === 0) return [];

  const { rows } = await query(
    `
      select
        h.mapeamento_id,
        h.preco_construjota,
        h.preco_concorrente,
        h.coletado_em
      from historico_precos h
      where h.mapeamento_id = any($1::uuid[])
        and h.coletado_em >= $2
        and h.coletado_em < $3
        and h.status = 'sucesso'
        and h.preco_concorrente is not null
        and h.preco_concorrente > 0
      order by h.mapeamento_id, h.coletado_em asc
    `,
    [mappingIds, start, end],
  );

  return rows.map((row) => ({
    ...row,
    preco_construjota: number(row.preco_construjota),
    preco_concorrente: number(row.preco_concorrente),
  }));
}
