// round-09: 精确定位「打印」下拉触发器 → 点开 → 转储所有可见下拉候选(useful DOM)
const task = await taskSpace(22);
const page = task.page('p1');
const sleep = (ms) => page.waitForTimeout(ms);
await sleep(800);

const cands = await page.evaluate(() => {
  const vis = (el) => el.getBoundingClientRect().height > 0;
  return [...document.querySelectorAll('.tools *')]
    .filter((el) => vis(el) && (el.textContent || '').replace(/\s+/g, ' ').trim() === '打印')
    .map((el) => ({ tag: el.tagName, cls: el.className, html: el.outerHTML.slice(0, 220) }));
});
console.log('打印候选:', JSON.stringify(cands, null, 2));

// 点最外层那个(取 class 含 tb-btn / button 的,优先 el-button)
const clicked = await page.evaluate(() => {
  const vis = (el) => el.getBoundingClientRect().height > 0;
  const list = [...document.querySelectorAll('.tools *')]
    .filter((el) => vis(el) && (el.textContent || '').replace(/\s+/g, ' ').trim() === '打印');
  const btn = list.find((el) => /tb-btn|el-button|tb-item/.test(el.className)) || list[0];
  if (!btn) return null;
  const box = btn.getBoundingClientRect();
  return { cls: btn.className, x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
});
console.log('点击目标:', JSON.stringify(clicked));
if (clicked) await page.mouse.click(clicked.x, clicked.y, { label: 'open print dropdown' });
await sleep(1000);

const menus = await page.evaluate(() => {
  const vis = (el) => el.getBoundingClientRect().height > 0;
  const nodes = [...document.querySelectorAll('body *')]
    .filter((el) => vis(el) && /ctx-item|tb-drop|el-dropdown-menu__item|tb-menu/.test(el.className || ''))
    .map((el) => ({ cls: el.className, text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40) }));
  return nodes.slice(0, 30);
});
console.log('下拉候选:', JSON.stringify(menus, null, 2));
