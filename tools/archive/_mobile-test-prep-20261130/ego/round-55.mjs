const outDir = 'C:/Users/Lenovo/ego/mobile-test-bom-20261130';
const BASE = 'http://36.140.66.163:8090';
const task = await taskSpace('mobile-test-bom-20261130');
const page = task.page('p1');

await page.goto(BASE + '/', { timeout: 45000 });
await page.waitForTimeout(3500);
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
  return { status: r.status };
}, BASE);
console.log('login: ' + JSON.stringify(login));
await page.reload({ timeout: 90000 });
await page.waitForTimeout(9000);
try {
  const w = await page.cdp('Browser.getWindowForTarget', {});
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } });
} catch (e) { /* ignore */ }

// 组装物料清单:查询 T042
await page.evaluate(() => { location.hash = '#/panelx/list/ASM_BOM'; });
await page.waitForTimeout(4000);
await page.evaluate(() => {
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const m = [...document.querySelectorAll('.tb-main')].filter(vis).find((el) => (el.innerText || '').trim().startsWith('查询'));
  if (m) (m.parentElement || m).click();
});
await page.waitForTimeout(2500);
const filled = await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    s.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const dlg = [...document.querySelectorAll('.el-dialog')].filter(vis)[0];
  if (!dlg) return { ok: false };
  const field = [...dlg.querySelectorAll('.query-dialog-field')]
    .find((f) => ((f.querySelector('label') || {}).innerText || '').trim() === '产品编码');
  if (!field) return { ok: false, why: 'no 产品编码 field' };
  setVal(field.querySelector('input'), 'T042');
  const btn = [...dlg.querySelectorAll('button')].find((b) => (b.innerText || '').replace(/\s+/g, '') === '查询');
  if (btn) btn.click();
  return { ok: true };
});
console.log('query: ' + JSON.stringify(filled));
await page.waitForTimeout(5000);

const state = await page.evaluate(() => {
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  return {
    pager: ((document.body.innerText || '').match(/第\s*(\d+)\s*\/\s*(\d+)\s*张/) || []).slice(1),
    doc: ((document.body.innerText || '').match(/单据：\s*([A-Za-z0-9_\-]+)/) || [])[1],
    product: [...document.querySelectorAll('input')].map((i) => i.value).slice(0, 8),
    body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 700),
  };
});
console.log(JSON.stringify(state, null, 2));
await page.screenshot({ path: outDir + '/reprep-asm-bom-t042.png' });
