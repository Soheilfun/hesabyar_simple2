import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import {
  dayExpense,
  dayIncome,
  lowStock,
  monthExpense,
  monthIncome,
  stockValue,
} from '../public/js/core.js';
import { buildXlsx, parseXlsx } from '../public/js/xlsx.js';
import { onRequest } from '../src/api.js';

function createD1Mock(sqlInit) {
  const sqlite = new DatabaseSync(':memory:');
  if (sqlInit) sqlite.exec(sqlInit);
  return {
    prepare(sql) {
      let params = [];
      const stmtObj = {
        bind(...args) { params = args; return stmtObj; },
        async all() { return { results: sqlite.prepare(sql).all(...params), meta: { changes: 0 } }; },
        async first() { return sqlite.prepare(sql).get(...params) || null; },
        async run() {
          const info = sqlite.prepare(sql).run(...params);
          return { success: true, meta: { changes: Number(info.changes || 0) } };
        },
      };
      return stmtObj;
    },
    async batch(statements) {
      const out = [];
      sqlite.exec('BEGIN');
      try {
        for (const s of statements) out.push(await s.run());
        sqlite.exec('COMMIT');
        return out;
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
    },
  };
}

const SCHEMA_SQL = fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');
const makeReq = (path, { method = 'GET', body, token, ip = '1.2.3.4' } = {}) =>
  new Request(`https://simple.test/api/${path}`, {
    method,
    headers: {
      'cf-connecting-ip': ip,
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

test('core personal expense, income, and stock calculations work accurately', () => {
  const state = {
    products: [
      { id: 'p1', name: 'ماگ', sell: 200000, stock: 5, min: 2 },
      { id: 'p2', name: 'دفتر', sell: 80000, stock: 1, min: 2 },
    ],
    txns: [
      { id: 't1', date: '2026-08-05', type: 'هزینه', cat: 'خوراک و سوپرمارکت', amount: 150000 },
      { id: 't2', date: '2026-08-05', type: 'درآمد', cat: 'فروش محصول', amount: 400000 },
      { id: 't3', date: '2026-08-06', type: 'هزینه', cat: 'قبوض و اینترنت', amount: 90000 },
    ],
  };

  assert.equal(monthExpense(state, '1405-05'), 240000);
  assert.equal(monthIncome(state, '1405-05'), 400000);
  assert.equal(dayExpense(state, '2026-08-05'), 150000);
  assert.equal(dayIncome(state, '2026-08-05'), 400000);
  assert.equal(stockValue(state), 1080000);
  assert.equal(lowStock(state).length, 1);
});

test('xlsx build & parse round-trip works', async () => {
  const rows = [
    ['نام محصول', 'قیمت فروش', 'موجودی'],
    ['ماگ سرامیکی', 250000, 8],
  ];
  const parsed = await parseXlsx(buildXlsx(rows, 'محصولات'));
  assert.deepEqual(parsed, [
    ['نام محصول', 'قیمت فروش', 'موجودی'],
    ['ماگ سرامیکی', '250000', '8'],
  ]);
});

test('API sync works end-to-end and shop routes are disabled', async () => {
  const DB = createD1Mock(SCHEMA_SQL);
  const env = { DB, APP_PASSWORD: 'pass', AUTH_SECRET: 'secret-key-for-simple-version-123456' };

  const loginRes = await onRequest({ request: makeReq('auth/login', { method: 'POST', body: { password: 'pass' } }), env });
  assert.equal(loginRes.status, 200);
  const { token } = await loginRes.json();

  const now = Date.now();
  const syncRes = await onRequest({
    request: makeReq('sync', {
      method: 'POST',
      token,
      body: {
        since: 0,
        ops: [
          { id: 'p1', type: 'product', data: { id: 'p1', name: 'ماگ', sell: 200000, stock: 3 }, updatedAt: now },
          { id: 't1', type: 'txn', data: { id: 't1', type: 'هزینه', cat: 'خوراک و سوپرمارکت', amount: 50000, date: '2026-08-05' }, updatedAt: now },
        ],
      },
    }),
    env,
  });
  assert.equal(syncRes.status, 200);
  const body = await syncRes.json();
  assert.equal(body.applied, 2);
  assert.equal(body.records.length, 2);

  // مسیرهای فروشگاه حذف شده‌اند
  const shopRes = await onRequest({ request: makeReq('shop/catalog', { token }), env });
  assert.equal(shopRes.status, 404);
});

test('API auto-initializes a completely empty D1 database without manual schema.sql', async () => {
  const DB = createD1Mock(''); // دیتابیس کاملاً خالی
  const env = { DB, APP_PASSWORD: 'pass', AUTH_SECRET: 'secret-key-for-simple-version-123456' };

  const loginRes = await onRequest({ request: makeReq('auth/login', { method: 'POST', body: { password: 'pass' } }), env });
  assert.equal(loginRes.status, 200);
  const { token } = await loginRes.json();

  const stateRes = await onRequest({ request: makeReq('state?since=0', { token }), env });
  assert.equal(stateRes.status, 200);
  const stateBody = await stateRes.json();
  assert.deepEqual(stateBody.records, []);
});
