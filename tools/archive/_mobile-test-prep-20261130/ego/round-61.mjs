const outDir = 'C:/Users/Lenovo/ego/mobile-test-bom-20261130';
const BASE = 'http://36.140.66.163:8090';
const task = await taskSpace('mobile-test-bom-20261130');
const page = task.page('p1');

await page.goto(BASE + '/', { timeout: 45000 });
await page.waitForTimeout(3000);
await page.evaluate(async (base) => {
  const r = await fetch(base + '/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userName: 'jxg', password: '123456', factory: 'YJ_TEST' }),
  });
  const j = await r.json(); const d = j.data || j;
  if (d && d.token) {
    localStorage.setItem('mes_token', d.token);
    localStorage.setItem('mes_user', JSON.stringify(d.user));
    localStorage.setItem('mes_factory', JSON.stringify({ code: 'YJ_TEST', name: 'YINJIA-MES·测试库' }));
  }
}, BASE);
await page.reload({ timeout: 90000 });
await page.waitForTimeout(9000);
try {
  const w = await page.cdp('Browser.getWindowForTarget', {});
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } });
} catch (e) { /* ignore */ }

await page.evaluate(() => { location.hash = '#/panelx/list/MOBILE_PICK/doc?id=37'; });
await page.waitForTimeout(6000);
await page.evaluate(() => { location.hash = '#/panelx/list/MOBILE_PICK/doc?id=37'; });
await page.waitForTimeout(6000);

// 扫「二维码原文」
await page.evaluate(() => {
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const input = [...document.querySelectorAll('input')].filter(vis).find((i) => (i.placeholder || '').includes('扫物料码'));
  if (!input) return;
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  s.call(input, '0@YJ-XWR-031@20261130@100');
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', keyCode: 13, bubbles: true }));
});
await page.waitForTimeout(4500);

const state = await page.evaluate(() => {
  const txt = (document.body.innerText || '').replace(/\s+/g, ' ');
  return {
    warnFound: txt.includes('没有找到'),
    errs: [...document.querySelectorAll('.mp-err')].map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim()),
    tail: txt.slice(-420),
  };
});
console.log(JSON.stringify(state, null, 1));
await page.screenshot({ path: outDir + '/scan-fixed.png' });
