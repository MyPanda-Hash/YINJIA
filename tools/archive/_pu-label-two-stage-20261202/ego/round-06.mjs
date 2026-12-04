// round-06: 截图看版式 + 展开左栏「智能供应链」子菜单
const SHOT = 'C:/Users/Lenovo/ego/pu-label-two-stage-20261202';
const task = await taskSpace(22);
const page = task.page('p1');
const sleep = (ms) => page.waitForTimeout(ms);

try {
  const w = await page.cdp('Browser.getWindowForTarget', {});
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } });
} catch (e) { console.log('restore skip: ' + e.message); }
await sleep(400);

await page.screenshot({ path: `${SHOT}/round-06-panel.png` });
console.log('shot:', `${SHOT}/round-06-panel.png`);

// 左栏一级菜单
const menus = await page.evaluate(() => [...document.querySelectorAll('.sidebar *, .menu *, aside *')]
  .filter((el) => el.children.length === 0 && (el.textContent || '').trim())
  .map((el) => (el.textContent || '').trim()).slice(0, 40));
console.log('菜单文本:', JSON.stringify(menus));
