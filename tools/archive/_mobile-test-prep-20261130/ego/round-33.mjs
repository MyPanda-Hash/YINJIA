const outDir = 'C:/Users/Lenovo/ego/mobile-test-bom-20261130';
const BASE = 'http://36.140.66.163:8090';
const task = await taskSpace('mobile-test-bom-20261130');
const page = task.page('p1');

async function gotoReload(url) {
  await page.goto(url, { timeout: 60000 });
  await page.waitForTimeout(900);
  await page.reload({ timeout: 90000 });
  await page.waitForTimeout(9000);
}

await gotoReload(BASE + '/#/panelx/list/MIX_BOM');
const mix = await page.evaluate(() => ({
  factory: (document.querySelector('.factory-name') || {}).innerText || '',
  pager: ((document.body.innerText || '').match(/第\s*(\d+)\s*\/\s*(\d+)\s*张/) || []).slice(1),
  inputs: [...document.querySelectorAll('input')].map((i) => i.value).filter(Boolean).slice(0, 8),
  body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 800),
}));
console.log('MIX_BOM: ' + JSON.stringify(mix, null, 2));
await page.screenshot({ path: outDir + '/srv-mix-bom.png' });

await gotoReload(BASE + '/#/sys/printStation');
const ps = await page.evaluate(() => ({
  hash: location.hash,
  body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 1200),
  stations: [...document.querySelectorAll('.ps-station')].map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim()),
}));
console.log('PRINT_STATION: ' + JSON.stringify(ps, null, 2));
await page.screenshot({ path: outDir + '/srv-print-station.png' });
