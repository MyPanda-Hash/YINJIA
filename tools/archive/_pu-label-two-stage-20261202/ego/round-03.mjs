// round-03: 稳定落到采购订单面板 → 读列表前几行(挑一张有可打量的单),不再截图避免 nav 卡截屏
const task = await taskSpace(22);
const page = task.page('p1');
const sleep = (ms) => page.waitForTimeout(ms);

try {
  const w = await page.cdp('Browser.getWindowForTarget', {});
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } });
} catch (e) { console.log('restore skip: ' + e.message); }

await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 60000 });
await page.waitForLoadState('networkidle').catch(() => {});
await sleep(6000);

console.log(JSON.stringify(await page.evaluate(() => {
  const tables = [...document.querySelectorAll('.el-table')].map((t) => ({
    h: Math.round(t.getBoundingClientRect().height),
    rows: t.querySelectorAll('tbody tr').length,
    head: [...t.querySelectorAll('thead th')].map((th) => (th.textContent || '').trim()).filter(Boolean).slice(0, 12),
  }));
  const main = [...document.querySelectorAll('.el-table')].find((t) => t.getBoundingClientRect().height > 200);
  const list = main ? [...main.querySelectorAll('tbody tr')].slice(0, 5).map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean)) : [];
  return {
    url: location.href,
    tables,
    title: (document.querySelector('.panel-title, .pl-title, h2, h3') || {}).textContent || '',
    toolbar: [...document.querySelectorAll('.tools button, .tools .tb-menu')].map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()).slice(0, 20),
    list,
  };
}), null, 2));
