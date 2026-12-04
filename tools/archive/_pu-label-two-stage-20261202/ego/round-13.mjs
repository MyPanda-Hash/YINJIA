// round-13: 用 DOM click 打 .tb-caret(打印组) → 全库找可见的「打印材料码」入口
const task = await taskSpace(22);
const page = task.page('p1');
const sleep = (ms) => page.waitForTimeout(ms);
await sleep(400);

// 先记录打开前的对话框数量与菜单节点数
const before = await page.evaluate(() => ({
  dialogs: [...document.querySelectorAll('.el-dialog')].filter((d) => d.getBoundingClientRect().height > 0).length,
  hasCodeItem: [...document.querySelectorAll('body *')].filter((el) => el.getBoundingClientRect().height > 0 && (el.textContent || '').trim() === '打印材料码').length,
}));
console.log('打开前:', JSON.stringify(before));

const clicked = await page.evaluate(() => {
  const g = [...document.querySelectorAll('.tools .tb-group')].find((el) => (el.textContent || '').includes('打印'));
  if (!g) return 'no group';
  const caret = g.querySelector('.tb-caret');
  if (!caret) return 'no caret';
  caret.click();
  return 'clicked caret';
});
console.log(clicked);
await sleep(1000);

const after = await page.evaluate(() => {
  const vis = (el) => el.getBoundingClientRect().height > 0;
  const hits = [...document.querySelectorAll('body *')]
    .filter((el) => vis(el) && (el.textContent || '').trim() === '打印材料码');
  return {
    count: hits.length,
    samples: hits.slice(0, 5).map((el) => ({ tag: el.tagName, cls: el.className, parentCls: el.parentElement ? el.parentElement.className : '' })),
    menus: [...document.querySelectorAll('.tools .tb-menu, .tb-menu')].map((m) => ({ cls: m.className, text: (m.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120), visible: m.getBoundingClientRect().height > 0 })),
  };
});
console.log('打开后:', JSON.stringify(after, null, 2));
