// 框标示例截图(ego-browser,round-02)
const task = await taskSpace(20);
const page = task.page('p1');
await page.goto('file:///D:/workspace/yinjia/tools/archive/_semi-label-preview-20261211/frame-label.html', { timeout: 30000 });
await page.waitForTimeout(800);
try {
  const w = await page.cdp('Browser.getWindowForTarget', {});
  if (w && w.windowId) {
    await task.cdp('Browser.setWindowBounds', {
      windowId: w.windowId,
      bounds: { windowState: 'normal', left: 60, top: 60, width: 900, height: 660 },
    });
  }
} catch (e) {
  console.log('restore skip: ' + e.message);
}
await page.waitForTimeout(400);
const out = await page.screenshot({ path: 'D:/workspace/yinjia/tools/archive/_semi-label-preview-20261211/round-02-frame-label.png' });
const info = await page.evaluate(() => ({
  w: innerWidth, h: innerHeight,
  labels: [...document.querySelectorAll('.lbl')].map((el) => {
    const r = el.getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height), text: (el.innerText || '').replace(/\s+/g, ' ').trim() };
  }),
}));
console.log(JSON.stringify({ screenshot: out, info }, null, 2));
