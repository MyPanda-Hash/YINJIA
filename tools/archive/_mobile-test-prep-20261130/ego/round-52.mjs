const outDir = 'C:/Users/Lenovo/ego/mobile-test-bom-20261130';
const BASE = 'http://36.140.66.163:8090';
const task = await taskSpace('mobile-test-bom-20261130');
const page = task.page('p1');

await page.goto(BASE + '/', { timeout: 45000 });
await page.waitForTimeout(4000);

const login = await page.evaluate(async (base) => {
  const r = await fetch(base + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userName: 'admin', password: '123456', factory: 'YJ_TEST' }),
  });
  const j = await r.json();
  const d = j.data || j;
  if (d && d.token) {
    localStorage.setItem('mes_token', d.token);
    localStorage.setItem('mes_user', JSON.stringify(d.user));
    localStorage.setItem('mes_factory', JSON.stringify({ code: 'YJ_TEST', name: 'YINJIA-MES·测试库' }));
  }
  return { status: r.status, factory: d && d.user && d.user.factory };
}, BASE);
console.log('login: ' + JSON.stringify(login));

await page.reload({ timeout: 90000 });
await page.waitForTimeout(9000);
try {
  const w = await page.cdp('Browser.getWindowForTarget', {});
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } });
} catch (e) { /* ignore */ }

// SPA 内部跳到领料单明细页(整页刷新会被"恢复上次页签"带回 dashboard)
await page.evaluate(() => { location.hash = '#/panelx/list/MOBILE_PICK/doc?id=31'; });
await page.waitForTimeout(6000);
await page.evaluate(() => { location.hash = '#/panelx/list/MOBILE_PICK/doc?id=31'; });
await page.waitForTimeout(6000);

const state = await page.evaluate(() => {
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const kv = [...document.querySelectorAll('.mp-kv')].map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim());
  const sel = [...document.querySelectorAll('.mp-dept')].filter(vis)[0];
  return {
    hash: location.hash,
    factory: (document.querySelector('.factory-name') || {}).innerText || '',
    deptKv: kv.find((t) => t.includes('领料部门')) || null,
    selectText: sel ? (sel.innerText || '').replace(/\s+/g, ' ').trim() : null,
    head: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 200),
  };
});
console.log(JSON.stringify(state, null, 2));
await page.screenshot({ path: outDir + '/srv-dept-dropdown.png' });
