const outDir = 'C:/Users/Lenovo/ego/mobile-test-bom-20261130';
const BASE = 'http://36.140.66.163:8090';
const task = await taskSpace('mobile-test-bom-20261130');
const page = task.page('p1');

await page.goto(BASE + '/#/panelx/list/MOBILE_PICK_CREATE', { timeout: 60000 });
await page.waitForTimeout(900);
await page.reload({ timeout: 90000 });
await page.waitForTimeout(9000);

const st = await page.evaluate(() => {
  const txt = (document.body.innerText || '').replace(/\s+/g, ' ');
  const rows = [...document.querySelectorAll('tr, .mp-card, .pick-card')]
    .map((r) => (r.innerText || '').replace(/\s+/g, ' ').trim())
    .filter((t) => /GD-2026-11-00/.test(t))
    .slice(0, 6);
  return {
    factory: (document.querySelector('.factory-name') || {}).innerText || '',
    hash: location.hash,
    bodyHead: txt.slice(0, 500),
    rows,
  };
});
console.log(JSON.stringify(st, null, 2));
await page.screenshot({ path: outDir + '/srv-pick-create.png' });
