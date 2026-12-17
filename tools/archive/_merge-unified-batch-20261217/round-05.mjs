const task = await useTaskSpace('merge-unified-batch-20261217');
const page = task.page('p1');
const res = await page.evaluate(() => {
  const main = [...document.querySelectorAll('span.tb-main')].find((x) => (x.textContent || '').trim() === '生单');
  const group = main?.closest('.tb-group');
  if (!group) return { ok: false };
  const caret = group.querySelector('.tb-caret');
  (caret || group).click();
  return { ok: true, html: group.outerHTML.slice(0, 500) };
});
console.log('click', JSON.stringify(res));
await page.waitForTimeout(600);
const out = await page.evaluate(() => [...document.querySelectorAll('body *')]
  .filter((el) => (el.textContent || '').trim() === '合单生单')
  .map((el) => {
    const r = el.getBoundingClientRect();
    return { tag: el.tagName, cls: String(el.className || ''), rect: { x: r.x, y: r.y, w: r.width, h: r.height }, html: el.outerHTML.slice(0, 200) };
  }));
console.log(JSON.stringify(out, null, 2));
