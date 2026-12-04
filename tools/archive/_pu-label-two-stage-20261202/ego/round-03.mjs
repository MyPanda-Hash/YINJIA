// round-03: 点工具栏「查询」→ 看查询区/弹窗字段,准备按单据编号定位
const task = await taskSpace(41);
const page = task.page('p1');
const sleep = (ms) => page.waitForTimeout(ms);

const opened = await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.tools button')].find((b) => (b.textContent || '').includes('查询'));
  if (!btn) return false;
  btn.click();
  return true;
});
console.log('点查询:', opened);
await sleep(1800);

console.log(JSON.stringify(await page.evaluate(() => {
  const vis = (el) => el.getBoundingClientRect().height > 0;
  const panel = [...document.querySelectorAll('.query-panel, .qy, .query-bar, .el-dialog, .search-panel')]
    .filter((el) => vis(el) && /查询|条件|字段/.test(el.textContent || ''));
  return {
    panels: panel.slice(0, 3).map((el) => ({
      cls: el.className,
      text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 300),
      labels: [...el.querySelectorAll('label, .el-form-item__label, .qf-label')].map((l) => (l.textContent || '').trim()).slice(0, 20),
      selects: [...el.querySelectorAll('.el-select')].map((s) => (s.textContent || '').replace(/\s+/g, ' ').trim()).slice(0, 10),
      btns: [...el.querySelectorAll('button')].map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 10),
    })),
  };
}), null, 2));
