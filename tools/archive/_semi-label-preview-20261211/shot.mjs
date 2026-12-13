// 半成品标识卡预览截图(ego-browser,round-01)
const task = await taskSpace('semi-label-preview-20261211');
const page = task.page('p1');
await page.goto('file:///D:/workspace/yinjia/tools/archive/_semi-label-preview-20261211/current-semi-label.html', { timeout: 30000 });
await page.waitForTimeout(900);
try {
  const w = await page.cdp('Browser.getWindowForTarget', {});
  if (w && w.windowId) {
    await task.cdp('Browser.setWindowBounds', {
      windowId: w.windowId,
      bounds: { windowState: 'normal', left: 60, top: 60, width: 1010, height: 660 },
    });
  }
} catch (e) {
  console.log('restore skip: ' + e.message);
}
await page.waitForTimeout(500);
const out = await page.screenshot({ path: 'D:/workspace/yinjia/tools/archive/_semi-label-preview-20261211/round-01-two-labels.png' });
const info = await page.evaluate(() => ({
  w: innerWidth,
  h: innerHeight,
  dpr: devicePixelRatio,
  labels: [...document.querySelectorAll('.lbl')].map((el) => {
    const r = el.getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height), text: (el.innerText || '').replace(/\s+/g, ' ').trim() };
  }),
}));
console.log(JSON.stringify({ screenshot: out, info }, null, 2));
console.log('taskSpaceId=' + task.spaceId);
