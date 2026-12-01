const outDir = 'C:/Users/Lenovo/ego/mobile-test-bom-20261130';
const BASE = 'http://36.140.66.163:8090';
const task = await taskSpace('mobile-test-bom-20261130');
const page = task.page('p1');

await page.goto(BASE + '/#/panelx/list/ASM_BOM', { timeout: 60000 });
await page.waitForTimeout(4000);

const login = await page.evaluate(async (base) => {
  const r = await fetch(base + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userName: 'admin', password: '123456', factory: 'YJ_TEST' }),
  });
  const j = await r.json();
  const data = j.data || j;
  if (data && data.token) {
    localStorage.setItem('mes_token', data.token);
    localStorage.setItem('mes_user', JSON.stringify(data.user));
    localStorage.setItem('mes_factory', JSON.stringify({ code: 'YJ_TEST', name: 'YINJIA-MES·测试库' }));
  }
  return { status: r.status, factory: data && data.user && data.user.factory, hasToken: !!(data && data.token) };
}, BASE);
console.log('login: ' + JSON.stringify(login));

await page.goto(BASE + '/#/panelx/list/ASM_BOM', { timeout: 60000 });
await page.waitForTimeout(1500);
await page.reload({ timeout: 90000 });
await page.waitForTimeout(9000);
try {
  const w = await page.cdp('Browser.getWindowForTarget', {});
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } });
} catch (e) { console.log('restore skip'); }
await page.waitForTimeout(800);

const asm = await page.evaluate(() => ({
  factory: (document.querySelector('.factory-name') || {}).innerText || '',
  pager: ((document.body.innerText || '').match(/第\s*(\d+)\s*\/\s*(\d+)\s*张/) || []).slice(1),
  doc: (document.body.innerText || '').match(/单据：\s*([A-Za-z0-9_\-]+)/) ? (document.body.innerText || '').match(/单据：\s*([A-Za-z0-9_\-]+)/)[1] : null,
  inputs: [...document.querySelectorAll('input')].map((i) => i.value).filter(Boolean).slice(0, 8),
  body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 700),
}));
console.log('ASM_BOM: ' + JSON.stringify(asm, null, 2));
await page.screenshot({ path: outDir + '/srv-asm-bom.png' });
