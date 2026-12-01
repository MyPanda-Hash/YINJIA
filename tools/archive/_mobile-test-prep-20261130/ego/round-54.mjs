const outDir = 'C:/Users/Lenovo/ego/mobile-test-bom-20261130';
const BASE = 'http://36.140.66.163:8090';
const task = await taskSpace('mobile-test-bom-20261130');
const page = task.page('p1');

// 打开下拉
const rect = await page.evaluate(() => {
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const sel = [...document.querySelectorAll('.mp-dept')].filter(vis)[0];
  if (!sel) return null;
  const r = sel.getBoundingClientRect();
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
});
console.log('select rect: ' + JSON.stringify(rect));
if (rect) { await page.mouse.click(rect.x, rect.y, { label: '打开领料部门下拉' }); }
await page.waitForTimeout(1800);

const options = await page.evaluate(() => {
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  return [...document.querySelectorAll('.el-select-dropdown__item')].filter(vis)
    .map((li) => (li.innerText || '').replace(/\s+/g, ' ').trim()).slice(0, 12);
});
console.log('前 12 个选项: ' + JSON.stringify(options));
await page.screenshot({ path: outDir + '/srv-dept-options.png' });

// 选「熔铸车间」
const picked = await page.evaluate(() => {
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const li = [...document.querySelectorAll('.el-select-dropdown__item')].filter(vis)
    .find((x) => (x.innerText || '').includes('熔铸车间'));
  if (!li) return false;
  li.click();
  return true;
});
console.log('pick 熔铸车间: ' + picked);
await page.waitForTimeout(4000);

const after = await page.evaluate(() => {
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const kv = [...document.querySelectorAll('.mp-kv')].map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim());
  const toast = [...document.querySelectorAll('.el-message')].map((m) => (m.innerText || '').trim());
  const sel = [...document.querySelectorAll('.mp-dept')].filter(vis)[0];
  return { deptKv: kv.find((t) => t.includes('领料部门')) || null, selectText: sel ? (sel.innerText || '').trim() : null, toast };
});
console.log('改之后: ' + JSON.stringify(after));
await page.screenshot({ path: outDir + '/srv-dept-changed.png' });
