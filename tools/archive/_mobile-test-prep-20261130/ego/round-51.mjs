const outDir = 'C:/Users/Lenovo/ego/mobile-test-bom-20261130';
const BASE = 'http://127.0.0.1:8092';
const task = await taskSpace('mobile-test-bom-20261130');
const page = task.page('p1');

await page.goto(BASE + '/', { timeout: 40000 });
await page.waitForTimeout(9000);

// 用 SPA 内部跳转(避免整页刷新被"恢复上次页签"带回 dashboard)
await page.evaluate(() => { location.hash = '#/panelx/list/MOBILE_PICK/doc?id=864'; });
await page.waitForTimeout(6000);
await page.evaluate(() => { location.hash = '#/panelx/list/MOBILE_PICK/doc?id=864'; });
await page.waitForTimeout(6000);

const state = await page.evaluate(() => {
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const kv = [...document.querySelectorAll('.mp-kv')].map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim());
  const sel = [...document.querySelectorAll('.mp-dept')].filter(vis)[0];
  return {
    hash: location.hash,
    factory: (document.querySelector('.factory-name') || {}).innerText || '',
    head: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 260),
    deptKv: kv.find((t) => t.includes('领料部门')) || null,
    selectText: sel ? (sel.innerText || '').replace(/\s+/g, ' ').trim() : null,
  };
});
console.log(JSON.stringify(state, null, 2));
await page.screenshot({ path: outDir + '/dept-dropdown.png' });
