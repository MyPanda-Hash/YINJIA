const task = await useTaskSpace('merge-unified-batch-20261217');
const page = task.page('p1');
const out = await page.evaluate(() => [...document.querySelectorAll('body *')]
  .filter((el) => (el.textContent || '').replace(/\s+/g, ' ').trim() === '生单')
  .map((el) => {
    const r = el.getBoundingClientRect();
    return { tag: el.tagName, cls: String(el.className || ''), id: el.id || '', rect: { x: r.x, y: r.y, w: r.width, h: r.height }, html: el.outerHTML.slice(0, 300) };
  }));
console.log(JSON.stringify(out, null, 2));
