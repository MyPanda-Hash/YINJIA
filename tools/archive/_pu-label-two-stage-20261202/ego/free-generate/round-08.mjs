// round-08: 一条龙(不做页面跳转):查询定位 YJ-20261105-01 → 生单(分批送料) → 读「已打印待生单」与批次号输入框
const task = await taskSpace(41);
const page = task.page('p1');
const sleep = (ms) => page.waitForTimeout(ms);
const status = () => page.evaluate(() => (document.body.innerText.match(/单据：\S+/) || [''])[0]);
console.log('起始单据:', await status());

// ① 查询弹窗 → 单据编号 → 查询
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.tools button')].find((b) => (b.textContent || '').includes('查询'));
  if (btn) btn.click();
});
await sleep(1600);
const filled = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((el) => (el.textContent || '').includes('单据编号') && el.getBoundingClientRect().height > 0);
  if (!dlg) return 'no dialog';
  const leaf = [...dlg.querySelectorAll('*')].filter((el) => el.children.length === 0 && (el.textContent || '').trim().replace(/[:：]$/, '') === '单据编号');
  for (const node of leaf) {
    let box = node.parentElement;
    for (let i = 0; i < 4 && box; i++) {
      const inp = box.querySelector('input');
      if (inp) {
        const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        set.call(inp, 'YJ-20261105-01');
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        inp.dispatchEvent(new Event('change', { bubbles: true }));
        return 'filled';
      }
      box = box.parentElement;
    }
  }
  return 'no input';
});
console.log('填单号:', filled);
await sleep(400);
await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((el) => el.getBoundingClientRect().height > 0 && (el.textContent || '').includes('查询'));
  const btn = dlg && [...dlg.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '查询');
  if (btn) btn.click();
});
await sleep(4000);
console.log('查询后:', await status(), await page.evaluate(() => (document.body.innerText.match(/第\s*\d+\/\d+\s*张/) || [''])[0]));

// ② 生单组:主操作可点吗
const grp = await page.evaluate(() => {
  const g = [...document.querySelectorAll('.tools .tb-group')].find((el) => (el.textContent || '').includes('生单'));
  if (!g) return null;
  const main = g.querySelector('.tb-main');
  return { disabled: main ? /disabled/.test(main.className) : null, text: (main.textContent || '').trim() };
});
console.log('生单组:', JSON.stringify(grp));
await page.evaluate(() => {
  const g = [...document.querySelectorAll('.tools .tb-group')].find((el) => (el.textContent || '').includes('生单'));
  const main = g && g.querySelector('.tb-main');
  if (main && !/disabled/.test(main.className)) main.click();
});
await sleep(4000);

console.log(JSON.stringify(await page.evaluate(() => {
  const vis = (el) => !!el && el.getBoundingClientRect().height > 0;
  const ds = [...document.querySelectorAll('.el-dialog')].filter(vis);
  const d = ds.find((el) => /分批送料/.test((el.querySelector('.el-dialog__title') || {}).textContent || ''));
  if (!d) return { found: false, titles: ds.map((x) => (x.querySelector('.el-dialog__title') || {}).textContent) };
  const inp = d.querySelector('.bsd-batch-inp input');
  const printed = d.querySelector('.bsd-printed');
  return {
    found: true,
    title: (d.querySelector('.el-dialog__title') || {}).textContent || '',
    printedCols: printed ? [...printed.querySelectorAll('thead th')].map((th) => (th.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean) : [],
    printedRows: printed ? printed.querySelectorAll('tbody tr').length : 0,
    printedTitle: printed ? (d.querySelector('.bsd-printed-title') || {}).innerText.replace(/\s+/g, ' ').trim() : '',
    batchValue: inp ? inp.value : null,
    batchDisabled: inp ? inp.disabled : null,
    hasLockTip: !!d.querySelector('.bsd-batch-lock'),
  };
}), null, 2));

// ③ 勾一张已打印行 → 再读批次号(核心:还自由吗)
await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-dialog')].find((el) => el.getBoundingClientRect().height > 0 && /分批送料/.test((el.querySelector('.el-dialog__title') || {}).textContent || ''));
  const printed = d && d.querySelector('.bsd-printed');
  const cb = printed && printed.querySelector('tbody .el-checkbox');
  if (cb) cb.click();
});
await sleep(1200);
console.log('勾选后:', JSON.stringify(await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-dialog')].find((el) => el.getBoundingClientRect().height > 0 && /分批送料/.test((el.querySelector('.el-dialog__title') || {}).textContent || ''));
  if (!d) return { found: false };
  const inp = d.querySelector('.bsd-batch-inp input');
  const printed = d.querySelector('.bsd-printed');
  return {
    batchValue: inp ? inp.value : null,
    batchDisabled: inp ? inp.disabled : null,
    hasLockTip: !!d.querySelector('.bsd-batch-lock'),
    checkedInPrinted: printed ? printed.querySelectorAll('tbody .el-checkbox.is-checked').length : 0,
    printedFirstRow: printed && printed.querySelector('tbody tr') ? printed.querySelector('tbody tr').innerText.replace(/\s+/g, ' ').slice(0, 120) : '',
  };
}), null, 2));
