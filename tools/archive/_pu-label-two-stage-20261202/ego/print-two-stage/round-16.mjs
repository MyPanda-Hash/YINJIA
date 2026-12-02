// round-16: 收尾 —— 确认没有我留下的弹窗,然后结束本次 ego 任务空间
const task = await taskSpace(22);
const page = task.page('p1');
const left = await page.evaluate(() => [...document.querySelectorAll('.el-dialog')]
  .filter((d) => d.getBoundingClientRect().height > 0)
  .map((d) => (d.querySelector('.el-dialog__title') || {}).textContent || ''));
console.log('残留可见弹窗:', JSON.stringify(left));
await task.finish({ keep: [] });
console.log('task space 已结束');
