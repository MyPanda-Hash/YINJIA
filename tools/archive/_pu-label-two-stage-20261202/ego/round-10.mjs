// round-10: 转储「打印」按钮所在工具栏分组结构,找 ✔️ caret / hover 入口
const task = await taskSpace(22);
const page = task.page('p1');
await page.waitForTimeout(500);
const html = await page.evaluate(() => {
  const vis = (el) => el.getBoundingClientRect().height > 0;
  const span = [...document.querySelectorAll('.tools span.act-name')].find((el) => (el.textContent || '').trim() === '打印');
  if (!span) return 'no 打印';
  let node = span;
  for (let i = 0; i < 4; i++) node = node.parentElement;
  return node.outerHTML.slice(0, 1600);
});
console.log(html);
