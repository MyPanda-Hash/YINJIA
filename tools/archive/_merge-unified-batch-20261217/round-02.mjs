const task = await useTaskSpace('merge-unified-batch-20261217');
const page = task.page('p1');
const clicked = await page.evaluate(() => {
  const btns = [...document.querySelectorAll('button')];
  const b = btns.find((x) => (x.textContent || '').replace(/\s+/g, ' ').trim() === '生单');
  if (!b) return { ok: false, buttons: btns.map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 40) };
  b.click();
  return { ok: true };
});
console.log('click', JSON.stringify(clicked));
await page.waitForTimeout(1200);
const items = await page.evaluate(() => [...document.querySelectorAll('body *')]
  .filter((el) => el.children.length === 0 && (el.textContent || '').trim() === '合单生单')
  .map((el) => ({ tag: el.tagName, cls: el.className, text: el.textContent.trim(), visible: !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length) })));
console.log('items', JSON.stringify(items, null, 2));
