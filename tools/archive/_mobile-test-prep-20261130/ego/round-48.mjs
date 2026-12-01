const outDir = 'C:/Users/Lenovo/ego/mobile-test-bom-20261130';
const BASE = 'http://36.140.66.163:8090';
const task = await taskSpace('mobile-test-bom-20261130');
const page = task.page('p1');

await page.goto(BASE + '/#/panelx/list/MOBILE_PICK_CREATE', { timeout: 60000 });
await page.waitForTimeout(1200);
await page.reload({ timeout: 90000 });
await page.waitForTimeout(10000);

const typed = await page.evaluate(() => {
  const setVal = (el, v) => {
    if (!(el instanceof HTMLInputElement)) return false;
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    s.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  };
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const input = [...document.querySelectorAll('input')].filter(vis).find((i) => (i.placeholder || '').includes('扫工单码或输入工单号'));
  if (!input) return { ok: false, why: 'no input', body: (document.body.innerText || '').slice(0, 120) };
  setVal(input, 'GD-2026-11-0036');
  const add = [...document.querySelectorAll('button')].filter(vis).find((b) => (b.innerText || '').replace(/\s+/g, '') === '添加');
  if (!add) return { ok: false, why: 'no 添加' };
  add.click();
  return { ok: true, typed: input.value };
});
console.log('type+add: ' + JSON.stringify(typed));
await page.waitForTimeout(3000);

const dlgText = await page.evaluate(() => {
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const d = [...document.querySelectorAll('.el-dialog')].filter(vis).find((x) => (x.innerText || '').includes('生成哪种领料单'));
  return d ? (d.innerText || '').replace(/\s+/g, ' ').slice(0, 200) : null;
});
console.log('dialog: ' + JSON.stringify(dlgText));
await page.screenshot({ path: outDir + '/mpc-kind-dialog.png' });

if (dlgText) {
  const ok = await page.evaluate(() => {
    const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    const d = [...document.querySelectorAll('.el-dialog')].filter(vis).find((x) => (x.innerText || '').includes('生成哪种领料单'));
    const btn = [...d.querySelectorAll('button')].find((b) => (b.innerText || '').includes('组装领料'));
    if (!btn) return false;
    btn.click();
    return true;
  });
  console.log('pick 组装: ' + ok);
  await page.waitForTimeout(2500);
}

const prep = await page.evaluate(() => {
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const label = [...document.querySelectorAll('.el-checkbox')].filter(vis).find((c) => (c.innerText || '').includes('生成后自动打印'));
  if (label) {
    const cb = label.querySelector('input[type="checkbox"]');
    if (cb && cb.checked) (label.querySelector('.el-checkbox__inner') || cb).click();
  }
  return { queue: [...document.querySelectorAll('.mp-queue-kind')].map((e) => (e.innerText || '').trim()) };
});
console.log('queue: ' + JSON.stringify(prep));
await page.waitForTimeout(1000);

await page.evaluate(() => {
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const b = [...document.querySelectorAll('button')].filter(vis).find((x) => (x.innerText || '').replace(/\s+/g, '') === '生成');
  if (b) b.click();
});
await page.waitForTimeout(11000);

const result = await page.evaluate(() => {
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const rows = [...document.querySelectorAll('div,li')]
    .filter((el) => vis(el) && /LL-2026-|已生成|失败|已存在/.test(el.innerText || '') && (el.innerText || '').length < 240)
    .map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim());
  return [...new Set(rows)].slice(0, 6);
});
console.log('result: ' + JSON.stringify(result, null, 2));
await page.screenshot({ path: outDir + '/mpc-generated-once.png' });
