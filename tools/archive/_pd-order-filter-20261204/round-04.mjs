// 第 4 轮:看采购订单工具栏到底有哪些按钮(找「合单生单」的入口)
const task = await taskSpace('rail-sort-inspect');
const page = task.page('p1');
const out = await page.evaluate(() => {
  const bars = [...document.querySelectorAll('.toolbar, .tool-bar, .px-toolbar, [class*="toolbar"]')];
  const texts = [...new Set(bars.map((b) => (b.innerText || '').replace(/\s+/g, ' ').trim()))].filter(Boolean);
  const btns = [...document.querySelectorAll('button')].map((b) => (b.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  return { url: location.href, bars: texts.slice(0, 6), buttons: [...new Set(btns)].slice(0, 40) };
});
console.log(JSON.stringify(out, null, 2));
