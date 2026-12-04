// round-02: 看当前页到底是什么(登录页?根路由?),并截一张图
const SHOT = 'C:/Users/Lenovo/ego/pu-label-two-stage-20261202';
const task = await taskSpace(22);
const page = task.page('p1');
const sleep = (ms) => page.waitForTimeout(ms);

try {
  const w = await page.cdp('Browser.getWindowForTarget', {});
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } });
} catch (e) { console.log('restore skip: ' + e.message); }

await page.goto('http://localhost:5173/', { timeout: 60000 });
await sleep(3000);
console.log(JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  hash: location.hash,
  title: document.title,
  hasLogin: !!document.querySelector('input[placeholder*="账号"]'),
  bodyHead: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 400),
  inputs: [...document.querySelectorAll('input')].map((i) => i.placeholder || i.className).slice(0, 10),
  selects: [...document.querySelectorAll('.el-select')].map((s) => (s.textContent || '').replace(/\s+/g, ' ').trim()).slice(0, 5),
})), null, 2));
await page.screenshot({ path: `${SHOT}/round-02-landing.png` });
console.log('shot ok');
