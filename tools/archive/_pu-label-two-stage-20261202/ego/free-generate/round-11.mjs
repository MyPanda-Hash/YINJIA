// round-11: 收尾 —— 确认没留下弹窗,结束本次 ego 任务空间
const task = await taskSpace(41);
const page = task.page('p1');
const left = await page.evaluate(() => [...document.querySelectorAll('.el-dialog')]
  .filter((d) => d.getBoundingClientRect().height > 0)
  .map((d) => (d.querySelector('.el-dialog__title') || {}).textContent || ''));
console.log('残留可见弹窗:', JSON.stringify(left));
await task.finish({ keep: [] });
console.log('task space 已结束');
