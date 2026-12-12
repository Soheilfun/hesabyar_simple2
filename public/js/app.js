/**
 * app.js — پوسته نسخه ساده حساب‌یار: ورود، مسیریابی، منوی ۵بخشی (دسکتاپ و موبایل)، جست‌وجو و همگام‌سازی.
 */

import { api, auth, store } from './data.js';
import { $, confirmDialog, icon, toast } from './ui.js';
import { debounce, esc, faNum } from './core.js';
import { bulk, dashboard, expenses, products, settings } from './views.js';

const VIEWS = { dashboard, expenses, products, bulk, settings };

const NAV = [
  { key: 'dashboard', label: 'داشبورد', icon: 'dashboard' },
  { key: 'expenses', label: 'هزینه‌ها', icon: 'swap' },
  { key: 'products', label: 'محصولات', icon: 'box' },
  { key: 'settings', label: 'تنظیمات', icon: 'settings' },
];

const ui = { route: 'dashboard', params: {}, query: '' };

const readHash = () => {
  const [route, qs] = (location.hash.replace(/^#\/?/, '') || 'dashboard').split('?');
  ui.route = VIEWS[route] ? route : 'dashboard';
  ui.params = Object.fromEntries(new URLSearchParams(qs || ''));
};

const writeHash = (route, params = {}) => {
  const qs = new URLSearchParams(params).toString();
  location.hash = `/${route}${qs ? `?${qs}` : ''}`;
};

const ctx = {
  get state() { return store.state; },
  store,
  get params() { return ui.params; },
  get query() { return ui.query; },
  go: (route, params) => writeHash(route, params),
  setParams: (patch) => writeHash(ui.route, { ...ui.params, ...patch }),
  refresh: () => render(),
};

function renderNav() {
  const state = store.state;
  const activeKey = ui.route === 'bulk' ? 'products' : ui.route;

  $('#nav').innerHTML = `<div class="nav-group">
    <div class="label">منو</div>
    ${NAV.map((item) => {
      const count = item.badge?.(state) || 0;
      return `<button type="button" class="nav-item" data-route="${item.key}"${item.key === activeKey ? ' aria-current="page"' : ''} title="${esc(item.label)}">
        <span class="ico">${icon(item.icon, 19)}</span>
        <span class="txt">${esc(item.label)}</span>
        ${count ? `<span class="badge">${faNum(count)}</span>` : ''}
      </button>`;
    }).join('')}
  </div>`;

  $('#tabbar').innerHTML = NAV.map((item) => {
    const count = item.badge?.(state) || 0;
    return `<button type="button" data-route="${item.key}"${item.key === activeKey ? ' aria-current="page"' : ''}>
      <span class="ico">${icon(item.icon, 19)}${count ? `<span class="tab-badge">${faNum(count)}</span>` : ''}</span>
      <span>${esc(item.label)}</span>
    </button>`;
  }).join('');

  $('#brand-name').textContent = state.settings.shop || 'حساب‌یار ساده';
  $('#brand-sub').textContent = state.settings.owner || 'حسابداری شخصی';
}

function render() {
  const view = VIEWS[ui.route];
  const page = $('#page');
  const subtitle = typeof view.subtitle === 'function' ? view.subtitle(ctx) : '';

  page.innerHTML = `
    <div class="page-inner">
      <div class="page-head">
        <div>
          <h1>${esc(view.title)}</h1>
          ${subtitle ? `<div class="title-sub">${esc(subtitle)}</div>` : ''}
        </div>
        <div class="actions">${view.actions ? view.actions(ctx) : ''}</div>
      </div>
      <div id="view-root">${view.render(ctx)}</div>
    </div>`;

  view.mount?.($('.page-inner', page), ctx);
  renderNav();
  document.title = `${view.title} — ${store.state.settings.shop || 'حساب‌یار ساده'}`;
}

function renderSync(status) {
  const chip = $('#sync-chip');
  const label = $('#sync-text');
  if (!chip) return;
  if (status.syncing) { chip.dataset.state = 'syncing'; label.textContent = 'در حال همگام‌سازی'; return; }
  if (!status.online) { chip.dataset.state = 'offline'; label.textContent = status.pending ? `آفلاین — ${faNum(status.pending)}` : 'آفلاین'; return; }
  if (status.error) { chip.dataset.state = 'error'; chip.title = status.error; label.textContent = 'خطای اتصال'; return; }
  chip.title = 'همگام‌سازی دوباره';
  chip.dataset.state = 'ok';
  if (status.pending) { label.textContent = `${faNum(status.pending)} در صف`; return; }
  label.textContent = status.lastSync ? 'همگام' : 'آماده';
}

function showGate(message = '') {
  $('#app').classList.add('is-hidden');
  $('#gate').classList.remove('is-hidden');
  $('#gate-error').textContent = message;
  $('#gate-pass').focus();
}

async function showApp({ skipSync = false } = {}) {
  $('#gate').classList.add('is-hidden');
  $('#app').classList.remove('is-hidden');
  render();
  if (!skipSync) {
    await store.sync({ full: !store.state.products.length && !store.state.txns.length });
    render();
  }
}

function bindShell() {
  document.addEventListener('click', (e) => {
    const nav = e.target.closest('[data-route]');
    if (nav) writeHash(nav.dataset.route);
    const go = e.target.closest('[data-go]');
    if (go) writeHash(go.dataset.go);
  });

  window.addEventListener('hashchange', () => { readHash(); render(); $('#page').focus(); });

  $('#theme-btn').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('hesabyar.simple.theme', next);
  });

  $('#lock-btn').addEventListener('click', async () => {
    if (store.status.pending) {
      const ok = await confirmDialog({
        title: 'تغییرات ارسال‌نشده دارید',
        message: `${faNum(store.status.pending)} تغییر هنوز روی سرور ذخیره نشده است. اگر خارج شوید از بین می‌رود.`,
        confirmLabel: 'خروج و پاک کردن',
      });
      if (!ok) { store.sync(); return; }
    }
    auth.token = '';
    store.clearLocal();
    showGate('از حساب خارج شدید.');
  });

  $('#sync-chip').addEventListener('click', () => {
    if (store.status.error) toast(store.status.error, 'red');
    store.sync();
  });

  $('#global-search').addEventListener('input', debounce((e) => {
    ui.query = e.target.value.trim();
    render();
  }, 250));

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      $('#global-search').focus();
    }
  });

  store.addEventListener('status', (e) => renderSync(e.detail));
  store.addEventListener('change', debounce(() => {
    if ($('#app').classList.contains('is-hidden')) return;
    if ($('.scrim') || $('.dialog-scrim')) { renderNav(); return; }
    render();
  }, 120));
  store.addEventListener('unauthorized', () => { auth.token = ''; showGate('ورود منقضی شده است؛ دوباره وارد شوید.'); });
}

function bindGate() {
  $('#gate-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const button = $('#gate-submit');
    const password = $('#gate-pass').value;
    if (!password) { $('#gate-error').textContent = 'رمز عبور را وارد کنید.'; return; }
    button.disabled = true;
    button.textContent = 'در حال ورود…';
    try {
      const res = await api.login(password);
      auth.token = res.token;
      $('#gate-pass').value = '';
      $('#gate-error').textContent = '';
      await store.bootstrap();
      await showApp({ skipSync: true });
      toast('خوش آمدید', 'green');
    } catch (err) {
      $('#gate-error').textContent = err.status === 401 ? 'رمز عبور نادرست است.' : (err.message || 'خطا در اتصال به سرور.');
    } finally {
      button.disabled = false;
      button.textContent = 'ورود';
    }
  });
}

async function boot() {
  await store.ready;
  readHash();
  bindShell();
  bindGate();
  renderSync(store.status);
  store.startAutoSync();

  if (!auth.token) { showGate(); return; }
  try {
    await api.session();
    await showApp();
  } catch (err) {
    if (err.status === 401) { auth.token = ''; showGate('برای ادامه، دوباره وارد شوید.'); }
    else { await showApp(); }
  }
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}

boot();
