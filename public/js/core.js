/**
 * core.js — تقویم شمسی، قالب‌بندی اعداد و محاسبات نسخه ساده و شخصی حساب‌یار.
 */

export const MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];

const div = (a, b) => Math.floor(a / b);
export const pad = (n) => (n < 10 ? '0' : '') + n;

export function gregorianToJalali(gy, gm, gd) {
  const gdm = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  const gy2 = gm > 2 ? gy + 1 : gy;
  let days = 355666 + 365 * gy + div(gy2 + 3, 4) - div(gy2 + 99, 100) + div(gy2 + 399, 400) + gd + gdm[gm - 1];
  let jy = -1595 + 33 * div(days, 12053);
  days %= 12053;
  jy += 4 * div(days, 1461);
  days %= 1461;
  if (days > 365) { jy += div(days - 1, 365); days = (days - 1) % 365; }
  return days < 186
    ? [jy, 1 + div(days, 31), 1 + (days % 31)]
    : [jy, 7 + div(days - 186, 30), 1 + ((days - 186) % 30)];
}

export function jalaliToGregorian(jy, jm, jd) {
  let gy = jy > 979 ? 1600 : 621;
  jy -= jy > 979 ? 979 : 0;
  let days = 365 * jy + div(jy, 33) * 8 + div((jy % 33) + 3, 4) + 78 + jd +
    (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);
  gy += 400 * div(days, 146097);
  days %= 146097;
  if (days > 36524) {
    gy += 100 * div(--days, 36524);
    days %= 36524;
    if (days >= 365) days++;
  }
  gy += 4 * div(days, 1461);
  days %= 1461;
  if (days > 365) { gy += div(days - 1, 365); days = (days - 1) % 365; }
  let gd = days + 1;
  const leap = (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0;
  const md = [0, 31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let gm = 1;
  for (; gm <= 12 && gd > md[gm]; gm++) gd -= md[gm];
  return [gy, gm, gd];
}

export const enDigits = (s) => String(s ?? '')
  .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
  .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660));

export const normText = (value) => enDigits(value)
  .toLowerCase()
  .replace(/[\u064a\u0649]/g, '\u06cc')
  .replace(/\u0643/g, '\u06a9')
  .replace(/[\u200c\u200e\u200f]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const tsToLocalIso = (ts) => {
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) return todayIso();
  const d = new Date(n);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const jParts = (iso) => {
  const parts = String(iso || '').split('-').map(Number);
  const [y, m, d] = parts;
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n)) || m < 1 || m > 12 || d < 1 || d > 31) {
    return jParts(todayIso());
  }
  return gregorianToJalali(y, m, d);
};

export const isoToJalali = (iso) => {
  if (!iso) return '';
  const [y, m, d] = jParts(iso);
  return `${y}/${pad(m)}/${pad(d)}`;
};

export const jalaliToIso = (text) => {
  if (!text) return '';
  const parts = enDigits(text).replace(/[^0-9]/g, '/').split('/').filter(Boolean).map(Number);
  if (parts.length < 3) return '';
  let [jy, jm, jd] = parts;
  if (jy < 100) {
    const [cy] = jParts(todayIso());
    jy = Math.floor(cy / 100) * 100 + jy;
    if (jy > cy + 10) jy -= 100;
  } else if (jy < 1200) {
    jy += 1300;
  }
  if (jm < 1 || jm > 12 || jd < 1 || jd > 31) return '';
  const [gy, gm, gd] = jalaliToGregorian(jy, jm, jd);
  return `${gy}-${pad(gm)}-${pad(gd)}`;
};

export const jalaliLong = (iso) => {
  const [y, m, d] = jParts(iso);
  return `${d} ${MONTHS[m - 1]} ${y}`;
};

export const monthKey = (iso) => {
  const [y, m] = jParts(iso);
  return `${y}-${pad(m)}`;
};

export const monthKeyLabel = (key) => {
  const [y, m] = String(key).split('-');
  return `${MONTHS[Number(m) - 1]} ${y}`;
};

export const currentMonthKey = () => monthKey(todayIso());

export const lastMonthKeys = (count) => {
  let [y, m] = jParts(todayIso());
  const out = [];
  for (let i = 0; i < count; i++) {
    out.unshift(`${y}-${pad(m)}`);
    if (--m === 0) { m = 12; y--; }
  }
  return out;
};

export function jalaliMonthLength(jy, jm) {
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  const [gy, gm, gd] = jalaliToGregorian(jy, 12, 30);
  return gregorianToJalali(gy, gm, gd)[1] === 12 ? 30 : 29;
}

export function monthDays(key) {
  const [jy, jm] = String(key).split('-').map(Number);
  if (!Number.isFinite(jy) || !Number.isFinite(jm)) return [];
  const out = [];
  for (let d = 1; d <= jalaliMonthLength(jy, jm); d += 1) {
    const [gy, gm, gd] = jalaliToGregorian(jy, jm, d);
    out.push({ day: d, iso: `${gy}-${pad(gm)}-${pad(gd)}` });
  }
  return out;
}

/* ============================ اعداد و متن ============================ */

const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
export const faNum = (v) => String(v).replace(/[0-9]/g, (d) => FA_DIGITS[+d]);

export function money(value) {
  let n = Math.round(Number(value) || 0);
  const negative = n < 0;
  n = Math.abs(n);
  return (negative ? '−' : '') + faNum(String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '٬'));
}

export const toman = (v) => `${money(v)} تومان`;

export function moneyShort(value) {
  const n = Math.abs(Number(value) || 0);
  const sign = Number(value) < 0 ? '−' : '';
  if (n >= 1e9) return `${sign}${faNum((n / 1e9).toFixed(n >= 1e10 ? 0 : 1))} میلیارد`;
  if (n >= 1e6) return `${sign}${faNum((n / 1e6).toFixed(n >= 1e7 ? 0 : 1))} میلیون`;
  if (n >= 1e3) return `${sign}${faNum((n / 1e3).toFixed(0))} هزار`;
  return money(value);
}

export function num(value) {
  const s = enDigits(value).replace(/[\u066c\s,']/g, '').replace(/\u066b/g, '.');
  const n = parseFloat(s);
  return Number.isNaN(n) ? 0 : n;
}

export const roundTo = (value, step = 1000) =>
  step > 0 ? Math.round(Number(value) / step) * step : Math.round(Number(value));

export const uid = (prefix = 'id') =>
  `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

export const sum = (list, pick) => list.reduce((acc, item) => acc + (Number(pick(item)) || 0), 0);

export const debounce = (fn, wait = 250) => {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), wait); };
};

/* ============================== ثابت‌های شخصی ============================== */

export const EXPENSE_CATS = [
  'خوراک و سوپرمارکت',
  'حمل و نقل و سوخت',
  'قبوض و اینترنت',
  'اجاره و مسکن',
  'خرید کالا و لوازم',
  'درمان و دارو',
  'پوشاک',
  'تفریح و سفر',
  'آموزش',
  'متفرقه',
];

export const INCOME_CATS = [
  'فروش محصول',
  'حقوق و دستمزد',
  'پروژه و فریلنس',
  'سایر درآمد',
];

export const UNITS = ['عدد', 'بسته', 'متر', 'کیلوگرم', 'جفت', 'حلقه', 'لیتر'];
export const PAY_METHODS = ['کارت بانکی', 'نقد', 'کارت به کارت', 'آنلاین'];

/* ============================ محاسبات ساده ============================ */

export const monthTxns = (state, key) => (state.txns || []).filter((t) => monthKey(t.date) === key);
export const monthIncome = (state, key) => sum(monthTxns(state, key).filter((t) => t.type === 'درآمد'), (t) => t.amount);
export const monthExpense = (state, key) => sum(monthTxns(state, key).filter((t) => t.type === 'هزینه'), (t) => t.amount);
export const dayTxns = (state, iso) => (state.txns || []).filter((t) => t.date === iso);
export const dayIncome = (state, iso) => sum(dayTxns(state, iso).filter((t) => t.type === 'درآمد'), (t) => t.amount);
export const dayExpense = (state, iso) => sum(dayTxns(state, iso).filter((t) => t.type === 'هزینه'), (t) => t.amount);

export const stockValue = (state) => sum(state.products || [], (p) => num(p.stock) * num(p.sell));
export const lowStock = (state) => (state.products || []).filter((p) => num(p.stock) <= num(p.min));
