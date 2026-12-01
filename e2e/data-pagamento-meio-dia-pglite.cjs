// Prova o trigger da migration 2026-12-01-data-pagamento-meio-dia.sql em PGlite.
//   node e2e/data-pagamento-meio-dia-pglite.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { PGlite } = require('@electric-sql/pglite')

const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', '2026-12-01-data-pagamento-meio-dia.sql'), 'utf8')

// Tabela mínima com as duas colunas que importam (a real tem muitas outras).
const criar = `
create table lancamentos (
  id text primary key,
  valor numeric,
  data_competencia timestamptz,
  data_vencimento timestamptz,
  data_pagamento timestamptz,
  status text
);
create table caixas (id text primary key);
create table movimentos_caixa (id text primary key, valor numeric);
`

async function comBanco(fn) {
  const db = new PGlite()
  await db.exec(criar)
  // Produção (Supabase) roda em UTC: é o que faz '2026-11-30'::date virar 00:00Z.
  // Sem fixar o fuso aqui, o PGlite local (-03) esconde o defeito que o trigger corrige.
  await db.exec("set timezone = 'UTC'")
  await db.exec(sql)
  try { await fn(db) } finally { await db.close() }
}

test('data PURA (meia-noite UTC) vira meio-dia de São Paulo do MESMO dia', async () => {
  await comBanco(async (db) => {
    // O jeito que quebrava: ::date numa coluna timestamptz = 00:00 UTC.
    await db.exec(`insert into lancamentos (id, valor, status, data_pagamento)
                   values ('a', 51, 'pago', '2026-11-30'::date)`)
    const [linha] = (await db.query(`select data_pagamento,
        (data_pagamento at time zone 'America/Sao_Paulo')::date::text as dia_sp
      from lancamentos where id = 'a'`)).rows
    assert.equal(linha.dia_sp, '2026-11-30', 'antes da trava o dia em SP era 29/11')
  })
})

test('data puras DIFERENTES também acertam o dia (não é caso único)', async () => {
  await comBanco(async (db) => {
    for (const [id, dia] of [['b', '2026-11-06'], ['c', '2026-12-01'], ['d', '2026-09-30']]) {
      await db.exec(`insert into lancamentos (id, valor, status, data_pagamento) values ('${id}', 1, 'pago', '${dia}'::date)`)
      const [l] = (await db.query(`select (data_pagamento at time zone 'America/Sao_Paulo')::date::text as dia from lancamentos where id = '${id}'`)).rows
      assert.equal(l.dia, dia)
    }
  })
})

test('instante de verdade NÃO é tocado', async () => {
  await comBanco(async (db) => {
    await db.exec(`insert into lancamentos (id, valor, status, data_pagamento)
                   values ('e', 10, 'pago', '2026-11-30 14:10:11+00')`)
    const [l] = (await db.query(`select (data_pagamento at time zone 'UTC')::text as t from lancamentos where id = 'e'`)).rows
    assert.equal(l.t, '2026-11-30 14:10:11')
  })
})

test('update de data_pagamento também passa pela trava', async () => {
  await comBanco(async (db) => {
    await db.exec(`insert into lancamentos (id, valor, status, data_pagamento)
                   values ('f', 7, 'pendente', '2026-11-30 09:00:00+00')`)
    await db.exec(`update lancamentos set data_pagamento = '2026-11-30'::date where id = 'f'`)
    const [l] = (await db.query(`select (data_pagamento at time zone 'UTC')::date::text as dia,
        (data_pagamento at time zone 'America/Sao_Paulo')::time::text as hora from lancamentos where id = 'f'`)).rows
    // meio-dia de São Paulo do dia 30 = 15:00 UTC no mesmo dia
    assert.equal(l.dia, '2026-11-30')
    assert.equal(l.hora, '12:00:00')
  })
})

test('data_vencimento e data_competencia continuam aceitando dia puro', async () => {
  await comBanco(async (db) => {
    await db.exec(`insert into lancamentos (id, valor, status, data_pagamento, data_vencimento, data_competencia)
                   values ('g', 3, 'pago', '2026-11-30'::date, '2026-11-02'::date, '2026-11-02'::date)`)
    const [l] = (await db.query(`select (data_vencimento at time zone 'UTC')::text as v from lancamentos where id = 'g'`)).rows
    // não são tocadas: dia continua dia (o formatDate do app trata meia-noite UTC como DIA)
    assert.equal(l.v, '2026-11-02 00:00:00')
  })
})
