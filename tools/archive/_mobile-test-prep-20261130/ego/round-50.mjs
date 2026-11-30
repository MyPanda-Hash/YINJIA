const outDir = 'C:/Users/Lenovo/ego/mobile-test-bom-20261130';
const BASE = 'http://127.0.0.1:8092';
const task = await taskSpace('mobile-test-bom-20261130');
const page = task.page('p1');

await page.goto(BASE + '/', { timeout: 40000 });
await page.waitForTimeout(3000);

// 本地临时实例:直接写 token(账套 YJ_TEST)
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

// 手机端「生产领料单」明细页:?id=台账id
await page.goto(BASE + '/#/panelx/list/MOBILE_PICK/doc?id=864', { timeout: 40000 });
await page.waitForTimeout(1200);
await page.reload({ timeout: 60000 });
await page.waitForTimeout(8000);
try {
  const w = await page.cdp('Browser.getWindowForTarget', {});
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } });
} catch (e) { /* ignore */ }
await page.waitForTimeout(600);

const state = await page.evaluate(() => {
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const kv = [...document.querySelectorAll('.mp-kv')].map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim());
  const sel = [...document.querySelectorAll('.mp-dept')].filter(vis)[0];
  return {
    hash: location.hash,
    factory: (document.querySelector('.factory-name') || {}).innerText || '',
    deptRow: kv.find((t) => t.includes('领料部门')) || null,
    selectText: sel ? (sel.innerText || '').replace(/\s+/g, ' ').trim() : null,
    err: (document.querySelector('.mp-err') || {}).innerText || '',
  };
});
console.log(JSON.stringify(state, null, 2));
await page.screenshot({ path: outDir + '/dept-dropdown.png' });
