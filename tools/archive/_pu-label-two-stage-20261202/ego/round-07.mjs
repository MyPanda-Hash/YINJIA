// round-07: 只看状态(不截图):URL / 是否登录页 / 是否有弹窗
const task = await taskSpace(22);
const page = task.page('p1');
const sleep = (ms) => page.waitForTimeout(ms);
await sleep(1500);
console.log(JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  hash: location.hash,
  login: !!document.querySelector('input[placeholder*="账号"]'),
  dialogs: [...document.querySelectorAll('.el-dialog')].map((d) => ({ title: (d.querySelector('.el-dialog__title') || {}).textContent || '', visible: d.getBoundingClientRect().height > 0 })),
  bodyHead: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 200),
})), null, 2));
