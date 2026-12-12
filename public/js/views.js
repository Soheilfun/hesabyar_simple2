/**
 * views.js — صفحات نسخه ساده و شخصی حساب‌یار:
 * داشبورد، ثبت هزینه‌ها و درآمدها، و تنظیمات.
 */

import {
  EXPENSE_CATS, INCOME_CATS, PAY_METHODS,
  currentMonthKey, dayExpense, dayIncome, esc, faNum,
  isoToJalali, jalaliLong, lastMonthKeys, money, moneyShort,
  monthDays, monthExpense, monthIncome, monthKeyLabel, monthTxns,
  normText, num, todayIso,
} from './core.js';
import {
  $, card, chip, confirmDialog, dateField, download,
  empty, icon, number as numberField, openDrawer, rowActions, select, stat,
  table, text, textarea, toast,
} from './ui.js';
import { api, store as dataStore } from './data.js';

const csvCell = (v) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/* ================================ داشبورد ================================ */

export const dashboard = {
  title: 'داشبورد',
  subtitle: () => `امروز ${jalaliLong(todayIso())}`,
  actions: () => `
    <button type="button" class="btn" data-new-txn="درآمد">ثبت درآمد</button>
    <button type="button" class="btn btn-primary" data-new-txn="هزینه">ثبت هزینه</button>`,

  render(ctx) {
    const { state } = ctx;
    const key = currentMonthKey();
    const today = todayIso();
    const allDays = monthDays(key);
    const passed = allDays.filter((d) => d.iso <= today);
    const chartDays = passed.length ? passed : allDays;

    const inc = monthIncome(state, key);
    const exp = monthExpense(state, key);
    const net = inc - exp;
    const todayExp = dayExpense(state, today);

    const maxBar = Math.max(1, ...chartDays.flatMap((d) => [dayIncome(state, d.iso), dayExpense(state, d.iso)]));
    const chart = `<div class="chart" role="img" aria-label="نمودار روزانه درآمد و هزینه ماه جاری">
      ${chartDays.map((d) => {
        const di = dayIncome(state, d.iso);
        const de = dayExpense(state, d.iso);
        return `<div class="col">
          <div class="pair">
            <span class="b income" style="height:${(di / maxBar) * 100}%" title="${faNum(d.day)} — درآمد ${money(di)}"></span>
            <span class="b expense" style="height:${(de / maxBar) * 100}%" title="${faNum(d.day)} — هزینه ${money(de)}"></span>
          </div>
          <span class="cl">${d.day === 1 || d.day % 5 === 0 || d.iso === today ? faNum(d.day) : ''}</span>
        </div>`;
      }).join('')}
    </div>
    <div class="cluster" style="margin-top:var(--sp-3)">
      ${chip('درآمد', 'green')}${chip('هزینه', 'orange')}
      <span class="small muted">امروز: درآمد ${money(dayIncome(state, today))} — هزینه ${money(todayExp)}</span>
    </div>`;

    const byCat = new Map();
    monthTxns(state, key).filter((t) => t.type === 'هزینه').forEach((t) => {
      byCat.set(t.cat || 'متفرقه', (byCat.get(t.cat || 'متفرقه') || 0) + num(t.amount));
    });
    const catList = [...byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
    const maxCat = Math.max(1, ...catList.map((c) => c[1]));
    const catMeters = catList.length ? `<div class="meters">${catList.map(([cat, amount]) => `
      <div class="meter">
        <span class="name">${esc(cat)}</span>
        <span class="track"><span class="fill" data-tone="orange" style="width:${(amount / maxCat) * 100}%"></span></span>
        <span class="nums small">${money(amount)}</span>
      </div>`).join('')}</div>` : empty('هنوز هزینه‌ای در این ماه ثبت نشده', 'با دکمه «ثبت هزینه» اولین مورد را وارد کنید.', icon('swap', 28));

    const recent = (state.txns || []).slice()
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || num(b.updatedAt) - num(a.updatedAt))
      .slice(0, 6)
      .map((t) => ({
        date: isoToJalali(t.date),
        type: chip(t.type, t.type === 'درآمد' ? 'green' : 'red'),
        cat: esc(t.cat || '—'),
        note: esc(t.note || '—'),
        amount: `<b class="nums">${money(t.amount)}</b>`,
      }));

    return `
      <div class="grid cols-4" style="margin-bottom:var(--sp-4)">
        ${stat({ label: `هزینه ${monthKeyLabel(key)}`, value: moneyShort(exp), unit: 'تومان', tone: 'red', icon: icon('down') })}
        ${stat({ label: `درآمد ${monthKeyLabel(key)}`, value: moneyShort(inc), unit: 'تومان', tone: 'green', icon: icon('up') })}
        ${stat({ label: 'مانده ماه جاری', value: moneyShort(net), unit: 'تومان', tone: net >= 0 ? 'blue' : 'orange', icon: icon('wallet') })}
        ${stat({ label: 'هزینه امروز', value: moneyShort(todayExp), unit: 'تومان', tone: 'orange', hint: `درآمد امروز: ${money(dayIncome(state, today))}`, icon: icon('clock') })}
      </div>
      <div class="grid cols-sidebar">
        ${card({ title: `درآمد و هزینه ${monthKeyLabel(key)} (روزانه)`, body: chart })}
        ${card({ title: `بیشترین هزینه‌های ${monthKeyLabel(key)}`, body: catMeters })}
      </div>
      <div style="margin-top:var(--sp-4)">
        ${card({
          title: 'آخرین ثبت‌ها',
          actions: '<button type="button" class="btn btn-sm" data-go="expenses">همه هزینه‌ها و درآمدها</button>',
          tight: true,
          body: table([
            { key: 'date', label: 'تاریخ' },
            { key: 'type', label: 'نوع' },
            { key: 'cat', label: 'دسته' },
            { key: 'note', label: 'توضیح' },
            { key: 'amount', label: 'مبلغ', num: true },
          ], recent, { emptyState: empty('هنوز موردی ثبت نشده', 'اولین هزینه یا درآمد خود را ثبت کنید.', icon('swap', 28), '<button type="button" class="btn btn-primary btn-sm" data-new-txn="هزینه">ثبت هزینه</button>') }),
        })}
      </div>`;
  },

  mount(root, ctx) {
    root.addEventListener('click', (e) => {
      const add = e.target.closest('[data-new-txn]');
      if (add) txnForm(ctx, null, { type: add.dataset.newTxn });
    });
  },
};

/* ========================== ثبت هزینه‌ها و درآمدها ========================== */

export function txnForm(ctx, txn, preset = {}) {
  const t = txn || {
    date: todayIso(),
    type: preset.type || 'هزینه',
    cat: preset.type === 'درآمد' ? INCOME_CATS[0] : EXPENSE_CATS[0],
    amount: '',
    method: PAY_METHODS[0],
    note: '',
  };
  const catsFor = (type) => (type === 'درآمد' ? INCOME_CATS : EXPENSE_CATS);

  openDrawer({
    title: txn ? 'ویرایش ثبت' : (t.type === 'درآمد' ? 'ثبت درآمد' : 'ثبت هزینه'),
    body: `<div class="form-grid">
      ${select('type', 'نوع', ['هزینه', 'درآمد'], t.type)}
      ${dateField('date', 'تاریخ', t.date)}
      ${select('cat', 'دسته‌بندی', catsFor(t.type), t.cat)}
      ${numberField('amount', 'مبلغ (تومان)', t.amount)}
      ${select('method', 'روش پرداخت', PAY_METHODS, t.method)}
      ${textarea('note', 'توضیح (اختیاری)', t.note || '', { placeholder: 'مثلاً خرید میوه، بنزین، قبض اینترنت…' })}
    </div>`,
    onMount(form) {
      const typeEl = $('[name=type]', form);
      const catEl = $('[name=cat]', form);
      typeEl.addEventListener('change', () => {
        const opts = catsFor(typeEl.value);
        catEl.innerHTML = opts.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
      });
    },
    onSubmit(values) {
      if (num(values.amount) <= 0) { toast('مبلغ را وارد کنید.', 'red'); return false; }
      ctx.store.put('txn', {
        id: t.id,
        date: values.date || todayIso(),
        type: values.type,
        cat: values.cat,
        amount: num(values.amount),
        method: values.method,
        note: values.note,
      });
      toast('ثبت شد', 'green');
      ctx.refresh();
      return true;
    },
  });
}

export const expenses = {
  title: 'هزینه‌ها و درآمدها',
  subtitle: () => 'دفتر سادهٔ دخل و خرج شخصی',
  actions: () => `
    <button type="button" class="btn" data-csv>خروجی CSV</button>
    <button type="button" class="btn" data-new="درآمد">ثبت درآمد</button>
    <button type="button" class="btn btn-primary" data-new="هزینه">ثبت هزینه</button>`,

  render(ctx) {
    const { state, query } = ctx;
    const key = ctx.params.month || currentMonthKey();
    const kind = ctx.params.kind || 'همه';
    const months = lastMonthKeys(12);

    const list = monthTxns(state, key)
      .filter((t) => kind === 'همه' || t.type === kind)
      .filter((t) => !query || normText(`${t.cat || ''} ${t.note || ''} ${t.method || ''}`).includes(normText(query)))
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || num(b.updatedAt) - num(a.updatedAt));

    const rows = list.map((t) => ({
      _id: t.id,
      date: isoToJalali(t.date),
      type: chip(t.type, t.type === 'درآمد' ? 'green' : 'red'),
      cat: esc(t.cat || '—'),
      method: esc(t.method || '—'),
      note: esc(t.note || '—'),
      amount: `<b class="nums">${money(t.amount)}</b>`,
      actions: rowActions([
        { icon: icon('edit'), title: 'ویرایش', attrs: `data-edit="${t.id}"` },
        { icon: icon('trash'), title: 'حذف', attrs: `data-del="${t.id}"`, danger: true },
      ]),
    }));

    const inc = monthIncome(state, key);
    const exp = monthExpense(state, key);

    return `
      <div class="grid cols-3" style="margin-bottom:var(--sp-4)">
        ${stat({ label: `هزینه ${monthKeyLabel(key)}`, value: moneyShort(exp), unit: 'تومان', tone: 'red' })}
        ${stat({ label: `درآمد ${monthKeyLabel(key)}`, value: moneyShort(inc), unit: 'تومان', tone: 'green' })}
        ${stat({ label: 'مانده ماه', value: moneyShort(inc - exp), unit: 'تومان', tone: inc - exp >= 0 ? 'blue' : 'orange' })}
      </div>
      <div class="cluster" style="margin-bottom:var(--sp-4)">
        <div class="select-wrap" style="min-width:180px">
          <select id="month-pick" aria-label="انتخاب ماه">${months.map((m) => `<option value="${m}"${m === key ? ' selected' : ''}>${esc(monthKeyLabel(m))}</option>`).join('')}</select>
        </div>
        ${['همه', 'هزینه', 'درآمد'].map((k) =>
          `<button type="button" class="chip" data-kind="${esc(k)}"${k === kind ? ' data-tone="blue"' : ''}>${esc(k)}</button>`).join('')}
      </div>
      ${card({
        tight: true,
        body: table([
          { key: 'date', label: 'تاریخ' },
          { key: 'type', label: 'نوع' },
          { key: 'cat', label: 'دسته' },
          { key: 'method', label: 'روش' },
          { key: 'note', label: 'توضیح' },
          { key: 'amount', label: 'مبلغ', num: true },
          { key: 'actions', label: '' },
        ], rows, { emptyState: empty('در این ماه موردی ثبت نشده', 'با دکمه «ثبت هزینه» یا «ثبت درآمد» شروع کنید.', icon('swap', 28)) }),
      })}`;
  },

  mount(root, ctx) {
    root.addEventListener('change', (e) => {
      if (e.target.id === 'month-pick') ctx.setParams({ month: e.target.value });
    });
    root.addEventListener('click', async (e) => {
      const k = e.target.closest('[data-kind]');
      if (k) return ctx.setParams({ kind: k.dataset.kind });
      const add = e.target.closest('[data-new]');
      if (add) return txnForm(ctx, null, { type: add.dataset.new });
      const edit = e.target.closest('[data-edit]');
      if (edit) return txnForm(ctx, ctx.state.txns.find((t) => t.id === edit.dataset.edit));
      if (e.target.closest('[data-csv]')) {
        const key = ctx.params.month || currentMonthKey();
        const lines = ['تاریخ,نوع,دسته,روش,توضیح,مبلغ'];
        monthTxns(ctx.state, key).forEach((t) => {
          lines.push([isoToJalali(t.date), t.type, t.cat, t.method, t.note, num(t.amount)].map(csvCell).join(','));
        });
        download(`hesabyar-expenses-${key}.csv`, lines.join('\n'), 'text/csv;charset=utf-8');
        toast('خروجی CSV دانلود شد', 'green');
        return undefined;
      }
      const del = e.target.closest('[data-del]');
      if (del && await confirmDialog({ title: 'حذف این مورد؟', message: 'این ثبت از همه دستگاه‌ها حذف می‌شود.' })) {
        ctx.store.remove('txn', del.dataset.del);
        toast('حذف شد');
      }
      return undefined;
    });
  },
};

/* =============================== تنظیمات =============================== */

export const settings = {
  title: 'تنظیمات',
  subtitle: () => 'مشخصات حساب شخصی و پشتیبان‌گیری',

  render(ctx) {
    const s = ctx.state.settings;
    return `
      <div class="grid cols-sidebar">
        <div class="stack">
          ${card({
            title: 'مشخصات حساب شخصی',
            body: `<form id="settings-form"><div class="form-grid">
              ${text('shop', 'عنوان برنامه', s.shop)}
              ${text('owner', 'نام شما', s.owner)}
            </div>
            <div class="cluster" style="margin-top:var(--sp-4)">
              <button type="button" class="btn btn-primary" id="save-settings">ذخیره تنظیمات</button>
            </div></form>`,
          })}
          ${card({
            title: 'پشتیبان‌گیری و داده‌ها',
            body: `<p class="small muted">داده‌ها روی سرور ذخیره می‌شوند؛ می‌توانید نسخه پشتیبان بگیرید یا فایل قبلی را بازیابی کنید.</p>
              <input type="file" id="restore-file" accept=".json,application/json" class="is-hidden" />
              <div class="cluster">
                <button type="button" class="btn" id="backup">دانلود پشتیبان کامل</button>
                <button type="button" class="btn" id="restore">بازیابی از پشتیبان</button>
                <button type="button" class="btn" id="force-sync">همگام‌سازی کامل</button>
                <button type="button" class="btn btn-danger" id="wipe">پاک کردن همه داده‌ها</button>
              </div>`,
          })}
        </div>
        ${card({
          title: 'درباره حساب‌یار ساده',
          body: `<ul class="small muted" style="padding-inline-start:18px;line-height:2">
            <li>نسخهٔ سبک و شخصی برای ثبت هزینه‌ها و درآمدهای روزانه.</li>
            <li>گزارش ماهانه، نمودار روزانه و تفکیک دسته‌های هزینه.</li>
            <li>تمام داده‌ها آفلاین هم ثبت می‌شوند و با وصل شدن اینترنت خودکار همگام می‌شوند.</li>
          </ul>
          <div class="cluster" style="margin-top:var(--sp-3)"><span class="chip">حساب‌یار ساده ۱.۰</span></div>`,
        })}
      </div>`;
  },

  mount(root, ctx) {
    root.addEventListener('click', async (e) => {
      if (e.target.closest('#save-settings')) {
        const form = $('#settings-form', root);
        const values = {};
        form.querySelectorAll('input, select, textarea').forEach((el) => {
          if (!el.name) return;
          values[el.name] = el.type === 'checkbox' ? el.checked : el.value.trim();
        });
        ctx.store.put('settings', { ...ctx.state.settings, ...values });
        toast('تنظیمات ذخیره شد', 'green');
        ctx.refresh();
      }
      if (e.target.closest('#backup')) {
        try {
          const data = await api.exportAll();
          download(`hesabyar-simple-backup-${isoToJalali(todayIso()).replace(/\//g, '-')}.json`, JSON.stringify(data, null, 2));
          toast('پشتیبان دانلود شد', 'green');
        } catch {
          download(`hesabyar-simple-local-${isoToJalali(todayIso()).replace(/\//g, '-')}.json`, JSON.stringify(ctx.state, null, 2));
          toast('نسخه محلی دانلود شد');
        }
      }
      if (e.target.closest('#restore')) $('#restore-file', root)?.click();
      if (e.target.closest('#force-sync')) {
        const ok = await dataStore.bootstrap();
        toast(ok ? 'همگام‌سازی کامل انجام شد' : 'اتصال اینترنت برقرار نیست', ok ? 'green' : 'red');
      }
      if (e.target.closest('#wipe') && await confirmDialog({
        title: 'پاک کردن همه داده‌ها؟',
        message: 'تمام هزینه‌ها و درآمدها روی سرور حذف می‌شوند.',
        confirmLabel: 'بله، پاک کن',
      })) {
        await api.reset();
        dataStore.clearLocal();
        await dataStore.bootstrap();
        toast('داده‌ها پاک شد');
      }
    });

    $('#restore-file', root)?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      e.target.value = '';
      if (!await confirmDialog({ title: 'بازیابی پشتیبان؟', message: 'رکوردهای فایل پشتیبان روی داده‌های فعلی ادغام می‌شوند.', confirmLabel: 'بازیابی کن', danger: false })) return;
      try {
        const count = dataStore.restoreBackup(await file.text());
        toast(`${faNum(count)} رکورد بازیابی شد`, 'green');
        ctx.refresh();
      } catch (err) {
        toast(err?.message || 'فایل پشتیبان معتبر نیست.', 'red');
      }
    });
  },
};
