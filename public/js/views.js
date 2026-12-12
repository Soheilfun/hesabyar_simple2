/**
 * views.js — تمام صفحات نسخه ساده و شخصی حساب‌یار:
 * داشبورد، ثبت هزینه‌ها و درآمدها، محصولات، صفحه اکسل ورود گروهی، سفارش‌های فروشگاه و تنظیمات.
 */

import {
  EXPENSE_CATS, INCOME_CATS, PAY_METHODS, UNITS,
  currentMonthKey, dayExpense, dayIncome, enDigits, esc, faNum,
  isoToJalali, jalaliLong, lastMonthKeys, lowStock, money, moneyShort,
  monthDays, monthExpense, monthIncome, monthKey, monthKeyLabel, monthTxns,
  normText, num, roundTo, stockValue, todayIso, toman,
} from './core.js';
import {
  $, $$, banner, card, checkbox, chip, confirmDialog, dateField, download,
  empty, icon, number as numberField, openDrawer, rowActions, select, stat,
  table, tabs, text, textarea, toast,
} from './ui.js';
import { api, store as dataStore } from './data.js';
import { buildXlsx, parseXlsx } from './xlsx.js';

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
    const low = lowStock(state);

    const alerts = low.length
      ? banner(`<b>${faNum(low.length)} محصول</b> به حداقل موجودی رسیده است.`, 'orange', icon('alert'),
        '<button type="button" class="btn btn-sm" data-go="products">دیدن محصولات</button>')
      : '';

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
      <span class="small muted">امروز: درآمد ${money(dayIncome(state, today))} — هزینه ${money(dayExpense(state, today))}</span>
    </div>`;

    // ترکیب هزینه‌های ماه جاری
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
      ${alerts ? `<div style="margin-bottom:var(--sp-4)">${alerts}</div>` : ''}
      <div class="grid cols-4" style="margin-bottom:var(--sp-4)">
        ${stat({ label: `هزینه ${monthKeyLabel(key)}`, value: moneyShort(exp), unit: 'تومان', tone: 'red', icon: icon('down') })}
        ${stat({ label: `درآمد ${monthKeyLabel(key)}`, value: moneyShort(inc), unit: 'تومان', tone: 'green', icon: icon('up') })}
        ${stat({ label: 'مانده ماه جاری', value: moneyShort(net), unit: 'تومان', tone: net >= 0 ? 'blue' : 'orange', icon: icon('wallet') })}
        ${stat({ label: 'ارزش محصولات', value: moneyShort(stockValue(state)), unit: 'تومان', tone: 'orange', hint: `${faNum((state.products || []).length)} محصول`, icon: icon('box') })}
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
      ${textarea('note', 'توضیح (اختیاری)', t.note || '', { placeholder: 'مثلاً خرید میوه، بنزین، فروش محصول…' })}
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

/* ================================ محصولات ================================ */

export const buyFromSell = (sell, margin) => roundTo(num(sell) * (1 - num(margin) / 100));

export function nextSku(list) {
  const nums = (list || [])
    .map((p) => Number(String(p.sku || '').replace(/[^0-9]/g, '')))
    .filter((n) => Number.isFinite(n) && n > 0);
  return `K-${(nums.length ? Math.max(...nums) : 1000) + 1}`;
}

function productForm(ctx, product) {
  const { state, store } = ctx;
  const p = product || { name: '', sku: '', unit: UNITS[0], loc: '', buy: '', sell: '', stock: 0, min: 1 };

  openDrawer({
    title: product ? 'ویرایش محصول' : 'محصول جدید',
    body: `<div class="form-grid">
      ${text('name', 'نام محصول', p.name, { span: true })}
      ${select('unit', 'واحد', UNITS, p.unit)}
      ${numberField('sell', 'قیمت فروش (تومان)', p.sell)}
      ${numberField('buy', 'قیمت خرید (اختیاری)', p.buy, { hint: `خالی بماند: ${faNum(state.settings.autoMargin)}٪ کمتر از فروش` })}
      ${numberField('stock', 'موجودی', p.stock)}
      ${numberField('min', 'حداقل موجودی (هشدار)', p.min)}
      ${text('loc', 'محل نگهداری (اختیاری)', p.loc)}
    </div>`,
    onMount(form) {
      const buyEl = $('[name=buy]', form);
      const sellEl = $('[name=sell]', form);
      sellEl.addEventListener('input', () => {
        if (!num(buyEl.value)) buyEl.placeholder = String(buyFromSell(sellEl.value, state.settings.autoMargin));
      });
    },
    onSubmit(values) {
      if (!values.name) { toast('نام محصول الزامی است.', 'red'); return false; }
      const sell = num(values.sell);
      const buy = num(values.buy) || buyFromSell(sell, state.settings.autoMargin);
      const sku = p.sku || nextSku(state.products);
      store.put('product', {
        ...(product || {}),
        id: p.id,
        name: values.name,
        unit: values.unit || UNITS[0],
        loc: values.loc || '',
        sku,
        buy,
        sell,
        stock: num(values.stock),
        min: num(values.min),
      });
      toast('محصول ذخیره شد', 'green');
      ctx.refresh();
      return true;
    },
  });
}

function quickSaleForm(ctx, product) {
  if (!product) return;
  openDrawer({
    title: `فروش سریع: ${product.name}`,
    submitLabel: 'ثبت فروش',
    body: `<div class="form-grid">
      ${numberField('qty', `تعداد (${product.unit || 'عدد'})`, 1, { hint: `موجودی فعلی: ${faNum(num(product.stock))}` })}
      ${numberField('price', 'قیمت واحد (تومان)', num(product.sell))}
      ${select('method', 'روش دریافت', PAY_METHODS, PAY_METHODS[0])}
      ${dateField('date', 'تاریخ', todayIso())}
      ${text('note', 'توضیح (اختیاری)', '', { span: true })}
    </div>
    <div class="totals" id="qs-total" style="margin-top:var(--sp-3)"></div>`,
    onMount(form) {
      const calc = () => {
        const qty = num($('[name=qty]', form).value);
        const price = num($('[name=price]', form).value);
        $('#qs-total', form).innerHTML = `
          <div class="line"><span>موجودی پس از فروش</span><b class="nums">${faNum(Math.max(0, num(product.stock) - qty))} ${esc(product.unit || '')}</b></div>
          <div class="line grand"><span>مبلغ کل</span><b class="nums">${toman(qty * price)}</b></div>`;
      };
      form.addEventListener('input', calc);
      calc();
    },
    onSubmit(values) {
      const qty = num(values.qty);
      const price = num(values.price);
      if (qty <= 0) { toast('تعداد معتبر وارد کنید.', 'red'); return false; }
      ctx.store.batch(() => {
        ctx.store.put('product', { ...product, stock: Math.max(0, num(product.stock) - qty) });
        ctx.store.put('txn', {
          date: values.date || todayIso(),
          type: 'درآمد',
          cat: INCOME_CATS[0],
          amount: qty * price,
          method: values.method || PAY_METHODS[0],
          note: `فروش ${product.name} × ${faNum(qty)}${values.note ? ` — ${values.note}` : ''}`,
        });
      });
      toast('فروش ثبت و موجودی کم شد', 'green');
      ctx.refresh();
      return true;
    },
  });
}

function priceBumpForm(ctx) {
  openDrawer({
    title: 'تغییر درصدی قیمت محصولات',
    submitLabel: 'اعمال تغییر',
    body: `<p class="small muted">درصد دلخواه را روی قیمت فروش همهٔ محصولات اعمال کنید (عدد منفی برای کاهش).</p>
      <div class="form-grid">
        ${numberField('percent', 'درصد تغییر', 10)}
        ${select('round', 'گرد کردن به', [{ v: '1', t: 'بدون گرد کردن' }, { v: '1000', t: 'هزار تومان' }, { v: '5000', t: '۵ هزار تومان' }], '1000')}
      </div>
      ${checkbox('alsoBuy', 'قیمت خرید هم تغییر کند', false)}`,
    onSubmit(values) {
      const percent = num(values.percent);
      if (!percent) { toast('درصد را وارد کنید.', 'red'); return false; }
      const step = num(values.round) || 1;
      const targets = ctx.state.products || [];
      ctx.store.batch(() => {
        targets.forEach((p) => ctx.store.put('product', {
          ...p,
          sell: roundTo(num(p.sell) * (1 + percent / 100), step),
          buy: values.alsoBuy ? roundTo(num(p.buy) * (1 + percent / 100), step) : num(p.buy),
        }));
      });
      toast(`قیمت ${faNum(targets.length)} محصول به‌روز شد`, 'green');
      ctx.refresh();
      return true;
    },
  });
}

export const products = {
  title: 'محصولات',
  subtitle: () => 'مدیریت محصولات، قیمت و موجودی',
  actions: () => `
    <button type="button" class="btn" data-go="bulk">ورود گروهی (اکسل)</button>
    <button type="button" class="btn" data-bump>تغییر گروهی قیمت</button>
    <button type="button" class="btn btn-primary" data-new>محصول جدید</button>`,

  render(ctx) {
    const { state, query } = ctx;
    const view = ctx.params.f || 'all';
    const isOut = (p) => num(p.stock) <= 0;
    const isLow = (p) => num(p.stock) <= num(p.min);

    const list = (state.products || [])
      .filter((p) => !query || normText(`${p.name || ''} ${p.sku || ''} ${p.loc || ''}`).includes(normText(query)))
      .filter((p) => (view === 'out' ? isOut(p) : view === 'low' ? isLow(p) : true))
      .sort((a, b) => String(a.name).localeCompare(String(b.name), 'fa'));

    const rows = list.map((p) => {
      const out = isOut(p);
      const low = !out && isLow(p);
      return {
        _id: p.id,
        name: `<b>${esc(p.name)}</b>${p.sku ? `<div class="tiny muted">${esc(p.sku)}</div>` : ''}`,
        sell: `<b class="nums">${money(p.sell)}</b>`,
        buy: money(p.buy),
        stock: `${faNum(num(p.stock))} ${esc(p.unit || '')} ${out ? chip('تمام شده', 'red') : low ? chip('کم', 'orange') : ''}`,
        actions: rowActions([
          { icon: icon('coins'), title: 'فروش سریع', attrs: `data-sell="${p.id}"` },
          { icon: icon('edit'), title: 'ویرایش', attrs: `data-edit="${p.id}"` },
          { icon: icon('trash'), title: 'حذف', attrs: `data-del="${p.id}"`, danger: true },
        ]),
      };
    });

    const outList = (state.products || []).filter(isOut);
    return `
      <div class="grid cols-4" style="margin-bottom:var(--sp-4)">
        ${stat({ label: 'تعداد محصول', value: faNum((state.products || []).length) })}
        ${stat({ label: 'ارزش فروش موجودی', value: moneyShort(stockValue(state)), unit: 'تومان', tone: 'blue' })}
        ${stat({ label: 'کم‌موجودی', value: faNum(lowStock(state).length), tone: lowStock(state).length ? 'orange' : '' })}
        ${stat({ label: 'تمام شده', value: faNum(outList.length), tone: outList.length ? 'red' : '' })}
      </div>
      ${tabs([
        { key: 'all', label: `همه (${faNum((state.products || []).length)})` },
        { key: 'low', label: `کم‌موجودی (${faNum(lowStock(state).length)})` },
        { key: 'out', label: `تمام شده (${faNum(outList.length)})` },
      ], view, 'data-f')}
      ${card({
        tight: true,
        body: table([
          { key: 'name', label: 'محصول' },
          { key: 'sell', label: 'قیمت فروش', num: true },
          { key: 'buy', label: 'قیمت خرید', num: true },
          { key: 'stock', label: 'موجودی', num: true },
          { key: 'actions', label: '' },
        ], rows, { emptyState: empty('محصولی ثبت نشده', 'می‌توانید تکی یا در صفحه اکسل داخل سایت محصول اضافه کنید.', icon('box', 28), '<button type="button" class="btn btn-primary btn-sm" data-new>محصول جدید</button> <button type="button" class="btn btn-sm" data-go="bulk">صفحه اکسل</button>') }),
      })}`;
  },

  mount(root, ctx) {
    root.addEventListener('click', async (e) => {
      if (e.target.closest('[data-new]')) return productForm(ctx);
      if (e.target.closest('[data-bump]')) return priceBumpForm(ctx);
      const tab = e.target.closest('[data-f]');
      if (tab) return ctx.setParams({ f: tab.dataset.f });
      const sell = e.target.closest('[data-sell]');
      if (sell) return quickSaleForm(ctx, ctx.state.products.find((p) => p.id === sell.dataset.sell));
      const edit = e.target.closest('[data-edit]');
      if (edit) return productForm(ctx, ctx.state.products.find((p) => p.id === edit.dataset.edit));
      const del = e.target.closest('[data-del]');
      if (del && await confirmDialog({ title: 'حذف محصول؟', message: 'این محصول از لیست حذف می‌شود.' })) {
        ctx.store.remove('product', del.dataset.del);
        toast('حذف شد');
      }
      return undefined;
    });
  },
};

/* ========================== صفحه اکسل ورود گروهی ========================== */

export const BULK_FIELDS = [
  { key: 'name', label: 'نام محصول', required: true, numeric: false, placeholder: 'مثلاً ماگ سرامیکی' },
  { key: 'sell', label: 'قیمت فروش', required: false, numeric: true, placeholder: 'تومان' },
  { key: 'buy', label: 'قیمت خرید', required: false, numeric: true, placeholder: 'خالی = خودکار' },
  { key: 'stock', label: 'موجودی', required: false, numeric: true, placeholder: '۰' },
  { key: 'min', label: 'حداقل موجودی', required: false, numeric: true, placeholder: '۱' },
  { key: 'unit', label: 'واحد', required: false, numeric: false, isUnit: true, placeholder: 'عدد' },
  { key: 'loc', label: 'محل نگهداری', required: false, numeric: false, placeholder: 'قفسه / کشو' },
];

const BULK_COLS_KEY = 'hesabyar.simple.bulk.cols.v1';
const BULK_SPACE_KEY = 'hesabyar.simple.bulk.space.v1';
const DEFAULT_BULK_COLS = ['name', 'sell', 'buy', 'stock'];
const INITIAL_SHEET_ROWS = 15;

const readBulkCols = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(BULK_COLS_KEY) || 'null');
    if (Array.isArray(saved) && saved.length) {
      const allowed = new Set(BULK_FIELDS.map((f) => f.key));
      const ordered = saved.filter((k, i) => allowed.has(k) && saved.indexOf(k) === i);
      if (!ordered.includes('name')) ordered.unshift('name');
      return ordered.length ? ordered : [...DEFAULT_BULK_COLS];
    }
  } catch { /* بی‌اهمیت */ }
  return [...DEFAULT_BULK_COLS];
};
const writeBulkCols = (cols) => { try { localStorage.setItem(BULK_COLS_KEY, JSON.stringify(cols)); } catch { /* بی‌اهمیت */ } };
const readSpaceMode = () => { try { return localStorage.getItem(BULK_SPACE_KEY) === 'always' ? 'always' : 'smart'; } catch { return 'smart'; } };
const writeSpaceMode = (mode) => { try { localStorage.setItem(BULK_SPACE_KEY, mode); } catch { /* بی‌اهمیت */ } };

function splitRow(line) {
  const cells = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i += 1; } else quoted = false;
      } else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',' || ch === '\t' || ch === ';' || ch === '\u060c' || ch === '\u061b') { cells.push(cur); cur = ''; }
    else cur += ch;
  }
  cells.push(cur);
  return cells.map((c) => c.trim());
}

const FIELD_HEADER_ALIASES = {
  name: ['نامکالا', 'ناممحصول', 'نام', 'کالا', 'محصول', 'شرح', 'عنوان', 'name', 'product', 'item', 'title'],
  sell: ['قیمتفروش', 'فروش', 'قیمت', 'مبلغ', 'sell', 'price'],
  buy: ['قیمتخرید', 'خرید', 'بها', 'buy', 'cost'],
  stock: ['موجودی', 'تعداد', 'انبار', 'stock', 'qty', 'count'],
  min: ['حداقل', 'حداقلموجودی', 'min'],
  unit: ['واحد', 'unit'],
  loc: ['محل', 'محلنگهداری', 'قفسه', 'loc', 'location'],
};

const cellText = (v) => (String(v ?? '').trim() === '' ? undefined : String(v).trim());
const cellNum = (v) => (String(v ?? '').trim() === '' ? undefined : num(v));

function matchHeaderField(cell) {
  const clean = normText(cell).replace(/[\s_\-()]/g, '');
  if (!clean) return '';
  for (const [key, aliases] of Object.entries(FIELD_HEADER_ALIASES)) {
    if (aliases.some((a) => clean === normText(a).replace(/\s/g, ''))) return key;
  }
  return '';
}

function isHeaderRow(cells) {
  if (!Array.isArray(cells) || !cells.length) return false;
  const matched = cells.map(matchHeaderField).filter(Boolean);
  if (matched.length >= 2 || matchHeaderField(cells[0]) === 'name') return true;
  const priced = [cells[1], cells[2]].filter((c) => String(c ?? '').trim() !== '');
  return priced.length > 0 && priced.every((c) => !/[0-9]/.test(enDigits(String(c))));
}

function detectColumnMap(rows, fallbackOrder = DEFAULT_BULK_COLS) {
  const hasHeader = rows.length > 0 && isHeaderRow(rows[0]);
  const map = {};
  if (hasHeader) {
    rows[0].forEach((cell, idx) => {
      const field = matchHeaderField(cell);
      if (field && map[field] === undefined) map[field] = idx;
    });
  }
  if (map.name === undefined) {
    fallbackOrder.forEach((key, idx) => { if (map[key] === undefined) map[key] = idx; });
  }
  return { hasHeader, map };
}

function rowsToBulkItems(rows, { hasHeader = true, map = null } = {}) {
  if (!Array.isArray(rows) || !rows.length) return [];
  const detected = map ? { hasHeader, map } : detectColumnMap(rows);
  const body = detected.hasHeader ? rows.slice(1) : rows;
  const m = detected.map;
  const pick = (cells, key) => (m[key] !== undefined && m[key] >= 0 ? cells[m[key]] : undefined);

  return body.map((cells) => ({
    name: cellText(pick(cells, 'name')) || '',
    sell: cellNum(pick(cells, 'sell')),
    buy: cellNum(pick(cells, 'buy')),
    stock: cellNum(pick(cells, 'stock')),
    min: cellNum(pick(cells, 'min')),
    unit: cellText(pick(cells, 'unit')),
    loc: cellText(pick(cells, 'loc')),
  })).filter((p) => p.name);
}

const parseRawTable = (raw) => String(raw || '').replace(/^\ufeff/, '').split(/\r?\n/).filter((l) => l.trim()).map(splitRow);
const emptyBulkRow = () => ({ name: '', sell: '', buy: '', stock: '', min: '', unit: UNITS[0], loc: '' });
const makeEmptyRows = (n = INITIAL_SHEET_ROWS) => Array.from({ length: n }, () => emptyBulkRow());
const colLetter = (i) => String.fromCharCode(65 + (i % 26));

const bulkState = {
  cols: readBulkCols(),
  spaceMode: readSpaceMode(),
  rows: makeEmptyRows(INITIAL_SHEET_ROWS),
  pendingFile: null,
};

const activeBulkFields = () => bulkState.cols.map((k) => BULK_FIELDS.find((f) => f.key === k)).filter(Boolean);

function sheetRowHtml(row, rowIdx, fields, margin) {
  const autoBuyHint = !row.buy && num(row.sell) > 0 ? `خودکار: ${money(buyFromSell(row.sell, margin))}` : '';
  const hasData = Boolean(String(row.name || '').trim());
  const tds = fields.map((f, colIdx) => {
    const val = row[f.key] ?? '';
    if (f.isUnit) {
      return `<td class="xl-td" data-col="${colIdx}" data-key="${f.key}">
        <select class="xl-input" data-r="${rowIdx}" data-c="${colIdx}" data-field="${f.key}">
          ${UNITS.map((u) => `<option value="${esc(u)}"${u === (val || UNITS[0]) ? ' selected' : ''}>${esc(u)}</option>`).join('')}
        </select>
      </td>`;
    }
    const ph = f.key === 'buy' && autoBuyHint ? autoBuyHint : (rowIdx === 0 ? f.placeholder : '');
    return `<td class="xl-td${f.numeric ? ' is-num' : ''}" data-col="${colIdx}" data-key="${f.key}">
      <input class="xl-input${f.numeric ? ' nums' : ''}" data-r="${rowIdx}" data-c="${colIdx}" data-field="${f.key}"${f.numeric ? ' inputmode="decimal"' : ''} enterkeyhint="next" value="${esc(val)}" placeholder="${esc(ph)}" autocomplete="off" spellcheck="false" />
    </td>`;
  }).join('');

  return `<tr class="xl-tr${hasData ? ' has-data' : ''}" data-row="${rowIdx}">
    <th class="xl-rh nums" scope="row">
      <span class="xl-rnum">${faNum(rowIdx + 1)}</span>
      <button type="button" class="xl-rdel" data-del-row="${rowIdx}" title="حذف ردیف" aria-label="حذف ردیف">×</button>
    </th>
    ${tds}
  </tr>`;
}

function sheetSummary(rows, cols) {
  const valid = rows.filter((r) => String(r.name || '').trim());
  const totalUnits = cols.includes('stock') ? valid.reduce((a, r) => a + num(r.stock), 0) : 0;
  const totalValue = cols.includes('sell')
    ? valid.reduce((a, r) => a + num(r.sell) * (cols.includes('stock') && cellNum(r.stock) !== undefined ? Math.max(0, num(r.stock)) : 1), 0)
    : 0;
  return { count: valid.length, totalUnits, totalValue };
}

export const bulk = {
  title: 'ورود گروهی محصولات (صفحه اکسل)',
  subtitle: () => 'جدول اکسل روی سایت با ستون‌های دلخواه، حرکت با Enter و Space و پشتیبانی از فایل .xlsx',
  actions: () => `
    <input type="file" id="xl-file-input" class="is-hidden" accept=".xlsx,.csv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" />
    <button type="button" class="btn" data-xl-open>${icon('upload', 16)} باز کردن اکسل / CSV</button>
    <button type="button" class="btn" data-xl-export>${icon('download', 16)} خروجی / نمونه (.xlsx)</button>`,

  render(ctx) {
    const margin = num(ctx.state.settings.autoMargin);
    const fields = activeBulkFields();
    const summary = sheetSummary(bulkState.rows, bulkState.cols);

    return `
      <div class="xl-shell">
        <div class="xl-ribbon">
          <div class="xl-ribbon-row">
            <div class="bulk-cols" role="group" aria-label="ستون‌های جدول">
              <span class="small muted">ستون‌های جدول:</span>
              ${BULK_FIELDS.map((f) => `
                <label class="bulk-col-toggle${bulkState.cols.includes(f.key) ? ' is-on' : ''}">
                  <input type="checkbox" data-toggle-col="${f.key}"${bulkState.cols.includes(f.key) ? ' checked' : ''}${f.required ? ' disabled' : ''} />
                  <span>${esc(f.label)}</span>
                </label>`).join('')}
            </div>
          </div>
          <div class="xl-ribbon-row xl-tools">
            <div class="xl-seg" role="group">
              <button type="button" class="xl-seg-btn${bulkState.spaceMode === 'smart' ? ' is-active' : ''}" data-space-mode="smart">اسپیس هوشمند</button>
              <button type="button" class="xl-seg-btn${bulkState.spaceMode === 'always' ? ' is-active' : ''}" data-space-mode="always">۱ اسپیس در همه خانه‌ها</button>
            </div>
            <button type="button" class="btn btn-sm" id="xl-add-10">${icon('plus', 15)} ۱۰ ردیف</button>
            <button type="button" class="btn btn-sm" id="xl-load-stock">بارگذاری محصولات فعلی</button>
            <button type="button" class="btn btn-sm btn-ghost" id="xl-clear">پاک کردن جدول</button>
          </div>
        </div>

        <div class="xl-formula-bar">
          <span class="xl-ref ltr" id="xl-active-ref">A1</span>
          <span class="xl-col-label" id="xl-active-label">${esc(fields[0]?.label || 'نام محصول')}</span>
          <span class="xl-hint small muted">Enter / Tab / Space: سلول بعدی • Ctrl+Enter: ردیف بعدی • Ctrl+V: چسباندن مستقیم از اکسل</span>
        </div>

        <div class="xl-viewport">
          <table class="xl-table" id="xl-table">
            <thead>
              <tr class="xl-letters">
                <th class="xl-corner" rowspan="2">#</th>
                ${fields.map((f, ci) => `
                  <th class="xl-ch-letter" data-col-head="${ci}">
                    <div class="xl-ch-ctrl">
                      <button type="button" class="xl-move" data-move-col="${ci}" data-dir="-1"${ci === 0 ? ' disabled' : ''}>›</button>
                      <span class="ltr">${colLetter(ci)}</span>
                      <button type="button" class="xl-move" data-move-col="${ci}" data-dir="1"${ci === fields.length - 1 ? ' disabled' : ''}>‹</button>
                    </div>
                  </th>`).join('')}
              </tr>
              <tr class="xl-titles">
                ${fields.map((f, ci) => `<th class="xl-ch-title${f.key === 'name' ? ' is-wide' : ''}" data-col-head="${ci}">${esc(f.label)}</th>`).join('')}
              </tr>
            </thead>
            <tbody id="xl-tbody">
              ${bulkState.rows.map((r, ri) => sheetRowHtml(r, ri, fields, margin)).join('')}
            </tbody>
          </table>
        </div>

        <div class="xl-status-bar">
          <div class="xl-stats small">
            <span>آماده ثبت: <b class="nums" id="xl-stat-count">${faNum(summary.count)}</b> محصول</span>
            ${bulkState.cols.includes('stock') ? `<span>جمع موجودی: <b class="nums" id="xl-stat-units">${faNum(summary.totalUnits)}</b></span>` : ''}
            ${bulkState.cols.includes('sell') ? `<span>ارزش فروش: <b class="nums" id="xl-stat-val">${money(summary.totalValue)}</b> تومان</span>` : ''}
          </div>
          <div class="xl-save-bar">
            <label class="check" style="min-height:0;font-size:.84rem">
              <input type="checkbox" id="bulk-merge" checked />
              <span>به‌روزرسانی محصولات هم‌نام</span>
            </label>
            <button type="button" class="btn btn-primary" id="xl-save">ثبت <span id="xl-btn-count">${faNum(summary.count)}</span> محصول</button>
          </div>
        </div>
      </div>`;
  },

  mount(root, ctx) {
    const tbody = $('#xl-tbody', root);
    const tableEl = $('#xl-table', root);
    const fileInput = $('#xl-file-input', root);
    const margin = num(ctx.state.settings.autoMargin);
    const fields = () => activeBulkFields();

    const updateSummary = () => {
      const s = sheetSummary(bulkState.rows, bulkState.cols);
      const set = (sel, txt) => { const el = $(sel, root); if (el) el.textContent = txt; };
      set('#xl-stat-count', faNum(s.count));
      set('#xl-btn-count', faNum(s.count));
      set('#xl-stat-units', faNum(s.totalUnits));
      set('#xl-stat-val', money(s.totalValue));
    };

    const appendRows = (count = 1) => {
      const f = fields();
      const start = bulkState.rows.length;
      let html = '';
      for (let i = 0; i < count; i += 1) {
        const row = emptyBulkRow();
        bulkState.rows.push(row);
        html += sheetRowHtml(row, start + i, f, margin);
      }
      tbody.insertAdjacentHTML('beforeend', html);
      return start;
    };

    const focusCell = (r, c, { selectAll = false } = {}) => {
      const f = fields();
      if (r < 0) r = 0;
      if (c < 0) c = 0;
      if (c >= f.length) { c = 0; r += 1; }
      if (r >= bulkState.rows.length) appendRows(Math.max(5, r - bulkState.rows.length + 1));
      const el = $(`[data-r="${r}"][data-c="${c}"]`, tbody);
      if (!el) return;
      el.focus();
      if (selectAll && el.select) el.select();
    };

    const syncRowState = (el) => {
      const r = Number(el.dataset.r);
      const field = el.dataset.field;
      const row = bulkState.rows[r];
      if (!row) return;
      row[field] = el.value;
      const tr = el.closest('tr');
      if (tr) tr.classList.toggle('has-data', Boolean(String(row.name || '').trim()));
      if (field === 'sell' && bulkState.cols.includes('buy')) {
        const buyInput = $('[data-field="buy"]', tr);
        if (buyInput && !buyInput.value) {
          buyInput.placeholder = num(row.sell) > 0 ? `خودکار: ${money(buyFromSell(row.sell, margin))}` : '';
        }
      }
      updateSummary();
    };

    const loadItemsIntoSheet = (items) => {
      if (!items.length) { toast('ردیف معتبری پیدا نشد.', 'red'); return; }
      ['sell', 'buy', 'stock', 'min', 'unit', 'loc'].forEach((k) => {
        if (items.some((it) => it[k] !== undefined && it[k] !== '') && !bulkState.cols.includes(k)) bulkState.cols.push(k);
      });
      writeBulkCols(bulkState.cols);
      const loaded = items.map((p) => ({
        name: p.name || '', sell: p.sell ?? '', buy: p.buy ?? '', stock: p.stock ?? '',
        min: p.min ?? '', unit: p.unit || UNITS[0], loc: p.loc || '',
      }));
      bulkState.rows = loaded.concat(makeEmptyRows(Math.max(5, INITIAL_SHEET_ROWS - loaded.length)));
      ctx.refresh();
    };

    tbody.addEventListener('focusin', (e) => {
      const el = e.target.closest('.xl-input');
      if (!el) return;
      $$('.is-active-row', tbody).forEach((n) => n.classList.remove('is-active-row'));
      $$('.is-active-col', tableEl).forEach((n) => n.classList.remove('is-active-col'));
      const r = Number(el.dataset.r);
      const c = Number(el.dataset.c);
      el.closest('tr')?.classList.add('is-active-row');
      $$(`[data-col-head="${c}"]`, tableEl).forEach((n) => n.classList.add('is-active-col'));
      const refEl = $('#xl-active-ref', root);
      const lblEl = $('#xl-active-label', root);
      if (refEl) refEl.textContent = `${colLetter(c)}${r + 1}`;
      if (lblEl) lblEl.textContent = fields()[c]?.label || '';
    });

    tbody.addEventListener('input', (e) => { const el = e.target.closest('.xl-input'); if (el) syncRowState(el); });
    tbody.addEventListener('change', (e) => { const el = e.target.closest('.xl-input'); if (el) syncRowState(el); });

    tbody.addEventListener('paste', (e) => {
      const el = e.target.closest('.xl-input');
      if (!el) return;
      const text = e.clipboardData?.getData('text/plain') || '';
      if (!text.includes('\t') && !text.includes('\n')) return;
      e.preventDefault();
      const grid = parseRawTable(text);
      if (!grid.length) return;
      const startR = Number(el.dataset.r);
      const startC = Number(el.dataset.c);
      const f = fields();
      if (startR === 0 && startC === 0 && isHeaderRow(grid[0])) {
        const items = rowsToBulkItems(grid);
        if (items.length) { loadItemsIntoSheet(items); toast(`${faNum(items.length)} ردیف وارد شد`, 'green'); return; }
      }
      if (startR + grid.length >= bulkState.rows.length) appendRows(startR + grid.length - bulkState.rows.length + 5);
      grid.forEach((cells, ro) => {
        const rowObj = bulkState.rows[startR + ro];
        if (!rowObj) return;
        cells.forEach((val, co) => { const tf = f[startC + co]; if (tf) rowObj[tf.key] = val; });
      });
      ctx.refresh();
      toast(`${faNum(grid.length)} ردیف چسبانده شد`, 'green');
    });

    tbody.addEventListener('keydown', (e) => {
      const el = e.target.closest('.xl-input');
      if (!el) return;
      const r = Number(el.dataset.r);
      const c = Number(el.dataset.c);
      const fList = fields();
      const meta = fList[c];

      if (e.key === 'Tab' || e.key === 'Enter') {
        e.preventDefault();
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { focusCell(r + 1, 0, { selectAll: true }); return; }
        if (e.shiftKey) {
          if (c > 0) focusCell(r, c - 1, { selectAll: true });
          else if (r > 0) focusCell(r - 1, fList.length - 1, { selectAll: true });
        } else {
          focusCell(r, c + 1, { selectAll: true });
        }
        return;
      }

      if (e.key === 'ArrowDown' && el.tagName !== 'SELECT') { e.preventDefault(); focusCell(r + 1, c); return; }
      if (e.key === 'ArrowUp' && el.tagName !== 'SELECT') { e.preventDefault(); focusCell(Math.max(0, r - 1), c); return; }
      if (e.key === 'ArrowLeft' && el.tagName !== 'SELECT' && el.selectionStart === el.value.length) { e.preventDefault(); focusCell(r, c + 1); return; }
      if (e.key === 'ArrowRight' && el.tagName !== 'SELECT' && el.selectionStart === 0 && c > 0) { e.preventDefault(); focusCell(r, c - 1); return; }

      if (e.key === ' ' || e.code === 'Space') {
        const isNumericOrSelect = !!(meta?.numeric || meta?.isUnit || el.tagName === 'SELECT');
        if (bulkState.spaceMode === 'always' || isNumericOrSelect) {
          e.preventDefault();
          focusCell(r, c + 1, { selectAll: true });
          return;
        }
        const val = el.value || '';
        const atEnd = el.selectionStart === val.length && el.selectionEnd === val.length;
        if (atEnd && val.trim() && /\s$/.test(val)) {
          e.preventDefault();
          el.value = val.trimEnd();
          syncRowState(el);
          focusCell(r, c + 1, { selectAll: true });
        }
      }
    });

    root.addEventListener('change', (e) => {
      const colToggle = e.target.closest('[data-toggle-col]');
      if (colToggle) {
        const key = colToggle.dataset.toggleCol;
        if (colToggle.checked) { if (!bulkState.cols.includes(key)) bulkState.cols.push(key); }
        else if (key !== 'name') bulkState.cols = bulkState.cols.filter((k) => k !== key);
        writeBulkCols(bulkState.cols);
        ctx.refresh();
      }
    });

    fileInput?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      e.target.value = '';
      try {
        const buf = await file.arrayBuffer();
        const head = new Uint8Array(buf.slice(0, 4));
        const isZip = head[0] === 0x50 && head[1] === 0x4b;
        const rawRows = (isZip || /\.xlsx$/i.test(file.name))
          ? await parseXlsx(buf)
          : parseRawTable(new TextDecoder('utf-8').decode(buf).replace(/^\ufeff/, ''));
        const items = rowsToBulkItems(rawRows, detectColumnMap(rawRows, bulkState.cols));
        loadItemsIntoSheet(items);
        toast(`${faNum(items.length)} محصول وارد جدول شد`, 'green');
      } catch (err) {
        toast(err?.message || 'خواندن فایل ممکن نشد.', 'red');
      }
    });

    root.addEventListener('click', (e) => {
      if (e.target.closest('[data-xl-open]')) { fileInput?.click(); return; }
      if (e.target.closest('[data-xl-export]')) {
        const active = fields();
        const filled = bulkState.rows.filter((r) => String(r.name || '').trim());
        const sample = { name: 'نمونه محصول', sell: 250000, buy: 190000, stock: 10, min: 2, unit: 'عدد', loc: 'قفسه ۱' };
        const dataRows = filled.length
          ? filled.map((r) => active.map((f) => (f.numeric && cellNum(r[f.key]) !== undefined ? num(r[f.key]) : (r[f.key] ?? ''))))
          : [active.map((f) => sample[f.key])];
        download('hesabyar-products.xlsx', buildXlsx([active.map((f) => f.label), ...dataRows], 'محصولات'),
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        return;
      }
      const spBtn = e.target.closest('[data-space-mode]');
      if (spBtn) { bulkState.spaceMode = spBtn.dataset.spaceMode === 'always' ? 'always' : 'smart'; writeSpaceMode(bulkState.spaceMode); ctx.refresh(); return; }
      const mv = e.target.closest('[data-move-col]');
      if (mv) {
        const idx = Number(mv.dataset.moveCol);
        const target = idx + Number(mv.dataset.dir);
        if (target >= 0 && target < bulkState.cols.length) {
          const copy = [...bulkState.cols];
          [copy[idx], copy[target]] = [copy[target], copy[idx]];
          bulkState.cols = copy;
          writeBulkCols(bulkState.cols);
          ctx.refresh();
        }
        return;
      }
      const delRow = e.target.closest('[data-del-row]');
      if (delRow) {
        bulkState.rows.splice(Number(delRow.dataset.delRow), 1);
        if (bulkState.rows.length < INITIAL_SHEET_ROWS) bulkState.rows.push(emptyBulkRow());
        ctx.refresh();
        return;
      }
      if (e.target.closest('#xl-add-10')) { focusCell(appendRows(10), 0); return; }
      if (e.target.closest('#xl-load-stock')) {
        const sorted = (ctx.state.products || []).slice().sort((a, b) => String(a.name).localeCompare(String(b.name), 'fa'));
        loadItemsIntoSheet(sorted.map((p) => ({ name: p.name, sell: num(p.sell), buy: num(p.buy), stock: num(p.stock), min: num(p.min), unit: p.unit || UNITS[0], loc: p.loc || '' })));
        return;
      }
      if (e.target.closest('#xl-clear')) { bulkState.rows = makeEmptyRows(INITIAL_SHEET_ROWS); ctx.refresh(); toast('جدول پاک شد'); return; }
      if (e.target.closest('#xl-save')) {
        const items = bulkState.rows.map((r) => ({
          name: cellText(r.name) || '',
          sell: bulkState.cols.includes('sell') ? cellNum(r.sell) : undefined,
          buy: bulkState.cols.includes('buy') ? cellNum(r.buy) : undefined,
          stock: bulkState.cols.includes('stock') ? cellNum(r.stock) : undefined,
          min: bulkState.cols.includes('min') ? cellNum(r.min) : undefined,
          unit: bulkState.cols.includes('unit') ? cellText(r.unit) : undefined,
          loc: bulkState.cols.includes('loc') ? cellText(r.loc) : undefined,
        })).filter((p) => p.name);
        if (!items.length) { toast('محصولی برای ثبت وارد نشده است.', 'red'); return; }
        const merge = $('#bulk-merge', root)?.checked !== false;
        let skuSeed = Number(String(nextSku(ctx.state.products)).replace(/[^0-9]/g, ''));
        let added = 0; let updated = 0;
        ctx.store.batch(() => {
          items.forEach((p) => {
            const existing = merge && ctx.state.products.find((x) => normText(x.name) === normText(p.name));
            const sell = p.sell ?? (existing ? num(existing.sell) : 0);
            const buy = p.buy ?? (existing ? (num(existing.buy) || buyFromSell(sell, margin)) : buyFromSell(sell, margin));
            if (existing) {
              ctx.store.put('product', { ...existing, name: p.name, unit: p.unit || existing.unit || UNITS[0], buy, sell, stock: p.stock ?? num(existing.stock), min: p.min ?? num(existing.min), loc: p.loc !== undefined ? p.loc : (existing.loc || '') });
              updated += 1;
            } else {
              ctx.store.put('product', { name: p.name, sku: `K-${skuSeed + 1}`, unit: p.unit || UNITS[0], buy, sell, stock: p.stock ?? 0, min: p.min ?? 1, loc: p.loc || '', shopHidden: false });
              added += 1;
            }
            skuSeed += 1;
          });
        });
        bulkState.rows = makeEmptyRows(INITIAL_SHEET_ROWS);
        toast(`${faNum(added)} محصول جدید و ${faNum(updated)} به‌روزرسانی ثبت شد`, 'green');
        ctx.go('products');
      }
    });

    const firstEmpty = bulkState.rows.findIndex((r) => !String(r.name || '').trim());
    setTimeout(() => focusCell(firstEmpty >= 0 ? firstEmpty : 0, 0), 40);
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
              ${text('phone', 'شماره تماس (اختیاری)', s.phone)}
              ${numberField('autoMargin', 'درصد سود پیش‌فرض محصولات', s.autoMargin)}
              ${text('address', 'یادداشت / آدرس (اختیاری)', s.address, { span: true })}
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
            <li>نسخهٔ سبک و شخصی برای ثبت هزینه‌ها، درآمدها و مدیریت محصولات.</li>
            <li>در بخش محصولات ← «ورود گروهی (اکسل)» می‌توانید مثل اکسل روی سایت تایپ کنید یا فایل <code>.xlsx</code> وارد کنید.</li>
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
        ctx.store.put('settings', { ...ctx.state.settings, ...values, autoMargin: num(values.autoMargin) });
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
        message: 'تمام محصولات و هزینه‌ها روی سرور حذف می‌شوند.',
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
