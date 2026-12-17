const task = await useTaskSpace('merge-unified-batch-20261217');
const page = task.page('p1');
const res = await page.evaluate(() => {
  const el = [...document.querySelectorAll('span.tb-main')].find((x) => (x.textContent || '').trim() === '生单');
  if (!el) return { ok: false };
  el.click();
  return { ok: true, html: el.parentElement?.outerHTML?.slice(0, 400) };
});
console.log('click', JSON.stringify(res));
await page.waitForTimeout(800);
const out = await page.evaluate(() => [...document.querySelectorAll('body *')]
  .filter((el) => (el.textContent || '').trim() === '合单生单')
  .map((el) => {
    const r = el.getBoundingClientRect();
    return { tag: el.tagName, cls: String(el.className || ''), rect: { x: r.x, y: r.y, w: r.width, h: r.height } };
  }));
console.log(JSON.stringify(out, null, 2));
