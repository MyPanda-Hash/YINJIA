// round-04: 查询弹窗里按「单据编号 = YJ-20261105-01」查 → 读结果单据
const task = await taskSpace(41);
const page = task.page('p1');
const sleep = (ms) => page.waitForTimeout(ms);

const filled = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')]
    .find((el) => (el.textContent || '').includes('单据编号') && el.getBoundingClientRect().height > 0);
  if (!dlg) return 'no dialog';
  const item = [...dlg.querySelectorAll('.el-form-item')]
    .find((el) => (el.querySelector('.el-form-item__label') || {}).textContent?.trim() === '单据编号');
  const inp = item ? item.querySelector('input') : null;
  if (!inp) return 'no input';
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  set.call(inp, 'YJ-20261105-01');
  inp.dispatchEvent(new Event('input', { bubbles: true }));
  inp.dispatchEvent(new Event('change', { bubbles: true }));
  return 'filled';
});
console.log('填单据编号:', filled);
await sleep(500);

const submitted = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((el) => el.getBoundingClientRect().height > 0 && (el.textContent || '').includes('查询'));
  if (!dlg) return false;
  const btn = [...dlg.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '查询');
  if (!btn) return false;
  btn.click();
  return true;
});
console.log('点查询提交:', submitted);
await sleep(4000);

console.log(JSON.stringify(await page.evaluate(() => {
  const vis = (el) => el.getBoundingClientRect().height > 0;
  const text = document.body.innerText;
  return {
    docNo: (text.match(/单据：[^\n]+/) || [''])[0],
    pager: (text.match(/第\s*\d+\/\d+\s*张/) || [''])[0],
    listRows: [...document.querySelectorAll('.el-table tbody tr')].filter(vis).slice(0, 3)
      .map((tr) => tr.innerText.replace(/\s+/g, ' ').slice(0, 120)),
    dialogs: [...document.querySelectorAll('.el-dialog')].filter(vis).map((d) => (d.querySelector('.el-dialog__title') || {}).textContent || ''),
  };
}), null, 2));
